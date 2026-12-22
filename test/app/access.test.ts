import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Result } from '../../src/app/contract';
import { createService } from '../../src/app/service';
import { SAMPLE_LOCK_STALE_MS, keys } from '../../src/app/store';
import type { SampleLock } from '../../src/app/store';
import { rig, page } from './fakes';

const EN = '# Appeals\nYou have 30 days to appeal a decision.';
const DE = '# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.';

function ok<T>(result: Result<T>): T {
  assert.equal(result.ok, true, result.ok ? '' : `${result.code}: ${result.message}`);
  return (result as { ok: true; data: T }).data;
}

function code<T>(result: Result<T>): string {
  assert.equal(result.ok, false, 'expected a failure');
  return (result as { ok: false; code: string }).code;
}

function world() {
  const r = rig();
  const en = r.site.seed('Appeals policy', page(EN));
  const de = r.site.seed('Einspruchsrichtlinie', page(DE));
  return { ...r, svc: createService(r.ports), en, de };
}

const input = (w: ReturnType<typeof world>) => ({ source: w.en, sourceLang: 'en' as const, target: w.de, targetLang: 'de' as const });

describe('linking and unlinking need edit rights', () => {
  it('refuses to link when the source or the translation is read only, and stores nothing', async () => {
    for (const which of ['en', 'de', 'both'] as const) {
      const w = world();
      if (which !== 'de') w.site.readOnly.add(w.en);
      if (which !== 'en') w.site.readOnly.add(w.de);
      const result = await w.svc.linkPages(input(w));
      assert.equal(code(result), 'NO_WRITE_ACCESS', which);
      const message = (result as { ok: false; message: string }).message;
      assert.match(message, /edit both of them/);
      assert.match(message, which === 'both' ? /either page/ : which === 'en' ? /original page/ : /translation page/);
      assert.deepEqual(w.store.keys(), [], 'no claim and no set were written');
    }
  });

  it('links when the person can edit both pages', async () => {
    const w = world();
    assert.equal(ok(await w.svc.linkPages(input(w))).pairs.length, 1);
  });

  it('a failed permission lookup stops the link: it is never read as permission', async () => {
    const w = world();
    w.site.canEditFails = true;
    assert.equal(code(await w.svc.linkPages(input(w))), 'TEMPORARY');
    assert.deepEqual(w.store.keys(), []);
  });

  it('still reports a hidden page as not found before it says anything about editing', async () => {
    const w = world();
    w.site.hidden.add(w.de);
    assert.equal(code(await w.svc.linkPages(input(w))), 'NOT_FOUND');
  });

  it('unlink needs edit rights on at least one of the two pages', async () => {
    const w = world();
    ok(await w.svc.linkPages(input(w)));
    w.site.readOnly.add(w.en);
    w.site.readOnly.add(w.de);
    assert.equal(code(await w.svc.unlinkPage({ sourceId: w.en, targetId: w.de })), 'NO_WRITE_ACCESS');
    assert.ok(w.store.data.has(keys.set(w.en)), 'the link is still there');
    w.site.readOnly.delete(w.de);
    ok(await w.svc.unlinkPage({ sourceId: w.en, targetId: w.de }));
    assert.deepEqual(w.store.keys(), []);
  });

  it('the page view and the fix preview say when the person cannot edit', async () => {
    const w = world();
    const free = ok(await w.svc.getPageView({ pageId: w.en }));
    assert.equal(free.state === 'unlinked' && free.page.canEdit, true);
    w.site.readOnly.add(w.en);
    const view = ok(await w.svc.getPageView({ pageId: w.en }));
    assert.equal(view.state === 'unlinked' && view.page.canEdit, false);
    w.site.canEditFails = true;
    const unknown = ok(await w.svc.getPageView({ pageId: w.en }));
    assert.equal(unknown.state === 'unlinked' && 'canEdit' in unknown.page, false, 'unknown is left out, the server still decides on link');
  });

  it('the fix preview carries canEdit for the translation page', async () => {
    const w = world();
    ok(await w.svc.linkPages(input(w)));
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const f = view.findings.find((x) => x.fixable);
    assert.ok(f);
    const at = { key: f.key, sourceId: w.en, targetId: w.de, sourceVersion: view.source.version, targetVersion: view.target.version };
    assert.equal(ok(await w.svc.previewFix(at)).canEdit, true);
    w.site.readOnly.add(w.de);
    assert.equal(ok(await w.svc.previewFix(at)).canEdit, false);
    assert.equal(code(await w.svc.applyFix({ ...at, newText: ok(await w.svc.previewFix(at)).newText })), 'NO_WRITE_ACCESS');
  });
});

describe('hidden pages never send their IDs', () => {
  it('drops a set that is entirely hidden and sends no ID for a hidden member', async () => {
    const w = world();
    ok(await w.svc.linkPages(input(w)));
    w.site.hidden.add(w.de);
    const overview = ok(await w.svc.getOverview());
    const text = JSON.stringify(overview);
    assert.ok(!text.includes(w.de) && !text.includes('Einspruchsrichtlinie'));
    assert.equal(overview.sets[0]?.pairs[0]?.targetId, undefined);
    assert.equal(overview.sets[0]?.pairs[0]?.sourceId, w.en, 'a readable page keeps its ID');
    w.site.hidden.add(w.en);
    assert.deepEqual(ok(await w.svc.getOverview()).sets, []);
  });

  it('a hidden source sends neither its ID nor its title, and the pair carries no IDs at all', async () => {
    const w = world();
    ok(await w.svc.linkPages(input(w)));
    w.site.hidden.add(w.en);
    const overview = ok(await w.svc.getOverview());
    const text = JSON.stringify(overview);
    assert.ok(!text.includes(`"${w.en}"`) && !text.includes('Appeals policy'));
    assert.equal(overview.sets[0]?.pairs[0]?.sourceId, undefined);
  });
});

describe('sample lock', () => {
  const lockOf = (w: ReturnType<typeof world>): SampleLock | undefined => {
    const text = w.store.data.get(keys.sampleLock);
    return text ? (JSON.parse(text) as SampleLock) : undefined;
  };
  const hold = (w: ReturnType<typeof world>, status: SampleLock['status'], ageMs: number) =>
    w.store.data.set(keys.sampleLock, JSON.stringify({ status, at: new Date(w.site.clock - ageMs).toISOString(), token: 'other' }));

  it('forget during a running create changes nothing and says BUSY', async () => {
    const w = world();
    ok(await w.svc.createSample({ spaceId: '10' }));
    const before = w.store.keys();
    hold(w, 'creating', 5_000);
    assert.equal(code(await w.svc.forgetSample()), 'BUSY');
    assert.equal(code(await w.svc.removeSample()), 'BUSY');
    assert.equal(code(await w.svc.createSample({ spaceId: '10' })), 'BUSY');
    assert.deepEqual(w.store.keys().filter((k) => k !== keys.sampleLock), before, 'nothing was deleted');
    assert.equal(lockOf(w)?.token, 'other', 'the lock of the running call is left alone');
  });

  it('a lock that is older than the timeout is taken over', async () => {
    const w = world();
    ok(await w.svc.createSample({ spaceId: '10' }));
    hold(w, 'creating', SAMPLE_LOCK_STALE_MS + 1);
    assert.deepEqual(ok(await w.svc.forgetSample()), { forgotten: 5 });
    assert.equal(lockOf(w), undefined, 'released after the call');
  });

  it('an unreadable lock does not block for ever', async () => {
    const w = world();
    w.store.data.set(keys.sampleLock, JSON.stringify({ status: 'creating', at: 'not a date', token: 'x' }));
    assert.equal(ok(await w.svc.createSample({ spaceId: '10' })).sample, true);
  });

  it('the lock is released after success and after a failure', async () => {
    const w = world();
    ok(await w.svc.createSample({ spaceId: '10' }));
    assert.equal(lockOf(w), undefined);
    assert.equal(code(await w.svc.createSample({ spaceId: '10' })), 'BAD_INPUT');
    assert.equal(lockOf(w), undefined);
    ok(await w.svc.removeSample());
    assert.equal(lockOf(w), undefined);
  });

  it('parallel forget and create: the second caller waits out, nothing is half deleted', async () => {
    const w = world();
    const [created, forgot] = await Promise.all([w.svc.createSample({ spaceId: '10' }), w.svc.forgetSample()]);
    assert.equal(code(forgot), 'BUSY');
    assert.equal(ok(created).sample, true);
    assert.equal(w.site.pages.size, 7, 'two seeded pages and the five sample pages');
    assert.equal(w.store.keys('set:').length, 1);
  });
});
