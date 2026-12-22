import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import type { AsyncEvent } from '@forge/events';
import type { Ports } from '../../src/app/ports';
import { PortError } from '../../src/app/ports';
import { keys } from '../../src/app/store';
import { page } from '../dev/markup';
import { ForgeKvsAPIError, calls, kvData, kvFail, pushed, queueFail, reset, respond, serviceSpy, site } from './forge-stub';
import type { SitePage } from './forge-stub';

const { handler } = await import('../../src/worker');
const { handler: trigger } = await import('../../src/trigger');

mock.method(console, 'warn', () => {});
const errors = mock.method(console, 'error', () => {});

beforeEach(() => {
  reset();
  errors.mock.resetCalls();
});

const event = (body: unknown, retryCount?: number) =>
  ({ body, ...(retryCount === undefined ? {} : { retryContext: { retryCount } }) }) as unknown as AsyncEvent;

const retryAfter = (seconds: number) => ({ _retry: true, retryOptions: { retryAfter: seconds, retryReason: 'FUNCTION_RETRY_REQUEST' } });

/** The retry answer as a plain object, to compare it. */
const answer = async (e: AsyncEvent) => ({ ...((await handler(e)) as object) });

/** The error @forge/kvs throws for a failed request. */
const storageError = (status: number) => new ForgeKvsAPIError({ status, statusText: 'x' }, { code: 'ANY', message: 'secret text' });

/** Replaces runCheckJob, to drive the decisions of the consumer on their own. */
function jobs(run: (job: unknown) => Promise<string>): { seen: unknown[]; ports: Ports[] } {
  const seen: unknown[] = [];
  const ports: Ports[] = [];
  serviceSpy.create = (p) => {
    ports.push(p);
    return { runCheckJob: (job: unknown) => (seen.push(job), run(job)) };
  };
  return { seen, ports };
}

describe('worker: retry decisions', () => {
  const job = { sourceId: '1', targetId: '2' };

  it('passes the job body on, with no account', async () => {
    const spy = jobs(async () => 'done');
    assert.equal(await handler(event(job)), undefined);
    assert.deepEqual(spy.seen, [job]);
    assert.equal(spy.ports[0]!.accountId, undefined);
  });

  it('does not retry after done, skipped or missing', async () => {
    for (const outcome of ['done', 'skipped', 'missing']) {
      jobs(async () => outcome);
      assert.equal(await handler(event(job)), undefined, outcome);
    }
  });

  it('retries with a doubling delay, capped at 900 seconds, at most 5 times', async () => {
    jobs(async () => 'retry');
    assert.deepEqual(await answer(event(job)), retryAfter(30));
    const delays = [30, 60, 120, 240, 480];
    for (let count = 0; count < 5; count++) assert.deepEqual(await answer(event(job, count)), retryAfter(delays[count]!));
    assert.equal(await handler(event(job, 5)), undefined);
    assert.equal(await handler(event(job, 9)), undefined);
  });

  it('retries a temporary port error, within the same limit', async () => {
    jobs(async () => {
      throw new PortError('TEMPORARY', 'busy');
    });
    assert.deepEqual(await answer(event(job, 2)), retryAfter(120));
    assert.equal(await handler(event(job, 5)), undefined);
  });

  it('retries a storage rate limit or server fault, within the same limit', async () => {
    for (const status of [408, 429, 500, 503]) {
      jobs(async () => {
        throw storageError(status);
      });
      assert.deepEqual(await answer(event(job, 2)), retryAfter(120), String(status));
      assert.equal(await handler(event(job, 5)), undefined, String(status));
    }
  });

  it('does not retry a storage request that can never work', async () => {
    for (const status of [400, 401, 403, 404, 413]) {
      jobs(async () => {
        throw storageError(status);
      });
      assert.equal(await handler(event(job)), undefined, String(status));
    }
    assert.equal(errors.mock.callCount(), 5);
  });

  it('gives up on other errors and logs only the error name', async () => {
    for (const error of [new PortError('FORBIDDEN', 'secret text'), new PortError('NOT_FOUND', 'secret text'), new TypeError('secret text')]) {
      jobs(async () => {
        throw error;
      });
      assert.equal(await handler(event(job)), undefined);
    }
    assert.deepEqual(errors.mock.calls.map((c) => c.arguments), [
      ['unison worker failed: PortError'],
      ['unison worker failed: PortError'],
      ['unison worker failed: TypeError'],
    ]);
  });
});

const EN = '# Appeals\nYou have 30 days to appeal a decision.';
const DE = '# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.';

/** Two linked pages in the stubbed storage and the stubbed site. */
function linked(): SitePage[] {
  kvData.set(keys.page('1'), { sourceId: '1' });
  kvData.set(keys.page('2'), { sourceId: '1' });
  kvData.set(keys.set('1'), {
    sourceId: '1',
    source: { lang: 'en' },
    translations: [{ pageId: '2', lang: 'de' }],
    sample: false,
    createdAt: '2026-12-01T00:00:00.000Z',
  });
  const pages = [
    { id: '1', title: 'Appeals', version: 2, adf: page(EN) },
    { id: '2', title: 'Einsprüche', version: 1, adf: page(DE) },
  ];
  respond(site(pages));
  return pages;
}

describe('worker: with the real service and the Forge adapters', () => {
  const job = { sourceId: '1', targetId: '2', pageId: '1', version: 2 };
  const stored = () => kvData.get(keys.result('1', '2')) as { sourceVersion: number; counts: { differs: number } } | undefined;

  it('reads as the app and stores the result', async () => {
    linked();
    assert.equal(await handler(event(job)), undefined);
    assert.equal(stored()?.sourceVersion, 2);
    assert.equal(stored()?.counts.differs, 1);
    assert.deepEqual([...new Set(calls.map((c) => c.who))], ['app']);
  });

  it('retries while the page is still older than the event, and stores nothing', async () => {
    linked();
    assert.deepEqual(await answer(event({ ...job, version: 3 })), retryAfter(30));
    assert.equal(stored(), undefined);
  });

  it('retries a rate limit, not a refusal or a missing page', async () => {
    linked();
    respond(() => ({ status: 429 }));
    assert.deepEqual(await answer(event(job)), retryAfter(30));
    respond(() => ({ status: 403 }));
    assert.equal(await handler(event(job)), undefined);
    respond(() => ({ status: 200, json: { results: [] } }));
    assert.equal(await handler(event(job)), undefined);
    assert.equal(stored(), undefined);
  });

  it('retries when storage is busy on a read or on the write, so the re-check is not lost', async () => {
    linked();
    kvFail.get = storageError(429);
    assert.deepEqual(await answer(event(job)), retryAfter(30));
    delete kvFail.get;
    kvFail.set = storageError(503);
    assert.deepEqual(await answer(event(job)), retryAfter(30));
    assert.equal(stored(), undefined);
    delete kvFail.set;
    assert.equal(await handler(event(job, 0)), undefined);
    assert.equal(stored()?.sourceVersion, 2);
  });

  it('drops a malformed payload without a retry, a request or a write', async () => {
    linked();
    for (const body of [undefined, null, 'text', 42, [], {}, { sourceId: '1' }, { sourceId: 1, targetId: 2 }, { sourceId: '../1', targetId: '2' }]) {
      assert.equal(await handler(event(body)), undefined, JSON.stringify(body));
    }
    assert.equal(calls.length, 0);
    assert.equal(stored(), undefined);
    assert.equal(errors.mock.callCount(), 0);
  });
});

describe('trigger', () => {
  const update = { content: { id: '1', type: 'page', status: 'current', version: { number: 2 } } };

  it('queues IDs and the version for a linked page, without reading Confluence', async () => {
    linked();
    await trigger(update);
    assert.deepEqual(pushed, [{ queue: 'check-queue', events: [{ body: { sourceId: '1', targetId: '2', pageId: '1', version: 2 } }] }]);
    assert.equal(calls.length, 0);
  });

  it('queues nothing for our own write, an unlinked page or an empty event', async () => {
    linked();
    await trigger({ ...update, selfGenerated: true });
    await trigger({ content: { id: '99' } });
    await trigger(undefined);
    assert.equal(pushed.length, 0);
  });

  it('does not throw when the queue fails', async () => {
    linked();
    queueFail.push = new Error('queue down');
    await assert.doesNotReject(trigger(update));
  });
});
