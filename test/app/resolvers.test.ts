import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import type { Api, PairView, Result } from '../../src/app/contract';
import type { Ports } from '../../src/app/ports';
import { keys } from '../../src/app/store';
import { page } from '../dev/markup';
import { NeedsAuthenticationError, calls, kvData, reset, respond, serviceSpy, site } from './forge-stub';

const { handler } = await import('../../src/resolvers/index');

mock.method(console, 'warn', () => {});

beforeEach(reset);

/** Calls a resolver the way the Forge runtime does. */
function invoke(functionKey: string, payload?: unknown, accountId: string | undefined = 'acc-1'): Promise<unknown> {
  const run = handler as unknown as (event: unknown, runtime: unknown) => Promise<unknown>;
  return run({ call: { functionKey, ...(payload === undefined ? {} : { payload }) }, context: {} }, accountId ? { principal: { accountId } } : undefined);
}

const AT = { sourceId: '1', targetId: '2', key: 'k', sourceVersion: 3, targetVersion: 4 };

/**
 * One entry per function of the contract the screens use. The type makes a new Api name fail the typecheck
 * until it is listed here. `input` false means the service method takes no argument.
 */
const CASES: { [K in keyof Api]: { payload: Api[K]['in']; input: boolean } } = {
  getPageView: { payload: { pageId: '1' }, input: true },
  linkPages: { payload: { source: '1', sourceLang: 'en', target: '2', targetLang: 'de' }, input: true },
  unlinkPage: { payload: { sourceId: '1', targetId: '2' }, input: true },
  checkPair: { payload: { sourceId: '1', targetId: '2' }, input: true },
  explainFinding: { payload: AT, input: true },
  previewFix: { payload: AT, input: true },
  applyFix: { payload: { ...AT, newText: '30' }, input: true },
  getOverview: { payload: {}, input: false },
  listSpaces: { payload: {}, input: false },
  createSample: { payload: { spaceId: '10' }, input: true },
  removeSample: { payload: {}, input: false },
  forgetSample: { payload: {}, input: false },
};

describe('resolver wiring', () => {
  for (const [name, { payload, input }] of Object.entries(CASES)) {
    it(`${name} calls service.${name} with the payload and the account of the caller`, async () => {
      const seen: { method: string; args: unknown[] }[] = [];
      const ports: Ports[] = [];
      serviceSpy.create = (p) => {
        ports.push(p);
        const method = (m: string) => async (...args: unknown[]) => (seen.push({ method: m, args }), { ok: true, data: m });
        return Object.fromEntries(Object.keys(CASES).map((m) => [m, method(m)]));
      };
      assert.deepEqual(await invoke(name, payload, 'acc-7'), { ok: true, data: name });
      assert.deepEqual(seen, [{ method: name, args: input ? [payload] : [] }]);
      assert.equal(ports.length, 1);
      assert.equal(ports[0]!.accountId, 'acc-7');
      // The account belongs to one call: the next caller does not inherit it.
      await invoke(name, payload, 'acc-8');
      assert.equal(ports[1]!.accountId, 'acc-8');
      await handler({ call: { functionKey: name, payload }, context: {} } as never, undefined as never);
      assert.equal(ports[2]!.accountId, undefined);
    });
  }

  it('has no definition for an unknown name', async () => {
    await assert.rejects(invoke('dropEverything'), /no definition/);
  });
});

const EN = '# Appeals\nYou have 30 days to appeal a decision.';
const DE = '# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.';

function linked() {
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
    { id: '1', title: 'Appeals', version: 3, adf: page(EN) },
    { id: '2', title: 'Einsprüche', version: 8, adf: page(DE) },
  ];
  respond(site(pages));
  return pages;
}

function ok<T>(result: unknown): T {
  const r = result as Result<T>;
  assert.equal(r.ok, true, r.ok ? '' : `${r.code}: ${r.message}`);
  return (r as { data: T }).data;
}

describe('through the resolver, the real service and the Forge adapters', () => {
  it('checks, previews and applies a fix: one PUT as the user with the next version', async () => {
    const pages = linked();
    const view = ok<PairView>(await invoke('checkPair', { sourceId: '1', targetId: '2' }));
    const finding = view.findings.find((f) => f.fixable);
    assert.ok(finding, 'a fixable finding');
    const at = { sourceId: '1', targetId: '2', key: finding.key, sourceVersion: 3, targetVersion: 8 };

    const preview = ok<{ newText: string }>(await invoke('previewFix', at));
    assert.equal(calls.filter((c) => c.method !== 'GET').length, 0, 'a preview writes nothing');

    const done = ok<{ confirmed: boolean; newVersion: number }>(await invoke('applyFix', { ...at, newText: preview.newText }));
    assert.deepEqual([done.confirmed, done.newVersion], [true, 9]);
    const writes = calls.filter((c) => c.method !== 'GET');
    assert.equal(writes.length, 1);
    assert.equal(writes[0]!.method, 'PUT');
    assert.equal(writes[0]!.path, '/wiki/api/v2/pages/2');
    assert.equal(writes[0]!.who, 'user');
    assert.equal(JSON.parse(writes[0]!.body!).version.number, 9);
    assert.match(JSON.stringify(pages[1]!.adf), /30 Tage/);
    assert.deepEqual([...new Set(calls.map((c) => c.who))], ['user']);
  });

  it('a refused write says that the person has no permission', async () => {
    const pages = linked();
    const view = ok<PairView>(await invoke('checkPair', { sourceId: '1', targetId: '2' }));
    const finding = view.findings.find((f) => f.fixable)!;
    const serve = site(pages);
    respond((c) => (c.method === 'PUT' ? { status: 403 } : serve(c)));
    const at = { sourceId: '1', targetId: '2', key: finding.key, sourceVersion: 3, targetVersion: 8 };
    const preview = ok<{ newText: string }>(await invoke('previewFix', at));
    const result = (await invoke('applyFix', { ...at, newText: preview.newText })) as { ok: boolean; code?: string };
    assert.deepEqual([result.ok, result.code], [false, 'NO_WRITE_ACCESS']);
  });

  it('lets the consent error escape, so Forge can ask the person', async () => {
    linked();
    respond(() => ({ status: 401 }));
    await assert.rejects(invoke('checkPair', { sourceId: '1', targetId: '2' }), (e) => e instanceof NeedsAuthenticationError);
    const thrown = new NeedsAuthenticationError('Authentication Required', 'atlassian-token-service-key');
    respond(() => {
      throw thrown;
    });
    await assert.rejects(invoke('getPageView', { pageId: '1' }), (e) => e === thrown);
    await assert.rejects(invoke('listSpaces'), (e) => e === thrown);
  });

  it('answers a missing payload with BAD_INPUT, without a request', async () => {
    for (const name of ['getPageView', 'createSample']) {
      const result = (await invoke(name)) as { code?: string };
      assert.equal(result.code, 'BAD_INPUT', name);
    }
    assert.equal(calls.length, 0);
  });
});
