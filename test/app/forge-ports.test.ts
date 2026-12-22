import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { ConfluencePort } from '../../src/app/ports';
import { PortError } from '../../src/app/ports';
import {
  NeedsAuthenticationError,
  calls,
  kvData,
  kvFail,
  kvLog,
  pageJson,
  pushed,
  queueFail,
  reset,
  respond,
} from './forge-stub';
import type { Reply, Who } from './forge-stub';

const { confluencePort, storePort, queuePort, forgePorts, QUEUE_KEY } = await import('../../src/app/forge-ports');

const ADF = { type: 'doc' as const, version: 1, content: [] };
const PAGE = pageJson({ id: '7', title: 'Appeals', version: 4, adf: ADF });
const ok = (json: unknown): Reply => ({ status: 200, json });

const CREATE = { spaceId: '10', title: 'New', adf: ADF };
const UPDATE = { id: '7', title: 'Appeals', adf: ADF, versionNumber: 5, message: 'why' };

interface Method {
  name: string;
  write: boolean;
  run(port: ConfluencePort): Promise<unknown>;
  good: unknown;
}

const METHODS: Method[] = [
  { name: 'getPage', write: false, run: (p) => p.getPage('7'), good: PAGE },
  { name: 'getPage at a version', write: false, run: (p) => p.getPage('7', 2), good: PAGE },
  { name: 'getPages', write: false, run: (p) => p.getPages(['7'], true), good: { results: [PAGE] } },
  { name: 'listVersions', write: false, run: (p) => p.listVersions('7', 5), good: { results: [] } },
  { name: 'canEdit', write: false, run: (p) => p.canEdit('7'), good: { operations: [] } },
  { name: 'listSpaces', write: false, run: (p) => p.listSpaces(), good: { results: [] } },
  { name: 'createPage', write: true, run: (p) => p.createPage(CREATE), good: PAGE },
  { name: 'updatePage', write: true, run: (p) => p.updatePage(UPDATE), good: PAGE },
  { name: 'deletePage', write: true, run: (p) => p.deletePage('7'), good: {} },
];

const WHO: Who[] = ['user', 'app'];

/** A PortError of exactly this kind. */
const port = (kind: PortError['kind']) => (e: unknown) => {
  assert.ok(e instanceof PortError, `not a PortError: ${String(e)}`);
  assert.equal(e.kind, kind);
  return true;
};

beforeEach(reset);

describe('identity', () => {
  for (const who of WHO) {
    for (const m of METHODS) {
      it(`${who} port: ${m.name} calls as${who === 'user' ? 'User' : 'App'} only`, async () => {
        respond(() => ok(m.good));
        await m.run(confluencePort(who));
        assert.ok(calls.length > 0);
        assert.deepEqual([...new Set(calls.map((c) => c.who))], [who]);
      });
    }
  }

  it('forgePorts wires user to asUser, app to asApp, and carries the account', async () => {
    respond(() => ok({ results: [] }));
    const ports = forgePorts('acc-1');
    await ports.user.listSpaces();
    await ports.app.listSpaces();
    assert.deepEqual(calls.map((c) => c.who), ['user', 'app']);
    assert.equal(ports.accountId, 'acc-1');
    assert.equal('accountId' in forgePorts(), false);
    assert.ok(Math.abs(ports.now().getTime() - Date.now()) < 5000);
  });
});

describe('requests', () => {
  const only = () => {
    assert.equal(calls.length, 1);
    return calls[0]!;
  };
  const GET_HEADERS = { Accept: 'application/json' };
  const BODY_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };
  const user = confluencePort('user');

  it('reads a page, with and without a version', async () => {
    respond(() => ok(PAGE));
    const page = await user.getPage('7');
    assert.deepEqual(only(), { who: 'user', method: 'GET', path: '/wiki/api/v2/pages/7?body-format=atlas_doc_format', headers: GET_HEADERS });
    assert.equal(page?.version.number, 4);
    assert.deepEqual(page?.adf, ADF);
    calls.length = 0;
    await user.getPage('7', 2);
    assert.equal(only().path, '/wiki/api/v2/pages/7?body-format=atlas_doc_format&version=2');
  });

  it('accepts a historical page only when a version was asked for', async () => {
    respond(() => ok({ ...PAGE, status: 'historical' }));
    assert.equal(await user.getPage('7'), undefined);
    assert.equal((await user.getPage('7', 2))?.id, '7');
  });

  it('reads pages in chunks of 50 and asks for bodies only when wanted', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => String(i + 1));
    respond((c) => ok({ results: [{ ...PAGE, id: c.path.includes('id=51&') ? '51' : '1' }], _links: { base: 'https://s/wiki' } }));
    const pages = await user.getPages(ids, false);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]!.path, `/wiki/api/v2/pages?id=${ids.slice(0, 50).join(',')}&status=current&limit=250`);
    assert.equal(calls[1]!.path, '/wiki/api/v2/pages?id=51&status=current&limit=250');
    assert.deepEqual(pages.map((p) => p.id), ['1', '51']);
    calls.length = 0;
    await user.getPages(['1'], true);
    assert.equal(only().path, '/wiki/api/v2/pages?id=1&status=current&limit=250&body-format=atlas_doc_format');
    calls.length = 0;
    assert.deepEqual(await user.getPages([], true), []);
    assert.equal(calls.length, 0);
  });

  it('lists versions newest first and caps the limit at 250', async () => {
    respond(() => ok({ results: [{ number: '3', createdAt: 'c3', authorId: 'a' }, { number: 2, createdAt: 'c2' }] }));
    const versions = await user.listVersions('7', 50);
    assert.equal(only().path, '/wiki/api/v2/pages/7/versions?limit=50&sort=-modified-date');
    assert.deepEqual(versions, [{ number: 3, createdAt: 'c3', authorId: 'a' }, { number: 2, createdAt: 'c2' }]);
    calls.length = 0;
    await user.listVersions('7', 9000);
    assert.equal(only().path, '/wiki/api/v2/pages/7/versions?limit=250&sort=-modified-date');
  });

  it('creates a page with POST, with a parent only when given', async () => {
    respond(() => ok(PAGE));
    await user.createPage(CREATE);
    const call = only();
    assert.equal(call.method, 'POST');
    assert.equal(call.path, '/wiki/api/v2/pages');
    assert.deepEqual(call.headers, BODY_HEADERS);
    const expected = { spaceId: '10', status: 'current', title: 'New', body: { representation: 'atlas_doc_format', value: JSON.stringify(ADF) } };
    assert.deepEqual(JSON.parse(call.body!), expected);
    calls.length = 0;
    await user.createPage({ ...CREATE, parentId: '3' });
    assert.deepEqual(JSON.parse(only().body!), { ...expected, parentId: '3' });
  });

  it('updates a page with PUT and sends exactly the version number it was given', async () => {
    respond(() => ok(PAGE));
    await user.updatePage(UPDATE);
    const call = only();
    assert.equal(call.method, 'PUT');
    assert.equal(call.path, '/wiki/api/v2/pages/7');
    assert.deepEqual(call.headers, BODY_HEADERS);
    assert.deepEqual(JSON.parse(call.body!), {
      id: '7',
      status: 'current',
      title: 'Appeals',
      body: { representation: 'atlas_doc_format', value: JSON.stringify(ADF) },
      version: { number: 5, message: 'why' },
    });
  });

  it('treats a write answer without a page as temporary', async () => {
    respond(() => ok({}));
    await assert.rejects(user.createPage(CREATE), port('TEMPORARY'));
    await assert.rejects(user.updatePage(UPDATE), port('TEMPORARY'));
  });

  it('deletes and then purges', async () => {
    await user.deletePage('7');
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ['DELETE /wiki/api/v2/pages/7', 'DELETE /wiki/api/v2/pages/7?purge=true']);
  });

  it('a failed purge is not an error, and a page already gone is not one either', async () => {
    respond((c) => (c.path.includes('purge') ? { status: 403 } : { status: 204 }));
    await user.deletePage('7');
    respond((c) => {
      if (c.path.includes('purge')) throw new Error('network');
      return { status: 404 };
    });
    await user.deletePage('7');
  });

  it('reads the edit permission from the operations of the page', async () => {
    respond(() => ok({ operations: [{ operation: 'read', targetType: 'page' }, { operation: 'update', targetType: 'page' }] }));
    assert.equal(await user.canEdit('7'), true);
    assert.equal(only().path, '/wiki/api/v2/pages/7/operations');
    respond(() => ok({ operations: [{ operation: 'update', targetType: 'comment' }] }));
    assert.equal(await user.canEdit('7'), false);
    respond(() => ok({}));
    assert.equal(await user.canEdit('7'), false);
  });

  it('lists global current spaces', async () => {
    respond(() => ok({ results: [{ id: 5, key: 'K', name: 'N' }] }));
    assert.deepEqual(await user.listSpaces(), [{ id: '5', key: 'K', name: 'N' }]);
    assert.equal(only().path, '/wiki/api/v2/spaces?type=global&status=current&limit=250&sort=name');
  });

  it('refuses anything that is not a page ID before any request', async () => {
    for (const bad of ['', 'abc', '../1', '1?x=2', '1'.repeat(21)]) {
      await assert.rejects(user.getPage(bad), port('NOT_FOUND'));
      await assert.rejects(user.getPages(['1', bad], false), port('NOT_FOUND'));
      await assert.rejects(user.updatePage({ ...UPDATE, id: bad }), port('NOT_FOUND'));
      await assert.rejects(user.deletePage(bad), port('NOT_FOUND'));
      await assert.rejects(user.canEdit(bad), port('NOT_FOUND'));
      await assert.rejects(user.listVersions(bad, 1), port('NOT_FOUND'));
    }
    assert.equal(calls.length, 0);
  });
});

type Outcome = PortError['kind'] | 'CONSENT' | 'undefined' | 'false' | 'ok';

/** What one failed status means for one method and identity. */
function expected(m: Method, who: Who, status: number): Outcome {
  if (status === 404 && m.name === 'deletePage') return 'ok';
  if ((status === 404 || status === 403) && m.name.startsWith('getPage') && m.name !== 'getPages') return 'undefined';
  if ((status === 404 || status === 403) && m.name === 'canEdit') return 'false';
  if (status === 401) return who === 'user' ? 'CONSENT' : 'TEMPORARY';
  if (status === 403) return m.write ? 'FORBIDDEN' : 'NOT_FOUND';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  return 'TEMPORARY';
}

const consent = (e: unknown) => {
  assert.ok(e instanceof NeedsAuthenticationError, `not the Forge consent error: ${String(e)}`);
  // The service recognises it by this name and lets it escape.
  assert.equal((e as Error).name, 'NEEDS_AUTHENTICATION_ERR');
  return true;
};

describe('failure mapping', () => {
  for (const who of WHO) {
    for (const m of METHODS) {
      it(`${who} ${m.name}: 400, 401, 403, 404, 409, 429 and 5xx`, async () => {
        for (const status of [400, 401, 403, 404, 409, 429, 500, 502, 503]) {
          respond((c) => (c.path.includes('purge') ? { status: 204 } : { status }));
          const run = m.run(confluencePort(who));
          const want = expected(m, who, status);
          if (want === 'ok') await run;
          else if (want === 'undefined') assert.equal(await run, undefined, `status ${status}`);
          else if (want === 'false') assert.equal(await run, false, `status ${status}`);
          else await assert.rejects(run, want === 'CONSENT' ? consent : port(want), `status ${status}`);
        }
      });

      it(`${who} ${m.name}: a network error is temporary`, async () => {
        respond(() => {
          throw new TypeError('socket hang up');
        });
        await assert.rejects(m.run(confluencePort(who)), port('TEMPORARY'));
      });

      it(`${who} ${m.name}: a thrown consent error is ${who === 'user' ? 'passed on unchanged' : 'temporary for the app'}`, async () => {
        for (const thrown of [
          new NeedsAuthenticationError('Authentication Required', 'atlassian-token-service-key'),
          Object.assign(new Error('x'), { name: 'NEEDS_AUTHENTICATION_ERR' }),
          Object.assign(new Error('x'), { status: 401 }),
        ]) {
          respond(() => {
            throw thrown;
          });
          const run = m.run(confluencePort(who));
          if (who === 'user') await assert.rejects(run, (e) => e === thrown);
          else await assert.rejects(run, port('TEMPORARY'));
        }
      });
    }
  }

  it('a 400 about the version or the title is a conflict on a write, not on a read', async () => {
    for (const text of ['Version must be incremented', 'A page with this TITLE already exists']) {
      respond(() => ({ status: 400, text }));
      await assert.rejects(confluencePort('user').updatePage(UPDATE), port('CONFLICT'));
      await assert.rejects(confluencePort('user').createPage(CREATE), port('CONFLICT'));
      await assert.rejects(confluencePort('user').listVersions('7', 1), port('TEMPORARY'));
    }
  });

  it('a port error thrown below keeps its kind', async () => {
    respond(() => {
      throw new PortError('CONFLICT', 'x');
    });
    await assert.rejects(confluencePort('app').listSpaces(), port('CONFLICT'));
  });
});

describe('storage adapter', () => {
  it('get returns the value, and undefined for a missing or null one', async () => {
    kvData.set('a', { n: 1 });
    kvData.set('nil', null);
    assert.deepEqual(await storePort.get('a'), { n: 1 });
    assert.equal(await storePort.get('b'), undefined);
    assert.equal(await storePort.get('nil'), undefined);
  });

  it('set and delete pass through', async () => {
    await storePort.set('a', 1);
    await storePort.delete('a');
    assert.deepEqual(kvLog, [['set', 'a', 1], ['delete', 'a']]);
    assert.equal(kvData.size, 0);
  });

  it('setIfAbsent writes once, atomically, and keeps the first value', async () => {
    assert.equal(await storePort.setIfAbsent('lock', 'first'), true);
    assert.deepEqual(kvLog[0], ['set', 'lock', 'first', { keyPolicy: 'FAIL_IF_EXISTS' }]);
    assert.equal(await storePort.setIfAbsent('lock', 'second'), false);
    assert.equal(kvData.get('lock'), 'first');
  });

  it('setIfAbsent rethrows when the write failed and the key is still free', async () => {
    const boom = new Error('rate limited');
    kvFail.set = boom;
    await assert.rejects(storePort.setIfAbsent('lock', 1), (e) => e === boom);
  });

  it('swap replaces in one request and answers with the old value', async () => {
    assert.equal(await storePort.swap('k', 'one'), undefined);
    assert.equal(await storePort.swap('k', 'two'), 'one');
    assert.equal(kvData.get('k'), 'two');
    assert.deepEqual(kvLog, [
      ['set', 'k', 'one', { keyPolicy: 'OVERRIDE', returnValue: 'PREVIOUS' }],
      ['set', 'k', 'two', { keyPolicy: 'OVERRIDE', returnValue: 'PREVIOUS' }],
    ]);
  });

  it('transact sends sets and deletes in one transaction, and a failure escapes', async () => {
    kvData.set('old', 1);
    await storePort.transact({ set: [{ key: 'a', value: 1 }], delete: ['old'] });
    assert.deepEqual(kvLog, [['transact', [['set', 'a', 1], ['delete', 'old']]]]);
    assert.deepEqual([...kvData.keys()], ['a']);
    kvFail.execute = new Error('conflict');
    await assert.rejects(storePort.transact({ delete: ['a'] }), /conflict/);
    assert.equal(kvData.has('a'), true);
  });

  it('list follows the cursor over the prefix only', async () => {
    for (let i = 0; i < 230; i++) kvData.set(`set:${String(i).padStart(4, '0')}`, i);
    kvData.set('page:1', 'other');
    const all = await storePort.list<number>('set:');
    assert.equal(all.length, 230);
    assert.deepEqual(all[229], { key: 'set:0229', value: 229 });
    assert.deepEqual(kvLog.map((l) => l.slice(2)), [[100, 0], [100, 100], [100, 200]]);
  });

  it('list stops after 10 pages of 100', async () => {
    for (let i = 0; i < 1100; i++) kvData.set(`set:${String(i).padStart(5, '0')}`, i);
    assert.equal((await storePort.list('set:')).length, 1000);
    assert.equal(kvLog.length, 10);
  });
});

describe('queue adapter', () => {
  it('pushes one event per job to the queue named in the manifest', async () => {
    assert.equal(QUEUE_KEY, 'check-queue');
    await queuePort.push([{ sourceId: '1', targetId: '2' }, { sourceId: '1', targetId: '3', pageId: '1', version: 4 }]);
    assert.deepEqual(pushed, [
      { queue: 'check-queue', events: [{ body: { sourceId: '1', targetId: '2' } }, { body: { sourceId: '1', targetId: '3', pageId: '1', version: 4 } }] },
    ]);
  });

  it('pushes nothing for no jobs, and a failed push escapes', async () => {
    await queuePort.push([]);
    assert.equal(pushed.length, 0);
    queueFail.push = new Error('queue down');
    await assert.rejects(queuePort.push([{ sourceId: '1', targetId: '2' }]), /queue down/);
  });
});
