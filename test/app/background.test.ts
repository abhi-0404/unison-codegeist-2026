import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Result } from '../../src/app/contract';
import { realEngine } from '../../src/app/engine';
import type { Engine } from '../../src/app/engine';
import { listMismatches } from '../../src/app/agent';
import { createService, bylineTitle } from '../../src/app/service';
import type { Service } from '../../src/app/service';
import { keys } from '../../src/app/store';
import type { StoredResult } from '../../src/app/views';
import { rig, page } from './fakes';
import type { Rig } from './fakes';

const EN = '# Appeals\nYou have 30 days to appeal a decision.\nWrite to appeals@example.com.';
const DE_OLD = '# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.\nSchreiben Sie an appeals@example.com.';
const DE_OK = DE_OLD.replace('14', '30');
const FR_OK = '# Recours\nVous disposez de 30 jours pour contester une décision.\nÉcrivez à appeals@example.com.';

function ok<T>(result: Result<T>): T {
  assert.equal(result.ok, true, result.ok ? '' : `${result.code}: ${result.message}`);
  return (result as { ok: true; data: T }).data;
}

function counting(): { engine: Engine; calls: () => number } {
  let n = 0;
  return { engine: { ...realEngine, analyse: (...a) => (n++, realEngine.analyse(...a)) }, calls: () => n };
}

interface World extends Rig {
  svc: Service;
  en: string;
  de: string;
  fr: string;
}

async function world(engine?: Engine, deText = DE_OLD): Promise<World> {
  const r = rig();
  const en = r.site.seed('Appeals', page(EN));
  const de = r.site.seed('Einsprüche', page(deText));
  const fr = r.site.seed('Recours', page(FR_OK));
  const svc = createService(r.ports, engine);
  ok(await svc.linkPages({ source: en, sourceLang: 'en', target: de, targetLang: 'de' }));
  ok(await svc.linkPages({ source: en, sourceLang: 'en', target: fr, targetLang: 'fr' }));
  return { ...r, svc, en, de, fr };
}

const event = (id: string, extra: Record<string, unknown> = {}) => ({
  content: { id, type: 'page', status: 'current', version: { number: 2 }, ...extra },
});

describe('trigger', () => {
  it('stops cheaply for a page that is not linked', async () => {
    const w = await world();
    const stray = w.site.seed('Stray', page(EN));
    w.store.reads = 0;
    assert.equal(await w.svc.onPageUpdated(event(stray)), 0);
    assert.equal(w.store.reads, 1, 'one lookup');
    assert.equal(w.queue.jobs.length, 0);
    assert.equal(w.site.calls.app + w.site.calls.user > 0, true);
  });

  it('drops events caused by our own write (selfGenerated)', async () => {
    const w = await world();
    assert.equal(await w.svc.onPageUpdated({ ...event(w.en), selfGenerated: true }), 0);
    assert.equal(w.queue.jobs.length, 0);
  });

  it('does not touch Confluence at all', async () => {
    const w = await world();
    const before = { ...w.site.calls };
    await w.svc.onPageUpdated(event(w.en));
    assert.deepEqual(w.site.calls, before);
  });

  it('queues every pair when the source changes, and one pair when a translation changes', async () => {
    const w = await world();
    assert.equal(await w.svc.onPageUpdated(event(w.en)), 2);
    assert.deepEqual(w.queue.jobs.map((j) => j.targetId).sort(), [w.de, w.fr].sort());
    w.queue.jobs.length = 0;
    assert.equal(await w.svc.onPageUpdated(event(w.de)), 1);
    assert.deepEqual(w.queue.jobs, [{ sourceId: w.en, targetId: w.de, pageId: w.de, version: 2 }]);
  });

  it('queues IDs only, never page content', async () => {
    const w = await world();
    await w.svc.onPageUpdated(event(w.en));
    for (const job of w.queue.jobs) assert.ok(Object.values(job).every((v) => typeof v === 'string' || typeof v === 'number'));
    assert.ok(!JSON.stringify(w.queue.jobs).includes('appeal'));
  });

  it('ignores other content types, trashed pages and bad input', async () => {
    const w = await world();
    assert.equal(await w.svc.onPageUpdated(event(w.en, { type: 'blogpost' })), 0);
    assert.equal(await w.svc.onPageUpdated(event(w.en, { status: 'trashed' })), 0);
    assert.equal(await w.svc.onPageUpdated({}), 0);
    assert.equal(await w.svc.onPageUpdated(event('abc')), 0);
    assert.equal(w.queue.jobs.length, 0);
  });
});

describe('worker', () => {
  it('checks as the app and stores the result', async () => {
    const w = await world(undefined, DE_OK);
    w.site.edit(w.de, page(DE_OLD));
    const userCalls = w.site.calls.user;
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de, pageId: w.de, version: 2 }), 'done');
    assert.equal(w.site.calls.user, userCalls, 'background work never uses the person');
    const stored = (await w.store.get<StoredResult>(keys.result(w.en, w.de))) as StoredResult;
    assert.equal(stored.targetVersion, 2);
    assert.equal(stored.counts.differs, 1);
  });

  it('is idempotent: a double delivery does the work once', async () => {
    const c = counting();
    const w = await world(c.engine, DE_OK);
    w.site.edit(w.de, page(DE_OLD));
    const job = { sourceId: w.en, targetId: w.de, pageId: w.de, version: 2 };
    const before = c.calls();
    assert.deepEqual([await w.svc.runCheckJob(job), await w.svc.runCheckJob(job)], ['done', 'skipped']);
    assert.equal(c.calls() - before, 1);
    // A job for versions that were already checked is skipped, too.
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.fr }), 'skipped');
  });

  it('reads the latest page, so an old job still stores a current result', async () => {
    const w = await world();
    w.site.edit(w.de, page(DE_OK));
    w.site.edit(w.de, page(DE_OLD));
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de, pageId: w.de, version: 2 }), 'done');
    assert.equal(((await w.store.get<StoredResult>(keys.result(w.en, w.de))) as StoredResult).targetVersion, 3);
  });

  it('asks for a retry when the page still shows an older version than the event', async () => {
    const w = await world();
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de, pageId: w.de, version: 9 }), 'retry');
  });

  it('handles a missing page without an error', async () => {
    const w = await world();
    w.site.pages.delete(w.de);
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de }), 'missing');
    w.site.hidden.add(w.fr);
    w.site.edit(w.fr, page(FR_OK + '\nNote.'));
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.fr }), 'done', 'the app can read what the person cannot');
  });

  it('skips jobs for pairs that are no longer linked or are malformed', async () => {
    const w = await world();
    ok(await w.svc.unlinkPage({ sourceId: w.en, targetId: w.de }));
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de }), 'skipped');
    assert.equal(await w.svc.runCheckJob({ sourceId: 'x', targetId: w.de }), 'skipped');
    assert.equal(await w.svc.runCheckJob(undefined as never), 'skipped');
  });

  it('does not show app-checked results to a person who cannot open the pages', async () => {
    const w = await world();
    assert.equal(await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de }), 'skipped');
    w.site.edit(w.de, page(DE_OK));
    await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de });
    w.site.hidden.add(w.de);
    const view = ok(await w.svc.getPageView({ pageId: w.en }));
    assert.ok(!JSON.stringify(view).includes('Einsprüche'));
    if (view.state !== 'linked') throw new Error('linked');
    assert.equal(view.set.pairs.find((p) => p.targetId === w.de)?.counts, undefined);
  });
});

describe('byline', () => {
  it('says "Link a translation" for an unlinked page and for junk', async () => {
    const w = await world();
    const stray = w.site.seed('Stray', page(EN));
    assert.equal((await w.svc.bylineText(stray)).title, 'Link a translation');
    assert.equal((await w.svc.bylineText('')).title, 'Link a translation');
  });

  it('counts problems on the source and agrees with every language otherwise', async () => {
    const w = await world();
    assert.equal((await w.svc.bylineText(w.en)).title, '1 fact differs');
    assert.equal((await w.svc.bylineText(w.fr)).title, 'Agrees with English');
    assert.equal((await w.svc.bylineText(w.de)).title, '1 fact differs');
    w.site.edit(w.de, page(DE_OK));
    ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    assert.equal((await w.svc.bylineText(w.en)).title, 'Agrees with 2 languages');
    assert.equal((await w.svc.bylineText(w.de)).title, 'Agrees with English');
  });

  it('never says "Agrees" about a page that changed after the check', async () => {
    const w = await world(undefined, DE_OK);
    assert.equal((await w.svc.bylineText(w.en)).title, 'Agrees with 2 languages');
    // The English page moves on and the worker has not run (or the event was lost).
    w.site.edit(w.en, page(EN.replace('30', '14')));
    for (const id of [w.en, w.de, w.fr]) assert.equal((await w.svc.bylineText(id)).title, 'Out of date');
    await w.svc.runCheckJob({ sourceId: w.en, targetId: w.de });
    assert.equal((await w.svc.bylineText(w.de)).title, '1 fact differs');
    assert.equal((await w.svc.bylineText(w.en)).title, 'Out of date', 'the French pair is still old');
    assert.equal((await w.svc.bylineText(w.fr)).title, 'Out of date');
  });

  it('says "Out of date" after a translation changed and after an engine change', async () => {
    const w = await world(undefined, DE_OK);
    w.site.edit(w.de, page(DE_OLD));
    assert.equal((await w.svc.bylineText(w.de)).title, 'Out of date');
    assert.equal((await w.svc.bylineText(w.fr)).title, 'Agrees with English', 'the other pair is still current');
    const key = keys.result(w.en, w.fr);
    const stored = (await w.store.get<StoredResult>(key)) as StoredResult;
    await w.store.set(key, { ...stored, rev: 4 });
    assert.equal((await w.svc.bylineText(w.fr)).title, 'Out of date');
  });

  it('says "Not checked yet" before the first check', async () => {
    const w = await world();
    for (const key of w.store.keys('result:')) await w.store.delete(key);
    assert.equal((await w.svc.bylineText(w.en)).title, 'Not checked yet');
    assert.equal((await w.svc.bylineText(w.de)).title, 'Not checked yet');
  });

  it('shows no values and never fails', async () => {
    const w = await world();
    const text = JSON.stringify(await w.svc.bylineText(w.en));
    assert.ok(!/Tage|days|30|14/.test(text), text);
    const broken = createService({ ...w.ports, store: { ...w.ports.store, get: async () => Promise.reject(new Error('boom')) } });
    assert.deepEqual((await broken.bylineText(w.en)).title, 'Unison');
  });

  it('shows no counts when the person cannot open a page of the pair', async () => {
    // Restricted translation: its pair is not counted, the other pair still is.
    const w = await world();
    w.site.hidden.add(w.de);
    const own = (await w.svc.bylineText(w.en)).title;
    assert.equal(own, 'Agrees with 1 language');
    assert.equal((await w.svc.bylineText(w.de)).title, 'Unison');
    w.site.hidden.add(w.fr);
    assert.equal((await w.svc.bylineText(w.en)).title, 'Unison', 'no pair is readable: neutral, no counts');
  });

  it('shows no counts when the source is restricted', async () => {
    const w = await world();
    w.site.hidden.add(w.en);
    for (const id of [w.en, w.de, w.fr]) assert.equal((await w.svc.bylineText(id)).title, 'Unison');
  });

  it('is neutral when the read as the person fails, consent included', async () => {
    const w = await world();
    w.site.userNeedsConsent = true;
    const appCalls = w.site.calls.app;
    assert.deepEqual(await w.svc.bylineText(w.en), { title: 'Unison', tooltip: 'Unison checks facts, not meaning.' });
    assert.equal(w.site.calls.app, appCalls);
  });

  it('uses the words of the plan', () => {
    const result = (counts: Partial<StoredResult['counts']>): StoredResult => ({
      rev: 1,
      sourceId: '1',
      targetId: '2',
      sourceVersion: 1,
      targetVersion: 1,
      checkedAt: '',
      counts: { agrees: 0, differs: 0, missing: 0, extra: 0, cannotTell: 0, ...counts },
      findings: [],
      truncated: false,
      notChecked: { source: [], target: [] },
    });
    assert.equal(bylineTitle(3, [result({ agrees: 4 }), result({ agrees: 2 }), result({ agrees: 1 })]), 'Agrees with 3 languages');
    assert.equal(bylineTitle(1, [result({ agrees: 4 })]), 'Agrees with 1 language');
    assert.equal(bylineTitle(2, [result({ differs: 1 }), result({ missing: 1, extra: 1 })]), '3 facts differ');
    assert.equal(bylineTitle(2, [result({ cannotTell: 3 }), result({ agrees: 1 })]), '3 facts to review');
    assert.equal(bylineTitle(1, [result({ cannotTell: 1 })]), '1 fact to review');
    assert.equal(bylineTitle(2, [result({ agrees: 1 })]), 'Not checked yet');
    assert.equal(bylineTitle(1, [result({})]), 'No facts to compare');
  });
});

describe('storage size', () => {
  it('keeps at most 200 findings and stays under the value limit', async () => {
    const rows = 450;
    const pad = ' note'.repeat(40);
    const mk = (n: (i: number) => number, word: string) =>
      page(['# Prices', ...Array.from({ length: rows }, (_, i) => `| ${word} ${i}${pad} | €${n(i)}.50 |`)].join('\n'));
    const r = rig();
    const en = r.site.seed('Big', mk((i) => 100 + i, 'Item'));
    const de = r.site.seed('Gross', mk((i) => 900 + i, 'Posten'));
    const svc = createService(r.ports);
    ok(await svc.linkPages({ source: en, sourceLang: 'en', target: de, targetLang: 'de' }));
    const stored = (await r.store.get<StoredResult>(keys.result(en, de))) as StoredResult;
    assert.equal(stored.findings.length, 200);
    assert.equal(stored.truncated, true);
    assert.ok(stored.counts.differs >= 400, `counts are complete: ${JSON.stringify(stored.counts)}`);
    assert.ok(r.store.largest < 240 * 1024, `largest value ${r.store.largest}`);
    assert.ok(stored.findings.every((f) => f.verdict !== 'AGREES'));
    // The view stays within the same cap.
    const view = ok(await svc.checkPair({ sourceId: en, targetId: de }));
    // The screen is told that the list was cut, and the agent counts every fact to review, not only the stored ones.
    assert.equal(view.truncated, true);
    const total = view.counts.differs + view.counts.missing + view.counts.extra + view.counts.cannotTell;
    assert.ok(total > view.findings.length);
    const agent = (await listMismatches(svc, { pageId: en })) as { total: number; notShown: number; mismatches: unknown[] };
    assert.equal(agent.total, total);
    assert.equal(agent.notShown, total - agent.mismatches.length);
    assert.equal(view.findings.length, 200);
    assert.equal(view.counts.differs, stored.counts.differs);
  });
});
