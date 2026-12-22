import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NOTE, checkTranslation, explainMismatch, listMismatches, orNeedsAccess } from '../../src/app/agent';
import { createService } from '../../src/app/service';
import type { Service } from '../../src/app/service';
import { rig, page } from './fakes';
import type { Rig } from './fakes';

const EN_OLD = '# Appeals\nYou have 14 days to appeal a decision.\nWrite to appeals@example.com.';
const EN_NEW = EN_OLD.replace('14', '30');
const DE = '# Einsprüche\nSie haben 14 Tage Zeit, um Einspruch einzulegen.\nSchreiben Sie an appeals@example.com.';

interface World extends Rig {
  svc: Service;
  en: string;
  de: string;
}

async function world(): Promise<World> {
  const r = rig();
  const en = r.site.seed('Appeals policy', page(EN_OLD));
  const de = r.site.seed('Einspruchsrichtlinie', page(DE));
  r.site.edit(en, page(EN_NEW));
  const svc = createService(r.ports);
  const linked = await svc.linkPages({ source: en, sourceLang: 'en', target: de, targetLang: 'de' });
  assert.equal(linked.ok, true);
  return { ...r, svc, en, de };
}

describe('actions', () => {
  it('check-translation: counts, verdict wording, titles, links and the note', async () => {
    const w = await world();
    const out = (await checkTranslation(w.svc, { pageId: w.en })) as Record<string, any>;
    assert.equal(out.note, NOTE);
    assert.equal(out.pairs[0].status, 'DIFFERENCES FOUND');
    assert.equal(out.pairs[0].counts.differs, 1);
    assert.equal(out.pairs[0].translation.title, 'Einspruchsrichtlinie');
    assert.match(out.pairs[0].translation.url, /^https:\/\/site\.example\//);
    assert.equal(out.pairs[0].translation.language, 'German');
  });

  it('defaults to the page that is open', async () => {
    const w = await world();
    const out = (await checkTranslation(w.svc, { context: { confluence: { contentId: w.de } } })) as Record<string, any>;
    assert.equal(out.page.id, w.de);
    assert.equal(out.pairs.length, 1);
    const none = (await checkTranslation(w.svc, {})) as Record<string, any>;
    assert.match(none.error, /No page given/);
    assert.equal(none.note, NOTE);
  });

  it('never calls a page correct, even when nothing differs', async () => {
    const w = await world();
    w.site.edit(w.de, page(DE.replace('14', '30')));
    const out = JSON.stringify(await checkTranslation(w.svc, { pageId: w.en }));
    assert.match(out, /NO DIFFERENCES FOUND/);
    assert.ok(!/correct|right|fine|accurate/i.test(out.replace(NOTE, '')), out);
  });

  it('list-mismatches: exact quotes, numbers, verdicts, no write advice other than the app', async () => {
    const w = await world();
    const out = (await listMismatches(w.svc, { pageId: w.en })) as Record<string, any>;
    assert.equal(out.total, 1);
    const m = out.mismatches[0];
    assert.deepEqual([m.number, m.verdict, m.type, m.sourceQuote, m.translationQuote], [1, 'DIFFERS', 'duration', '30 days', '14 Tage']);
    assert.match(m.sourceContext, /30 days/);
    assert.equal(m.fixAvailableInApp, true);
    assert.match(out.howToFix, /Unison app/);
    assert.equal(out.note, NOTE);
  });

  it('explain-mismatch: the cause in one sentence', async () => {
    const w = await world();
    const out = (await explainMismatch(w.svc, { pageId: w.en, number: 1, quote: '14 Tage' })) as Record<string, any>;
    assert.equal(out.cause.summary, 'English changed from 14 days to 30 days in version 2. The German page was not updated.');
    assert.equal(out.cause.version, 2);
    assert.equal(out.note, NOTE);
  });

  it('explain-mismatch: bad number, unknown number, changed pages', async () => {
    const w = await world();
    assert.match(((await explainMismatch(w.svc, { pageId: w.en })) as any).error, /number/);
    assert.match(((await explainMismatch(w.svc, { pageId: w.en, number: 'x' })) as any).error, /number/);
    assert.match(((await explainMismatch(w.svc, { pageId: w.en, number: 7 })) as any).error, /no mismatch/);
    assert.match(((await explainMismatch(w.svc, { pageId: w.en, number: 1, quote: 'other' })) as any).error, /changed/);
  });

  it('tells the person when a page is not linked, without inventing anything', async () => {
    const w = await world();
    const stray = w.site.seed('Stray', page(EN_OLD));
    const out = (await listMismatches(w.svc, { pageId: stray })) as Record<string, any>;
    assert.equal(out.linked, false);
    assert.match(out.message, /not linked/);
    assert.equal(out.mismatches, undefined);
  });

  it('returns nothing from a page the person cannot open', async () => {
    const w = await world();
    w.site.hidden.add(w.de);
    for (const run of [checkTranslation, listMismatches]) {
      const out = JSON.stringify(await run(w.svc, { pageId: w.en }));
      assert.ok(!/Einsprüche|Einspruchsrichtlinie|14 Tage/.test(out), out);
      assert.match(out, /pairsYouCannotOpen/);
    }
    const explain = JSON.stringify(await explainMismatch(w.svc, { pageId: w.en, number: 1 }));
    assert.ok(!/Einsprüche|14 Tage/.test(explain), explain);
    w.site.hidden.clear();
    w.site.hidden.add(w.en);
    for (const run of [checkTranslation, listMismatches]) {
      const out = JSON.stringify(await run(w.svc, { pageId: w.en }));
      assert.ok(!/Appeals|30 days/.test(out), out);
    }
  });

  it('tells the person to open Unison once when asUser fails, and never uses the app identity', async () => {
    const w = await world();
    w.site.userNeedsConsent = true;
    const appCalls = w.site.calls.app;
    for (const run of [checkTranslation, listMismatches, explainMismatch]) {
      await assert.rejects(run(w.svc, { pageId: w.en, number: 1 }), (e: Error) => e.name === 'NEEDS_AUTHENTICATION_ERR');
      const out = (await orNeedsAccess(() => run(w.svc, { pageId: w.en, number: 1 }))) as Record<string, any>;
      assert.match(out.error, /Open Unison in Confluence once/);
    }
    assert.equal(w.site.calls.app, appCalls);
  });

  it('only reads', async () => {
    const w = await world();
    const writes = w.site.writes;
    await checkTranslation(w.svc, { pageId: w.en });
    await listMismatches(w.svc, { pageId: w.en });
    await explainMismatch(w.svc, { pageId: w.en, number: 1 });
    assert.equal(w.site.writes, writes);
  });

  it('check-translation sends node type and count pairs, not one string per node', async () => {
    const w = await world();
    const macros = Array.from({ length: 5_000 }, () => ({ type: 'extension', attrs: { extensionType: 'x', extensionKey: 'y' } }));
    const big = page(EN_NEW);
    (big.content as unknown[]).push(...macros);
    w.site.edit(w.en, big);
    const out = (await checkTranslation(w.svc, { pageId: w.en })) as Record<string, any>;
    assert.deepEqual(out.pairs[0].notChecked, { source: [{ type: 'extension', count: 5_000 }], target: [] });
    assert.ok(JSON.stringify(out).length < 2000, 'the response stays small');
  });

  it('keeps the answer compact', async () => {
    const w = await world();
    const out = JSON.stringify(await listMismatches(w.svc, { pageId: w.en }));
    assert.ok(out.length < 2000, `${out.length} characters`);
  });
});
