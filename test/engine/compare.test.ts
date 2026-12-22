import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, countVerdicts, differOnlyByLanguage } from '../../src/engine/compare';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, AlignedPair, Fact, Finding } from '../../src/engine/types';
import { doc, miniFacts, mkFact, p, row, table } from './helpers';

interface Spec {
  text: string;
  facts: Fact[];
}

/** Build both pages from block specs and pair them by the given list of [source, target] indexes. */
function setup(src: Spec[], tgt: Spec[], links: [number | undefined, number | undefined, number?][]) {
  const mk = (specs: Spec[]) => doc(...specs.map((x) => p(x.text)));
  const s = flatten(mk(src) as AdfNode);
  const t = flatten(mk(tgt) as AdfNode);
  const pairs: AlignedPair[] = links.map(([a, b, score]) => {
    const sc = score ?? (a !== undefined && b !== undefined ? 0.9 : 0);
    const pr: AlignedPair = { score: sc, weak: a !== undefined && b !== undefined && sc < 0.55 };
    if (a !== undefined) pr.source = a;
    if (b !== undefined) pr.target = b;
    return pr;
  });
  return { s, t, pairs, sf: src.map((x) => x.facts), tf: tgt.map((x) => x.facts) };
}

function run(src: Spec[], tgt: Spec[], links: [number | undefined, number | undefined, number?][]): Finding[] {
  const { s, t, pairs, sf, tf } = setup(src, tgt, links);
  return compare(pairs, s, t, sf, tf);
}

const dur = (text: string, quote: string, n: string, unit = 'day', extra: Partial<Fact> = {}): Fact =>
  mkFact(text, quote, 'duration', n, unit, extra);
const spec = (text: string, ...facts: Fact[]): Spec => ({ text, facts });

test('equal facts agree, a differing one differs', () => {
  const a = 'Pay in 30 days or 5 EUR';
  const b = 'Zahlen in 14 Tage oder 5 EUR';
  const f = run(
    [spec(a, dur(a, '30 days', '30'), mkFact(a, '5 EUR', 'money', '5', 'EUR'))],
    [spec(b, dur(b, '14 Tage', '14'), mkFact(b, '5 EUR', 'money', '5', 'EUR'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict).sort(), ['AGREES', 'DIFFERS']);
  const d = f.find((x) => x.verdict === 'DIFFERS')!;
  assert.equal(d.source!.fact.value, '30');
  assert.equal(d.target!.fact.value, '14');
  assert.equal(d.type, 'duration');
});

test('missing and extra facts inside a pair', () => {
  const a = 'Fee 5 EUR, code HR-1';
  const b = 'Gebuehr 5 EUR, Frist 3 Tage';
  const f = run(
    [spec(a, mkFact(a, '5 EUR', 'money', '5', 'EUR'), mkFact(a, 'HR-1', 'code', 'HR-1'))],
    [spec(b, mkFact(b, '5 EUR', 'money', '5', 'EUR'), dur(b, '3 Tage', '3'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict).sort(), ['AGREES', 'EXTRA', 'MISSING']);
});

test('a fact twice on one side and once on the other is a normal MISSING', () => {
  const a = '30 days then again 30 days';
  const b = '30 Tage';
  const f = run(
    [spec(a, dur(a, '30 days', '30'), { ...dur(a, '30 days', '30'), start: 19, end: 26 })],
    [spec(b, dur(b, '30 Tage', '30'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict).sort(), ['AGREES', 'MISSING']);
});

test('weak pair gives CANNOT TELL for everything, with a reason', () => {
  const a = 'Pay in 30 days';
  const b = 'Zahlen in 30 Tage';
  const f = run([spec(a, dur(a, '30 days', '30'))], [spec(b, dur(b, '30 Tage', '30'))], [[0, 0, 0.3]]);
  assert.equal(f.length, 1);
  assert.equal(f[0]!.verdict, 'CANNOT TELL');
  assert.ok(f[0]!.reason!.length > 0);
});

test('ambiguous fact is CANNOT TELL even when a candidate equals the other side', () => {
  const a = 'Due 03/04/2026';
  const b = 'Faellig 2026-04-03';
  const amb = mkFact(a, '03/04/2026', 'date', '2026-04-03', undefined, {
    ambiguous: { reason: 'day and month order', candidates: ['2026-04-03', '2026-03-04'] },
  });
  const f = run([spec(a, amb)], [spec(b, mkFact(b, '2026-04-03', 'date', '2026-04-03'))], [[0, 0]]);
  assert.equal(f.length, 1);
  assert.equal(f[0]!.verdict, 'CANNOT TELL');
  assert.ok(f[0]!.source && f[0]!.target);
  assert.match(f[0]!.reason!, /day and month order/);
});

test('ambiguous fact on the translation side is CANNOT TELL too', () => {
  const a = 'Due 2026-04-03';
  const b = 'Faellig 03.04.2026';
  const amb = mkFact(b, '03.04.2026', 'date', '2026-04-03', undefined, {
    ambiguous: { reason: 'day and month order', candidates: ['2026-04-03', '2026-03-04'] },
  });
  const f = run([spec(a, mkFact(a, '2026-04-03', 'date', '2026-04-03'))], [spec(b, amb)], [[0, 0]]);
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
});

test('ambiguous fact with no counterpart is CANNOT TELL, not MISSING', () => {
  const a = 'Due 03/04/2026';
  const amb = mkFact(a, '03/04/2026', 'date', '2026-04-03', undefined, {
    ambiguous: { reason: 'order', candidates: ['2026-04-03', '2026-03-04'] },
  });
  const f = run([spec(a, amb)], [spec('Nichts')], [[0, 0]]);
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  const g = run([spec(a, amb)], [], [[0, undefined]]);
  assert.deepEqual(g.map((x) => x.verdict), ['CANNOT TELL']);
});

test('different units for one type are CANNOT TELL: month against days, business days; a dollar against a euro DIFFERS', () => {
  const a = 'Within 1 month';
  const b = 'Innerhalb 30 Tage';
  let f = run(
    [spec(a, mkFact(a, '1 month', 'duration', '1', 'month'))],
    [spec(b, dur(b, '30 Tage', '30'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  const c = 'Within 5 business days';
  f = run(
    [spec(c, mkFact(c, '5 business days', 'duration', '5', 'business day'))],
    [spec('Innerhalb 5 Tage', dur('Innerhalb 5 Tage', '5 Tage', '5'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  const m = 'Costs $5';
  const n = 'Kostet 5 EUR';
  f = run(
    [spec(m, mkFact(m, '$5', 'money', '5', '$'))],
    [spec(n, mkFact(n, '5 EUR', 'money', '5', 'EUR'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['DIFFERS']);
  // $ names several currencies: against US dollars it is the same amount only when the page itself writes USD.
  const u = 'Kostet 5 USD';
  f = run(
    [spec(m, mkFact(m, '$5', 'money', '5', '$'))],
    [spec(u, mkFact(u, '5 USD', 'money', '5', 'USD'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
});

test('urls that differ only in the language are CANNOT TELL, other urls DIFFER', () => {
  const a = 'See https://x.com/en/guide';
  const b = 'Siehe https://x.com/de/guide';
  let f = run(
    [spec(a, mkFact(a, 'https://x.com/en/guide', 'url', 'https://x.com/en/guide'))],
    [spec(b, mkFact(b, 'https://x.com/de/guide', 'url', 'https://x.com/de/guide'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  const c = 'See https://x.com/page?lang=en';
  const d = 'Siehe https://x.com/page?lang=de';
  f = run(
    [spec(c, mkFact(c, 'https://x.com/page?lang=en', 'url', 'https://x.com/page?lang=en'))],
    [spec(d, mkFact(d, 'https://x.com/page?lang=de', 'url', 'https://x.com/page?lang=de'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  // Different language segments may be intended (the slug is translated too), so it is CANNOT TELL.
  const e = 'Siehe https://x.com/de/other';
  f = run(
    [spec(a, mkFact(a, 'https://x.com/en/guide', 'url', 'https://x.com/en/guide'))],
    [spec(e, mkFact(e, 'https://x.com/de/other', 'url', 'https://x.com/de/other'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  const g = 'See https://x.com/de/guide';
  f = run(
    [spec(g, mkFact(g, 'https://x.com/de/guide', 'url', 'https://x.com/de/guide'))],
    [spec(e, mkFact(e, 'https://x.com/de/other', 'url', 'https://x.com/de/other'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['DIFFERS']);
  assert.equal(differOnlyByLanguage('https://de.x.com/a', 'https://en.x.com/a'), true);
  assert.equal(differOnlyByLanguage('https://x.com/a', 'https://x.com/a'), false);
});

test('dates with different precision are CANNOT TELL', () => {
  const a = 'On 2026-04-03';
  const b = 'Am 03.04.';
  const f = run(
    [spec(a, mkFact(a, '2026-04-03', 'date', '2026-04-03'))],
    [spec(b, mkFact(b, '03.04.', 'date', '--04-03'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
});

test('a plain number against a typed value with the same amount is CANNOT TELL', () => {
  const a = 'Wait 30';
  const b = 'Warte 30 Tage';
  const f = run(
    [spec(a, mkFact(a, '30', 'number', '30'))],
    [spec(b, dur(b, '30 Tage', '30'))],
    [[0, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['CANNOT TELL']);
  assert.ok(f[0]!.source && f[0]!.target);
});

test('unpaired blocks with facts give MISSING and EXTRA', () => {
  const a = 'Fee 5 EUR';
  const b = 'Gebuehr 7 EUR';
  const f = run(
    [spec(a, mkFact(a, '5 EUR', 'money', '5', 'EUR'))],
    [spec(b, mkFact(b, '7 EUR', 'money', '7', 'EUR'))],
    [[0, undefined], [undefined, 0]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['MISSING', 'EXTRA']);
});

test('the same fact missing in one place and extra in another is one CANNOT TELL, not two errors', () => {
  const a = 'Fee 5 EUR';
  const b = 'Gebuehr 5 EUR';
  const f = run(
    [spec(a, mkFact(a, '5 EUR', 'money', '5', 'EUR')), spec('Other 1 day', dur('Other 1 day', '1 day', '1'))],
    [spec('Anderes 1 Tag', dur('Anderes 1 Tag', '1 Tag', '1')), spec(b, mkFact(b, '5 EUR', 'money', '5', 'EUR'))],
    [[0, undefined], [1, 0], [undefined, 1]],
  );
  const ct = f.filter((x) => x.verdict === 'CANNOT TELL');
  assert.equal(ct.length, 1);
  assert.match(ct[0]!.reason!, /different place/);
  assert.equal(ct[0]!.source!.blockIndex, 0);
  assert.equal(ct[0]!.target!.blockIndex, 1);
  assert.equal(f.filter((x) => x.verdict === 'MISSING' || x.verdict === 'EXTRA').length, 0);
});

test('a fact missing in a pair and extra in another pair is also a move', () => {
  const a1 = 'Fee 5 EUR and 2 days';
  const a2 = 'Plain';
  const b1 = 'Gebuehr und 2 Tage';
  const b2 = 'Einfach 5 EUR';
  const f = run(
    [
      spec(a1, mkFact(a1, '5 EUR', 'money', '5', 'EUR'), dur(a1, '2 days', '2')),
      spec(a2),
    ],
    [spec(b1, dur(b1, '2 Tage', '2')), spec(b2, mkFact(b2, '5 EUR', 'money', '5', 'EUR'))],
    [[0, 0], [1, 1]],
  );
  assert.deepEqual(countVerdicts(f), { AGREES: 1, DIFFERS: 0, MISSING: 0, EXTRA: 0, 'CANNOT TELL': 1 });
});

test('unequal counts of one type that cannot be paired clearly are CANNOT TELL', () => {
  const a = 'Within 10 days';
  const b = 'Innerhalb 20 Tage oder 30 Tage';
  const f = run(
    [spec(a, dur(a, '10 days', '10'))],
    [spec(b, dur(b, '20 Tage', '20'), dur(b, '30 Tage', '30'))],
    [[0, 0]],
  );
  assert.ok(f.length >= 1);
  assert.ok(f.every((x) => x.verdict === 'CANNOT TELL' && x.reason));
});

test('findings are ordered by source position, then target', () => {
  const a0 = 'A 1 day';
  const a1 = 'B 2 days B 9 EUR';
  const b0 = 'A 1 Tag';
  const b1 = 'B 3 Tage B 9 EUR';
  const f = run(
    [spec(a0, dur(a0, '1 day', '1')), spec(a1, dur(a1, '2 days', '2'), mkFact(a1, '9 EUR', 'money', '9', 'EUR'))],
    [spec(b0, dur(b0, '1 Tag', '1')), spec(b1, dur(b1, '3 Tage', '3'), mkFact(b1, '9 EUR', 'money', '9', 'EUR'))],
    [[0, 0], [1, 1]],
  );
  assert.deepEqual(
    f.map((x) => [x.source!.blockIndex, x.source!.fact.start, x.verdict]),
    [[0, 2, 'AGREES'], [1, 2, 'DIFFERS'], [1, 11, 'AGREES']],
  );
});

test('target-only findings sit after the source block they follow', () => {
  const a = 'One 1 day';
  const b = 'Eins 1 Tag';
  const c = 'Extra 8 EUR';
  const d = 'Two 2 days';
  const e = 'Zwei 2 Tage';
  const f = run(
    [spec(a, dur(a, '1 day', '1')), spec(d, dur(d, '2 days', '2'))],
    [spec(b, dur(b, '1 Tag', '1')), spec(c, mkFact(c, '8 EUR', 'money', '8', 'EUR')), spec(e, dur(e, '2 Tage', '2'))],
    [[0, 0], [undefined, 1], [1, 2]],
  );
  assert.deepEqual(f.map((x) => x.verdict), ['AGREES', 'EXTRA', 'AGREES']);
});

test('countVerdicts counts every verdict', () => {
  const mk = (v: Finding['verdict']): Finding => ({ verdict: v, type: 'number' });
  const c = countVerdicts([mk('AGREES'), mk('AGREES'), mk('DIFFERS'), mk('EXTRA'), mk('CANNOT TELL')]);
  assert.deepEqual(c, { AGREES: 2, DIFFERS: 1, MISSING: 0, EXTRA: 1, 'CANNOT TELL': 1 });
});

test('no facts, no findings', () => {
  assert.deepEqual(run([spec('Hello')], [spec('Hallo')], [[0, 0]]), []);
});

// ---------- review fixes ----------

function onePair(src: AdfNode, tgt: AdfNode): Finding[] {
  const s = flatten(src);
  const t = flatten(tgt);
  const pairs: AlignedPair[] = [{ source: 0, target: 0, score: 0.9, weak: false }];
  return compare(pairs, s, t, miniFacts(s), miniFacts(t));
}

test('item 3: values swapped inside a table row are DIFFERS per cell, not AGREES', () => {
  const f = onePair(doc(table(row(['Notice', '10 days', '20 days']))), doc(table(row(['Frist', '20 Tage', '10 Tage']))));
  assert.deepEqual(f.map((x) => x.verdict), ['DIFFERS', 'DIFFERS']);
  assert.deepEqual(f.map((x) => [x.source!.fact.quote, x.target!.fact.quote]), [
    ['10 days', '20 Tage'],
    ['20 days', '10 Tage'],
  ]);
});

test('item 3: a table row with equal cells agrees and a cell with a missing value is MISSING', () => {
  const ok = onePair(doc(table(row(['Notice', '10 days', '20 days']))), doc(table(row(['Frist', '10 Tage', '20 Tage']))));
  assert.deepEqual(ok.map((x) => x.verdict), ['AGREES', 'AGREES']);
  const miss = onePair(doc(table(row(['Notice', '10 days', '20 days']))), doc(table(row(['Frist', '10 Tage', 'bald']))));
  assert.deepEqual(miss.map((x) => x.verdict), ['AGREES', 'MISSING']);
});

test('item 3: matched facts of one type and unit in a different order are CANNOT TELL with a reason', () => {
  const f = onePair(
    doc(p('Trial lasts 14 days, refunds take 30 days.')),
    doc(p('Test dauert 30 Tage, Erstattung braucht 14 Tage.')),
  );
  assert.equal(f.length, 2);
  for (const x of f) {
    assert.equal(x.verdict, 'CANNOT TELL');
    assert.match(x.reason ?? '', /Same values, different order/);
  }
});

test('item 3: the order check is per type and unit, other facts of the block still agree', () => {
  const f = onePair(
    doc(p('Fee 5 EUR, trial 14 days, refunds 30 days.')),
    doc(p('Gebuehr 5 EUR, Erstattung 30 Tage, Test 14 Tage.')),
  );
  const byType = (type: string): string[] => f.filter((x) => x.type === type).map((x) => x.verdict);
  assert.deepEqual(byType('money'), ['AGREES']);
  assert.deepEqual(byType('duration'), ['CANNOT TELL', 'CANNOT TELL']);
  const same = onePair(doc(p('Trial 14 days, refunds 30 days.')), doc(p('Test 14 Tage, Erstattung 30 Tage.')));
  assert.deepEqual(same.map((x) => x.verdict), ['AGREES', 'AGREES']);
});

function urlFinding(a: string, b: string): Finding {
  const s = `See ${a}`;
  const t = `Siehe ${b}`;
  const f = run(
    [spec(s, mkFact(s, a, 'url', a))],
    [spec(t, mkFact(t, b, 'url', b))],
    [[0, 0]],
  );
  assert.equal(f.length, 1);
  return f[0]!;
}

test('item 5: translated links are CANNOT TELL, real differences still DIFFER', () => {
  const ct: [string, string][] = [
    ['https://a.atlassian.net/wiki/spaces/HR/pages/123/Leave+policy', 'https://a.atlassian.net/wiki/spaces/HR/pages/456/Urlaubsrichtlinie'],
    ['https://x.com/docs/a', 'https://x.com/de/docs/b'],
    ['https://x.com/en/a', 'https://x.com/de/b'],
    ['https://en.wikipedia.org/wiki/Cat', 'https://de.wikipedia.org/wiki/Katze'],
    ['https://x.com/guide', 'https://x.com/de/guide'],
  ];
  for (const [a, b] of ct) assert.equal(urlFinding(a, b).verdict, 'CANNOT TELL', `${a} ${b}`);
  const differs: [string, string][] = [
    ['https://x.com/a', 'https://x.com/b'],
    ['https://x.com/de/a', 'https://x.com/de/b'],
    ['https://x.com/a', 'https://y.com/a'],
  ];
  for (const [a, b] of differs) assert.equal(urlFinding(a, b).verdict, 'DIFFERS', `${a} ${b}`);
});
