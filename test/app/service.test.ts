import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Result } from '../../src/app/contract';
import { createService } from '../../src/app/service';
import type { Service } from '../../src/app/service';
import { realEngine } from '../../src/app/engine';
import type { Engine } from '../../src/app/engine';
import { keys } from '../../src/app/store';
import type { SetRecord } from '../../src/app/store';
import type { StoredResult } from '../../src/app/views';
import { hookedStore, rig, page } from './fakes';
import type { Rig } from './fakes';

const EN_OLD = '# Appeals\nYou have 14 days to appeal a decision.\nWrite to appeals@example.com.';
const EN_NEW = '# Appeals\nYou have 30 days to appeal a decision.\nWrite to appeals@example.com.';
const DE = '# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.\nSchreiben Sie an appeals@example.com.';
const FR = '# Recours\nVous disposez de 30 jours pour contester une décision.\nÉcrivez à appeals@example.com.';

function ok<T>(result: Result<T>): T {
  assert.equal(result.ok, true, result.ok ? '' : `${result.code}: ${result.message}`);
  return (result as { ok: true; data: T }).data;
}

function failed<T>(result: Result<T>, code: string): string {
  assert.equal(result.ok, false, 'expected a failure');
  const r = result as { ok: false; code: string; message: string };
  assert.equal(r.code, code, r.message);
  return r.message;
}

function countingEngine(): { engine: Engine; analysed: () => number } {
  let n = 0;
  return {
    engine: { ...realEngine, analyse: (...args) => (n++, realEngine.analyse(...args)) },
    analysed: () => n,
  };
}

interface World extends Rig {
  svc: Service;
  en: string;
  de: string;
  fr: string;
}

/** English v2 has 30 days, German v1 still says 14 Tage. French agrees with English. */
function world(engine?: Engine): World {
  const r = rig();
  const en = r.site.seed('Appeals policy', page(EN_OLD));
  const de = r.site.seed('Einspruchsrichtlinie', page(DE));
  const fr = r.site.seed('Politique de recours', page(FR));
  r.site.edit(en, page(EN_NEW));
  return { ...r, svc: createService(r.ports, engine), en, de, fr };
}

async function link(w: World, source = w.en, target = w.de, targetLang: 'de' | 'fr' | 'es' = 'de') {
  return ok(await w.svc.linkPages({ source, sourceLang: 'en', target, targetLang }));
}

async function firstProblem(w: World, target = w.de) {
  const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: target }));
  const finding = view.findings.find((f) => f.verdict === 'DIFFERS');
  assert.ok(finding, 'a DIFFERS finding');
  return { view, finding, at: { sourceId: w.en, targetId: target, key: finding.key, sourceVersion: view.source.version, targetVersion: view.target.version } };
}

describe('linking', () => {
  it('links two pages, checks them and returns counts', async () => {
    const w = world();
    const set = await link(w);
    assert.equal(set.source.access, 'ok');
    assert.equal(set.pairs.length, 1);
    assert.equal(set.pairs[0]?.counts?.differs, 1);
    assert.equal(set.pairs[0]?.stale, false);
    assert.equal(set.sample, false);
    assert.ok(w.store.data.has(keys.page(w.de)) && w.store.data.has(keys.set(w.en)) && w.store.data.has(keys.result(w.en, w.de)));
  });

  it('accepts page addresses', async () => {
    const w = world();
    const set = ok(
      await w.svc.linkPages({
        source: `https://acme.atlassian.net/wiki/spaces/DOC/pages/${w.en}/Appeals+policy`,
        sourceLang: 'en',
        target: `https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=${w.de}`,
        targetLang: 'de',
      }),
    );
    assert.equal(set.pairs[0]?.targetId, w.de);
  });

  it('rejects short links with advice and does not store anything', async () => {
    const w = world();
    const message = failed(
      await w.svc.linkPages({ source: 'https://acme.atlassian.net/wiki/x/AbC', sourceLang: 'en', target: w.de, targetLang: 'de' }),
      'BAD_INPUT',
    );
    assert.match(message, /short link/);
    assert.equal(w.store.data.size, 0);
  });

  it('validates languages, regions and identical pages', async () => {
    const w = world();
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'en', target: w.en, targetLang: 'de' }), 'BAD_INPUT');
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'en', target: w.de, targetLang: 'en' }), 'BAD_INPUT');
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'xx' as 'en', target: w.de, targetLang: 'de' }), 'BAD_INPUT');
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'en', sourceRegion: 'USA', target: w.de, targetLang: 'de' }), 'BAD_INPUT');
    assert.equal(w.store.data.size, 0);
  });

  it('allows three translations, one per language, and no fourth', async () => {
    const w = world();
    const es = w.site.seed('Es', page(DE));
    const it2 = w.site.seed('It', page(DE));
    await link(w);
    await link(w, w.en, w.fr, 'fr');
    await link(w, w.en, es, 'es');
    const set = ok(await w.svc.getPageView({ pageId: w.en }));
    assert.equal(set.state === 'linked' && set.set.pairs.length, 3);
    // Another French page: the language is taken. Another Spanish page after three: the set is full.
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'en', target: it2, targetLang: 'fr' }), 'BAD_INPUT');
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'en', target: it2, targetLang: 'de' }), 'BAD_INPUT');
    assert.equal(w.store.data.has(keys.page(it2)), false, 'a rejected link leaves no claim behind');
  });

  it('a page belongs to one set only', async () => {
    const w = world();
    await link(w);
    // The German page is already a translation.
    failed(await w.svc.linkPages({ source: w.fr, sourceLang: 'fr', target: w.de, targetLang: 'de' }), 'ALREADY_LINKED');
    // The German page cannot become a source while it is a translation.
    failed(await w.svc.linkPages({ source: w.de, sourceLang: 'de', target: w.fr, targetLang: 'fr' }), 'ALREADY_LINKED');
    // A page that is a source cannot be linked as somebody's translation.
    failed(await w.svc.linkPages({ source: w.fr, sourceLang: 'fr', target: w.en, targetLang: 'en' }), 'ALREADY_LINKED');
    assert.equal(w.store.data.has(keys.page(w.fr)), false);
  });

  it('two parallel requests for one translation: only one wins', async () => {
    const w = world();
    const other = w.site.seed('Other source', page(EN_OLD));
    const results = await Promise.all([
      w.svc.linkPages({ source: w.en, sourceLang: 'en', target: w.de, targetLang: 'de' }),
      w.svc.linkPages({ source: other, sourceLang: 'en', target: w.de, targetLang: 'de' }),
    ]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => !r.ok && r.code === 'ALREADY_LINKED').length, 1);
  });

  it('unlinks, and removes the set when the last translation goes', async () => {
    const w = world();
    await link(w);
    await link(w, w.en, w.fr, 'fr');
    ok(await w.svc.unlinkPage({ sourceId: w.en, targetId: w.de }));
    assert.equal(w.store.data.has(keys.page(w.de)), false);
    assert.equal(w.store.data.has(keys.result(w.en, w.de)), false);
    assert.equal((await w.store.get<SetRecord>(keys.set(w.en)))?.translations.length, 1);
    ok(await w.svc.unlinkPage({ sourceId: w.en, targetId: w.fr }));
    assert.deepEqual(w.store.keys(), []);
  });
});

describe('permissions', () => {
  it('hides a restricted translation: no title, value or count', async () => {
    const w = world();
    await link(w);
    await link(w, w.en, w.fr, 'fr');
    w.site.hidden.add(w.de);
    const view = ok(await w.svc.getPageView({ pageId: w.en }));
    assert.equal(view.state, 'linked');
    if (view.state !== 'linked') return;
    const de = view.set.pairs.find((p) => p.target.access === 'hidden');
    assert.deepEqual(de?.target, { access: 'hidden', role: 'translation', lang: 'de' });
    assert.equal(de?.targetId, undefined, 'the ID of a hidden page is not sent');
    assert.ok(!JSON.stringify(view).includes(`"${w.de}"`));
    assert.equal(de?.counts, undefined);
    assert.equal(de?.checkedAt, undefined);
    assert.equal(de?.stale, false);
    const fr = view.set.pairs.find((p) => p.targetId === w.fr);
    assert.equal(fr?.target.access, 'ok');
    assert.ok(fr?.counts);
    assert.ok(!JSON.stringify(view).includes('Einspruchsrichtlinie'));
  });

  it('hides everything from a restricted source', async () => {
    const w = world();
    await link(w);
    w.site.hidden.add(w.en);
    const view = ok(await w.svc.getPageView({ pageId: w.de }));
    if (view.state !== 'linked') throw new Error('linked');
    assert.deepEqual(view.set.source, { access: 'hidden', role: 'source', lang: 'en' });
    assert.equal(view.set.pairs[0]?.counts, undefined);
    assert.equal(view.set.pairs[0]?.sourceId, undefined, 'the ID of a hidden source is not sent');
    assert.ok(!JSON.stringify(view).includes(`"${w.en}"`));
    assert.ok(!JSON.stringify(view).includes('Appeals policy'));
  });

  it('a page the person cannot open is NOT_FOUND, linked or not', async () => {
    const w = world();
    await link(w);
    w.site.hidden.add(w.de);
    failed(await w.svc.getPageView({ pageId: w.de }), 'NOT_FOUND');
    failed(await w.svc.getPageView({ pageId: '99999' }), 'NOT_FOUND');
  });

  it('every pair function returns nothing when either page is hidden', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    for (const hide of [w.de, w.en]) {
      w.site.hidden.clear();
      w.site.hidden.add(hide);
      const messages = [
        failed(await w.svc.checkPair(at), 'NOT_FOUND'),
        failed(await w.svc.explainFinding(at), 'NOT_FOUND'),
        failed(await w.svc.previewFix(at), 'NOT_FOUND'),
        failed(await w.svc.applyFix({ ...at, newText: '30 Tage' }), 'NOT_FOUND'),
        failed(await w.svc.unlinkPage(at), 'NOT_FOUND'),
        failed((await w.svc.inspectPage(hide === w.en ? w.en : w.de)) as Result<unknown>, 'NOT_FOUND'),
      ];
      for (const m of messages) assert.ok(!/Appeals|Einspruch|14|30/.test(m), m);
    }
    assert.equal(w.site.writes, 0);
  });

  it('the overview skips sets that are entirely hidden and hides single members', async () => {
    const w = world();
    await link(w);
    const lone = w.site.seed('Lone', page(EN_OLD));
    const loneDe = w.site.seed('Lone de', page(DE));
    ok(await w.svc.linkPages({ source: lone, sourceLang: 'en', target: loneDe, targetLang: 'de' }));
    w.site.hidden.add(lone);
    w.site.hidden.add(loneDe);
    const overview = ok(await w.svc.getOverview());
    assert.equal(overview.sets.length, 1);
    w.site.hidden.delete(lone);
    const second = ok(await w.svc.getOverview());
    assert.equal(second.sets.length, 2);
    const partly = second.sets.find((s) => s.pairs[0]?.target.access === 'hidden');
    assert.equal(partly?.pairs[0]?.counts, undefined);
    assert.equal(partly?.pairs[0]?.targetId, undefined);
    assert.ok(!JSON.stringify(second).includes(`"${loneDe}"`), 'a hidden page ID never reaches the overview');
  });

  it('lets the consent error escape and never falls back to the app identity', async () => {
    const w = world();
    await link(w);
    w.site.userNeedsConsent = true;
    const appCalls = w.site.calls.app;
    const escapes = (run: () => Promise<unknown>) =>
      assert.rejects(run, (e: Error) => e.name === 'NEEDS_AUTHENTICATION_ERR');
    await escapes(() => w.svc.getPageView({ pageId: w.en }));
    await escapes(() => w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    await escapes(() => w.svc.getOverview());
    await escapes(() => w.svc.createSample({ spaceId: '10' }));
    await escapes(() => w.svc.inspectPage(w.en));
    assert.equal(w.site.calls.app, appCalls, 'the app identity was not used for a user request');
  });
});

describe('checking and stored results', () => {
  it('reuses a stored result while both versions are unchanged', async () => {
    const c = countingEngine();
    const w = world(c.engine);
    await link(w);
    assert.equal(c.analysed(), 1);
    ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    assert.equal(c.analysed(), 1);
    w.site.edit(w.de, page(DE.replace('14', '15')));
    ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    assert.equal(c.analysed(), 2);
  });

  it('marks results stale when a page has a newer version', async () => {
    const w = world();
    await link(w);
    w.site.edit(w.de, page(DE.replace('14', '30')));
    const view = ok(await w.svc.getPageView({ pageId: w.en }));
    if (view.state !== 'linked') throw new Error('linked');
    assert.equal(view.set.pairs[0]?.stale, true);
    assert.equal(view.set.pairs[0]?.counts?.differs, 1, 'the old counts are shown as stale, not recomputed');
    ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const again = ok(await w.svc.getPageView({ pageId: w.en }));
    if (again.state !== 'linked') throw new Error('linked');
    assert.equal(again.set.pairs[0]?.stale, false);
    assert.equal(again.set.pairs[0]?.counts?.differs, 0);
  });

  it('does not let an older check overwrite a newer one', async () => {
    const w = world();
    await link(w);
    const key = keys.result(w.en, w.de);
    const current = (await w.store.get<StoredResult>(key)) as StoredResult;
    await w.store.set(key, { ...current, targetVersion: current.targetVersion + 5, checkedAt: 'newer' });
    // A check of the real (older) versions arrives late.
    w.site.edit(w.de, page(DE));
    ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    assert.equal(((await w.store.get<StoredResult>(key)) as StoredResult).checkedAt, 'newer');
  });

  it('puts exact quotes, offsets and verdicts in the view', async () => {
    const w = world();
    await link(w);
    const { view, finding } = await firstProblem(w);
    assert.equal(finding.source?.quote, '30 days');
    assert.equal(finding.target?.quote, '14 Tage');
    assert.equal(finding.source?.context.slice(finding.source.start, finding.source.end), '30 days');
    assert.equal(finding.target?.context.slice(finding.target.start, finding.target.end), '14 Tage');
    assert.equal(finding.fixable, true);
    assert.equal(view.counts.differs, 1);
    assert.ok(view.findings.every((f) => f.verdict !== 'AGREES'), 'agreements are counted, not listed');
  });
});

describe('preview and apply fix', () => {
  it('previews, applies, reads back and updates the stored result', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    const preview = ok(await w.svc.previewFix(at));
    assert.equal(preview.oldText, '14 Tage');
    assert.equal(preview.newText, '30 Tage');
    assert.equal(preview.after.context.slice(preview.after.start, preview.after.end), '30 Tage');
    assert.equal(w.site.writes, 0, 'a preview never writes');

    const result = ok(await w.svc.applyFix({ ...at, newText: preview.newText }));
    assert.equal(result.confirmed, true);
    assert.equal(result.newVersion, 2);
    assert.equal(result.pair.counts.differs, 0);
    assert.equal(result.pair.target.version, 2);
    const saved = w.site.current(w.de);
    assert.equal(saved.number, 2);
    assert.equal(saved.message, 'Unison: 14 Tage changed to 30 Tage to match the English page');
    assert.match(JSON.stringify(saved.adf), /Sie haben 30 Tage Zeit/);
    // The source page was not touched.
    assert.equal(w.site.must(w.en).versions.length, 2);

    // The trigger drops our own event (selfGenerated), so the stored result must already be current.
    const view = ok(await w.svc.getPageView({ pageId: w.de }));
    if (view.state !== 'linked') throw new Error('linked');
    assert.equal(view.set.pairs[0]?.stale, false);
    assert.equal(view.set.pairs[0]?.counts?.differs, 0);
    const log = w.store.keys('fix:');
    assert.equal(log.length, 1);
    const entry = await w.store.get<{ confirmed: boolean; oldText: string }>(log[0] as string);
    assert.deepEqual([entry?.confirmed, entry?.oldText], [true, '14 Tage']);
    // The app stores no account IDs. Confluence already records who edited the page.
    for (const key of w.store.keys('')) assert.doesNotMatch(JSON.stringify(await w.store.get(key)), /acc-(?:user|author|editor)/, key);
  });

  it('refuses when either page changed since the preview', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    w.site.edit(w.de, page(DE + '\nExtra line.'));
    failed(await w.svc.applyFix({ ...at, newText: '30 Tage' }), 'PAGE_CHANGED');
    failed(await w.svc.previewFix(at), 'PAGE_CHANGED');
    failed(await w.svc.explainFinding(at), 'PAGE_CHANGED');
    const { at: fresh } = await firstProblem(w);
    w.site.edit(w.en, page(EN_NEW + '\nAnother line.'));
    failed(await w.svc.applyFix({ ...fresh, newText: '30 Tage' }), 'PAGE_CHANGED');
    assert.equal(w.site.writes, 0);
  });

  it('maps a version conflict on write to PAGE_CHANGED', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    w.site.conflictOnUpdate = true;
    failed(await w.svc.applyFix({ ...at, newText: '30 Tage' }), 'PAGE_CHANGED');
    assert.equal(w.site.current(w.de).number, 1);
  });

  it('never writes text the server did not compute', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    for (const newText of ['31 Tage', '30 Tage<script>', '', 'x'.repeat(600)]) {
      const r = await w.svc.applyFix({ ...at, newText });
      assert.equal(r.ok, false);
      assert.ok(!r.ok && (r.code === 'FIX_NOT_SAFE' || r.code === 'BAD_INPUT'), newText);
    }
    failed(await w.svc.applyFix({ ...at, newText: 5 as unknown as string }), 'BAD_INPUT');
    assert.equal(w.site.writes, 0);
  });

  it('refuses a finding that has no safe fix, and an unknown key', async () => {
    const w = world();
    w.site.edit(w.de, page('# Einsprüche\nSchreiben Sie an appeals@example.com.'));
    await link(w);
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const missing = view.findings.find((f) => f.verdict === 'MISSING');
    assert.ok(missing);
    assert.equal(missing.fixable, false);
    const at = { sourceId: w.en, targetId: w.de, key: missing.key, sourceVersion: view.source.version, targetVersion: view.target.version };
    failed(await w.svc.previewFix(at), 'FIX_NOT_SAFE');
    failed(await w.svc.applyFix({ ...at, newText: '30 days' }), 'FIX_NOT_SAFE');
    failed(await w.svc.previewFix({ ...at, key: 'nonsense' }), 'PAGE_CHANGED');
  });

  it('refuses a fix on a page with content Confluence marks as unsupported, and writes nothing', async () => {
    for (const type of ['unsupportedBlock', 'confluenceUnsupportedBlock', 'confluenceUnsupportedInline']) {
      const w = world();
      const body = page(DE);
      const odd = { type, attrs: { originalValue: {} } };
      body.content!.push(type.endsWith('Inline') ? { type: 'paragraph', content: [odd] } : odd);
      w.site.edit(w.de, body);
      await link(w);
      const { at } = await firstProblem(w);
      failed(await w.svc.previewFix(at), 'FIX_NOT_SAFE');
      failed(await w.svc.applyFix({ ...at, newText: '30 Tage' }), 'FIX_NOT_SAFE');
      assert.equal(w.site.writes, 0, type);
    }
  });

  it('reports confirmed false when the read-back does not hold the change', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    w.site.dropWrites = true;
    const result = ok(await w.svc.applyFix({ ...at, newText: '30 Tage' }));
    assert.equal(result.confirmed, false);
    assert.equal(result.pair.counts.differs, 1, 'the view shows what was read, not what was hoped for');
    const log = w.store.keys('fix:');
    assert.equal((await w.store.get<{ confirmed: boolean }>(log[0] as string))?.confirmed, false);
  });

  it('retries the read-back for a short time before it gives up', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    const waits: number[] = [];
    const slow = createService({ ...w.ports, sleep: async (ms) => void waits.push(ms) });
    w.site.dropWrites = true;
    ok(await slow.applyFix({ ...at, newText: '30 Tage' }));
    assert.ok(waits.length >= 2 && waits.reduce((a, b) => a + b, 0) <= 5000);
  });

  it('says NO_WRITE_ACCESS for a read-only page', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    w.site.readOnly.add(w.de);
    failed(await w.svc.applyFix({ ...at, newText: '30 Tage' }), 'NO_WRITE_ACCESS');
  });
});

describe('explainFinding', () => {
  it('names the English edit and says the German page was not updated', async () => {
    const w = world();
    await link(w);
    const { at } = await firstProblem(w);
    const cause = ok(await w.svc.explainFinding(at));
    assert.equal(cause.kind, 'found');
    assert.equal(cause.summary, 'English changed from 14 days to 30 days in version 2. The German page was not updated.');
    assert.equal(cause.version, 2);
    assert.equal(cause.editorId, 'acc-editor');
    assert.equal(cause.editedPage?.id, w.en);
    assert.deepEqual([cause.before, cause.after], ['14 days', '30 days']);
  });

  it('says the edit added the value when there is no earlier value, and never claims the pages agreed', async () => {
    const w = world();
    const en = w.site.seed('Policy', page('# Appeals\nWrite to appeals@example.com.'));
    const de = w.site.seed('Richtlinie', page('# Einsprüche\nSchreiben Sie an appeals@example.com.'));
    w.site.edit(en, page('# Appeals\nYou have 30 days to appeal.\nWrite to appeals@example.com.'));
    ok(await w.svc.linkPages({ source: en, sourceLang: 'en', target: de, targetLang: 'de' }));
    const view = ok(await w.svc.checkPair({ sourceId: en, targetId: de }));
    const f = view.findings.find((x) => x.verdict === 'MISSING');
    assert.ok(f);
    const cause = ok(
      await w.svc.explainFinding({ sourceId: en, targetId: de, key: f.key, sourceVersion: view.source.version, targetVersion: view.target.version }),
    );
    assert.equal(cause.kind, 'found');
    assert.equal(cause.before, undefined);
    assert.match(cause.summary, /added 30 days/);
    assert.ok(!/agree|same|matched/i.test(cause.summary), cause.summary);
  });

  it('reports "always" when the pages disagreed from the start', async () => {
    const w = world();
    const en = w.site.seed('Policy', page(EN_NEW));
    const de = w.site.seed('Richtlinie', page(DE));
    ok(await w.svc.linkPages({ source: en, sourceLang: 'en', target: de, targetLang: 'de' }));
    const { finding } = await firstProblem({ ...w, en, de });
    const view = ok(await w.svc.checkPair({ sourceId: en, targetId: de }));
    const cause = ok(
      await w.svc.explainFinding({ sourceId: en, targetId: de, key: finding.key, sourceVersion: view.source.version, targetVersion: view.target.version }),
    );
    assert.equal(cause.kind, 'always');
  });

  it('stops reading history when the time budget is used up', async () => {
    const w = world();
    // Many English edits, each body fetch costs 5 s of the fake clock.
    for (let i = 0; i < 8; i++) w.site.edit(w.en, page(EN_NEW.replace('appeal a', `appeal a${' '.repeat(i + 1)}`)));
    await link(w);
    const { at } = await firstProblem(w);
    w.site.oldVersionFetches = 0;
    w.site.fetchCost = 5000;
    const cause = ok(await w.svc.explainFinding(at));
    assert.equal(cause.kind, 'unknown');
    assert.match(cause.summary, /too long/);
    assert.ok(w.site.oldVersionFetches <= 5, `fetches: ${w.site.oldVersionFetches}`);
  });
});

describe('overview', () => {
  it('lists the worst set first and tells whether a sample exists', async () => {
    const w = world();
    const goodEn = w.site.seed('Good en', page(EN_NEW));
    const goodFr = w.site.seed('Good fr', page(FR));
    ok(await w.svc.linkPages({ source: goodEn, sourceLang: 'en', target: goodFr, targetLang: 'fr' }));
    await link(w);
    const overview = ok(await w.svc.getOverview());
    assert.equal(overview.hasSample, false);
    assert.equal(overview.sets.length, 2);
    assert.equal(overview.sets[0]?.pairs[0]?.targetId, w.de);
  });

  it('lists spaces by name', async () => {
    const w = world();
    assert.deepEqual(ok(await w.svc.listSpaces()).map((s) => s.name), ['Alpha', 'Zed']);
  });
});


describe('explainFinding for findings without a cause', () => {
  it('answers with kind unknown, not an error, and reads no history', async () => {
    const w = world();
    w.site.edit(w.de, page('# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.\nSchreiben Sie an appeals@example.com.'));
    await link(w);
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const f = view.findings[0];
    assert.ok(f);
    // A CANNOT TELL finding from the sample (working days against calendar days).
    const sample = ok(await w.svc.createSample({ spaceId: '10' }));
    const es = sample.pairs.find((p) => p.target.access === 'ok' && p.target.page.lang === 'es');
    const src = sample.source.access === 'ok' ? sample.source.page.id : '';
    const v = ok(await w.svc.checkPair({ sourceId: src, targetId: es!.targetId! }));
    const ct = v.findings.find((x) => x.verdict === 'CANNOT TELL');
    assert.ok(ct);
    w.site.oldVersionFetches = 0;
    const cause = ok(await w.svc.explainFinding({ sourceId: src, targetId: es!.targetId!, key: ct.key, sourceVersion: v.source.version, targetVersion: v.target.version }));
    assert.equal(cause.kind, 'unknown');
    assert.match(cause.summary, /needs a person to decide/);
    assert.equal(w.site.oldVersionFetches, 0);
  });
});

describe('review fixes', () => {
  it('a failing fix log or result store after the write still reports the fix', async () => {
    for (const failing of ['fix:', 'result:']) {
      const w = world();
      await link(w);
      const { at } = await firstProblem(w);
      const svc = createService({ ...w.ports, store: hookedStore(w.store, { failSet: (k) => k.startsWith(failing) }) });
      const result = ok(await svc.applyFix({ ...at, newText: '30 Tage' }));
      assert.equal(result.confirmed, true, failing);
      assert.equal(result.newVersion, 2);
      assert.equal(result.pair.target.version, 2);
      assert.equal(result.pair.counts.differs, 0, 'a fresh check, not a stored one');
      assert.match(JSON.stringify(w.site.current(w.de).adf), /30 Tage/);
    }
  });

  it('keeps a result under the stored value limit when a page has a huge number of unread nodes', async () => {
    const w = world();
    const macros = Array.from({ length: 60_000 }, () => ({ type: 'extension', attrs: { extensionType: 'x', extensionKey: 'y' } }));
    const big = page(EN_NEW);
    (big.content as unknown[]).push(...macros);
    w.site.edit(w.en, big);
    const set = await link(w);
    assert.ok(set.pairs[0]?.counts, 'the first check was stored');
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    assert.ok(view.notChecked.source.length > 0 && view.notChecked.source.length <= 2000);
    assert.ok(view.notChecked.source.every((t) => t === 'extension'));
    assert.ok(w.store.largest < 240 * 1024, `${w.store.largest} bytes`);
    const stored = (await w.store.get<StoredResult>(keys.result(w.en, w.de))) as StoredResult;
    assert.deepEqual(stored.notChecked.source, [{ type: 'extension', count: 60_000 }]);
  });

  it('adding to an existing set shows the readable members as readable', async () => {
    const w = world();
    await link(w);
    await link(w, w.en, w.fr, 'fr');
    const set = await link(w, w.en, w.site.seed('Es', page(DE)), 'es');
    assert.equal(set.pairs.length, 3);
    assert.ok(set.pairs.every((p) => p.target.access === 'ok'), 'no readable member is shown as hidden');
    w.site.hidden.add(w.fr);
    const es2 = w.site.seed('Es2', page(DE));
    failed(await w.svc.linkPages({ source: w.en, sourceLang: 'en', target: es2, targetLang: 'fr' }), 'BAD_INPUT');
  });

  it('unlink racing a link: no set without its claim is left behind', async () => {
    const w = world();
    await link(w);
    let armed = true;
    // Between the link reading the set and writing it, an unlink of the only translation deletes set and claims.
    const store = hookedStore(w.store, {
      beforeSet: async (key) => {
        if (armed && key === keys.set(w.en)) {
          armed = false;
          await w.store.transact({ delete: [keys.set(w.en), keys.page(w.en), keys.page(w.de), keys.result(w.en, w.de)] });
        }
      },
    });
    const svc = createService({ ...w.ports, store });
    failed(await svc.linkPages({ source: w.en, sourceLang: 'en', target: w.fr, targetLang: 'fr' }), 'TEMPORARY');
    assert.deepEqual(w.store.keys(), [], 'neither set nor claims remain');
  });
});
