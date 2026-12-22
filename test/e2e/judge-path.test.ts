/**
 * The path a judge follows (app/JUDGES.md), driven through the service and the Rovo actions on the
 * in-memory fakes. Steps that need a live Forge site are listed in docs/LIVE-CHECKS.md.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NOTE } from '../../src/app/agent';
import type { Result } from '../../src/app/contract';
import { createService } from '../../src/app/service';
import { SAMPLE_SUFFIX } from '../../src/app/sample';
import { rig } from '../app/fakes';

function ok<T>(result: Result<T>): T {
  assert.equal(result.ok, true, result.ok ? '' : `${result.code}: ${result.message}`);
  return (result as { ok: true; data: T }).data;
}
function failedCode<T>(result: Result<T>): string {
  assert.equal(result.ok, false, 'expected a failure');
  return (result as { ok: false; code: string }).code;
}

async function sampleWorld() {
  const r = rig();
  const svc = createService(r.ports);
  const set = ok(await svc.createSample({ spaceId: '10' }));
  const byLang = new Map<string, string>();
  for (const p of set.pairs) if (p.target.access === 'ok') byLang.set(p.target.page.lang, p.target.page.id);
  assert.equal(set.source.access, 'ok');
  const en = set.source.access === 'ok' ? set.source.page.id : '';
  return { ...r, svc, set, en, de: byLang.get('de') as string, fr: byLang.get('fr') as string, es: byLang.get('es') as string };
}

describe('judge path on the sample handbook', () => {
  it('lists spaces, creates the sample and shows it in the overview', async () => {
    const w = await sampleWorld();
    const spaces = ok(await w.svc.listSpaces());
    assert.ok(spaces.length > 0);
    assert.equal(w.set.sample, true);
    assert.equal(w.set.pairs.length, 3);
    for (const p of w.site.pages.values()) assert.ok(p.title.endsWith(SAMPLE_SUFFIX), p.title);

    const overview = ok(await w.svc.getOverview());
    assert.equal(overview.hasSample, true);
    assert.equal(overview.sets.length, 1);
    assert.equal(overview.sets[0]?.sample, true);
    assert.equal(overview.sets[0]?.pairs.length, 3);
  });

  it('the page view of the German page is linked; an unrelated page is not', async () => {
    const w = await sampleWorld();
    const view = ok(await w.svc.getPageView({ pageId: w.de }));
    assert.equal(view.state, 'linked');
    const lone = w.site.seed('Lone page', { type: 'doc', version: 1, content: [] });
    assert.equal(ok(await w.svc.getPageView({ pageId: lone })).state, 'unlinked');
  });

  it('opens each pair and finds only the planted differences', async () => {
    const w = await sampleWorld();
    const de = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const differs = de.findings.filter((f) => f.verdict === 'DIFFERS');
    assert.equal(differs.length, 1);
    assert.equal(differs[0]?.source?.quote, '30 days');
    assert.equal(differs[0]?.target?.quote, '14 Tage');
    assert.equal(differs[0]?.fixable, true);
    assert.equal(de.counts.missing, 0);

    const fr = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.fr }));
    assert.equal(fr.counts.differs, 1);
    assert.equal(fr.counts.missing, 1);
    const hotel = fr.findings.find((f) => f.verdict === 'DIFFERS');
    assert.match(hotel?.target?.quote ?? '', /210/);
    const carry = fr.findings.find((f) => f.verdict === 'MISSING');
    assert.match(carry?.source?.quote ?? '', /5 days/);

    const es = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.es }));
    assert.equal(es.counts.cannotTell, 1);
    assert.equal(es.counts.differs, 0);
    const unsure = es.findings.find((f) => f.verdict === 'CANNOT TELL');
    assert.ok(unsure?.reason, 'says why a person must decide');
  });

  it('finds the cause, previews, applies with the right version, reads back and re-checks', async () => {
    const w = await sampleWorld();
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const finding = view.findings.find((f) => f.verdict === 'DIFFERS');
    assert.ok(finding);
    const at = { sourceId: w.en, targetId: w.de, key: finding.key, sourceVersion: view.source.version, targetVersion: view.target.version };

    const cause = ok(await w.svc.explainFinding(at));
    assert.equal(cause.kind, 'found');
    assert.equal(cause.editedPage?.id, w.en);
    assert.equal(cause.version, 2);
    assert.ok(cause.editorId);
    assert.match(cause.before ?? '', /14/);
    assert.match(cause.after ?? '', /30/);

    const preview = ok(await w.svc.previewFix(at));
    assert.equal(preview.oldText, '14 Tage');
    assert.equal(preview.newText, '30 Tage');
    // A preview writes nothing.
    assert.equal(w.site.current(w.de).number, 1);

    const writesBefore = w.site.writes;
    const result = ok(await w.svc.applyFix({ ...at, newText: preview.newText }));
    assert.equal(result.confirmed, true);
    assert.equal(result.newVersion, 2);
    assert.equal(w.site.writes, writesBefore + 1);
    assert.equal(result.pair.counts.differs, 0);
    assert.ok(!result.pair.findings.some((f) => f.verdict === 'DIFFERS'));

    const again = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    assert.equal(again.counts.differs, 0);
    assert.ok(again.counts.agrees >= view.counts.agrees + 1);
    const appeal = again.findings.find((f) => /Tage|days/.test(f.target?.quote ?? ''));
    assert.ok(!appeal || appeal.verdict === 'AGREES');
    // The old finding key is gone: the pair is now at new versions.
    assert.ok(!again.findings.some((f) => f.key === finding.key && f.verdict === 'DIFFERS'));
  });

  it('refuses to apply a stale version and writes nothing', async () => {
    const w = await sampleWorld();
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const finding = view.findings.find((f) => f.verdict === 'DIFFERS');
    assert.ok(finding);
    const at = { sourceId: w.en, targetId: w.de, key: finding.key, sourceVersion: view.source.version, targetVersion: view.target.version };
    const preview = ok(await w.svc.previewFix(at));
    // Somebody else edits the German page after the preview.
    w.site.edit(w.de, w.site.current(w.de).adf);
    const writes = w.site.writes;
    assert.equal(failedCode(await w.svc.applyFix({ ...at, newText: preview.newText })), 'PAGE_CHANGED');
    assert.equal(w.site.writes, writes);
    assert.equal(failedCode(await w.svc.previewFix(at)), 'PAGE_CHANGED');
  });

  it('refuses text that the server did not compute', async () => {
    const w = await sampleWorld();
    const view = ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de }));
    const finding = view.findings.find((f) => f.verdict === 'DIFFERS');
    assert.ok(finding);
    const at = { sourceId: w.en, targetId: w.de, key: finding.key, sourceVersion: view.source.version, targetVersion: view.target.version };
    const writes = w.site.writes;
    assert.equal(failedCode(await w.svc.applyFix({ ...at, newText: '999 Tage' })), 'FIX_NOT_SAFE');
    assert.equal(w.site.writes, writes);
  });

  it('a user who cannot read one page sees nothing from it', async () => {
    const w = await sampleWorld();
    w.site.hidden.add(w.fr);
    const overview = ok(await w.svc.getOverview());
    const text = JSON.stringify(overview);
    const frPair = overview.sets[0]?.pairs.find((p) => p.target.access === 'hidden' && p.target.lang === 'fr');
    assert.ok(frPair, 'the French row is still listed, as hidden');
    assert.equal(frPair?.target.access, 'hidden');
    assert.equal(frPair?.counts, undefined);
    assert.equal(frPair?.targetId, undefined, 'a hidden page ID is not sent');
    assert.ok(!text.includes(`"${w.fr}"`), 'hidden page ID appears nowhere in the response');
    assert.ok(!text.includes('Guide du collaborateur'), 'hidden title not sent');
    assert.ok(!text.includes('210'));
    assert.equal(failedCode(await w.svc.checkPair({ sourceId: w.en, targetId: w.fr })), 'NOT_FOUND');
    // The other pairs still work.
    assert.equal(ok(await w.svc.checkPair({ sourceId: w.en, targetId: w.de })).counts.differs, 1);
  });

  it('removes the sample, pages and records', async () => {
    const w = await sampleWorld();
    const removed = ok(await w.svc.removeSample());
    assert.equal(removed.removed, 5);
    assert.equal(removed.left, undefined);
    assert.equal(w.site.pages.size, 0);
    const overview = ok(await w.svc.getOverview());
    assert.equal(overview.hasSample, false);
    assert.equal(overview.sets.length, 0);
  });
});

describe('Rovo actions on the sample', () => {
  // src/actions.ts only wraps these functions with Forge ports (it imports @forge/api, which needs a live runtime), so they are driven on the fake service.
  async function agent() {
    const w = await sampleWorld();
    const a = await import('../../src/app/agent');
    return { w, a };
  }

  it('check-translation reports the pairs with the five-verdict counts and the note', async () => {
    const { w, a } = await agent();
    const out = (await a.checkTranslation(w.svc, { pageId: w.en })) as Record<string, any>;
    assert.equal(out.note, NOTE);
    assert.equal(out.pairs.length, 3);
    const de = out.pairs.find((p: any) => p.translation.language === 'German');
    assert.equal(de.status, 'DIFFERENCES FOUND');
    assert.equal(de.counts.differs, 1);
    const es = out.pairs.find((p: any) => p.translation.language === 'Spanish');
    assert.equal(es.status, 'NEEDS A PERSON TO DECIDE');
  });

  it('list-mismatches quotes both pages, and explain-mismatch gives the cause', async () => {
    const { w, a } = await agent();
    const out = (await a.listMismatches(w.svc, { pageId: w.en })) as Record<string, any>;
    assert.equal(out.note, NOTE);
    assert.ok(out.total >= 3);
    const days = out.mismatches.find((m: any) => m.sourceQuote === '30 days' && m.translationQuote === '14 Tage');
    assert.ok(days, JSON.stringify(out.mismatches));
    assert.equal(days.verdict, 'DIFFERS');
    assert.match(out.howToFix, /Agents do not change pages/);

    const why = (await a.explainMismatch(w.svc, { pageId: w.en, number: days.number, quote: '30 days' })) as Record<string, any>;
    assert.equal(why.cause.kind, 'found');
    assert.equal(why.cause.version, 2);
    assert.match(why.cause.before, /14/);
    assert.match(why.cause.after, /30/);
  });

  it('actions never write a page', async () => {
    const { w, a } = await agent();
    const writes = w.site.writes;
    await a.checkTranslation(w.svc, { pageId: w.de });
    await a.listMismatches(w.svc, { pageId: w.de });
    await a.explainMismatch(w.svc, { pageId: w.de, number: 1 });
    assert.equal(w.site.writes, writes);
  });
});
