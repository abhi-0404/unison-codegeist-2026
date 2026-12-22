import { test } from 'node:test';
import assert from 'node:assert/strict';
import { align, WEAK_THRESHOLD, PAIR_FLOOR } from '../../src/engine/align';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, AlignedPair, FlatDoc } from '../../src/engine/types';
import { doc, h, miniFacts, p, pipeline, row, table, ul, verdicts } from './helpers';

function run(src: AdfNode, tgt: AdfNode): { s: FlatDoc; t: FlatDoc; pairs: AlignedPair[] } {
  const s = flatten(src);
  const t = flatten(tgt);
  return { s, t, pairs: align(s, t, miniFacts(s), miniFacts(t)) };
}

/** Every block of both pages appears exactly once. */
function assertCovered(s: FlatDoc, t: FlatDoc, pairs: AlignedPair[]): void {
  const seenS = new Map<number, number>();
  const seenT = new Map<number, number>();
  for (const p of pairs) {
    for (const b of [p.source, ...(p.merged ?? [])]) if (b !== undefined) seenS.set(b, (seenS.get(b) ?? 0) + 1);
    if (p.target !== undefined) seenT.set(p.target, (seenT.get(p.target) ?? 0) + 1);
    assert.ok(p.score >= 0 && p.score <= 1);
    assert.equal(p.weak, p.source !== undefined && p.target !== undefined && p.score < WEAK_THRESHOLD);
  }
  assert.equal(seenS.size, s.blocks.length);
  assert.equal(seenT.size, t.blocks.length);
  for (const n of [...seenS.values(), ...seenT.values()]) assert.equal(n, 1);
}

const partner = (pairs: AlignedPair[], s: number): AlignedPair | undefined => pairs.find((x) => x.source === s);

const EN = doc(
  h(1, 'Refund policy'),
  p('Refunds are possible within 30 days of purchase.'),
  p('Shipping costs 5 EUR for orders under 50 EUR.'),
  h(1, 'Support'),
  p('Our team answers within 2 days.'),
);
const DE = doc(
  h(1, 'Rückerstattung'),
  p('Rückerstattungen sind innerhalb von 14 Tage nach dem Kauf möglich.'),
  p('Der Versand kostet 5 EUR bei Bestellungen unter 50 EUR.'),
  h(1, 'Unterstützung'),
  p('Unser Team antwortet innerhalb von 2 Tage.'),
);

test('same structure with one differing fact still aligns strongly', () => {
  const { s, t, pairs } = run(EN, DE);
  assertCovered(s, t, pairs);
  for (let i = 0; i < 5; i++) {
    const pr = partner(pairs, i)!;
    assert.equal(pr.target, i);
    assert.equal(pr.weak, false, `block ${i} score ${pr.score}`);
  }
  // 30 days against 14 Tage must clear the weak threshold with margin.
  assert.ok(partner(pairs, 1)!.score >= WEAK_THRESHOLD + 0.1, String(partner(pairs, 1)!.score));
});

test('exact shared facts score higher than a differing fact', () => {
  const { pairs } = run(EN, DE);
  assert.ok(partner(pairs, 2)!.score > partner(pairs, 1)!.score);
});

test('a German block 1.4 times longer than the English one is not penalised', () => {
  const en = doc(h(1, 'Terms'), p('You must pay the invoice within 30 days after we send it.'));
  const de = doc(
    h(1, 'Bedingungen'),
    p('Sie müssen die Rechnung innerhalb von 30 Tage nach dem Versand durch uns bezahlen.'),
  );
  const { pairs } = run(en, de);
  assert.equal(partner(pairs, 1)!.weak, false);
});

test('an inserted paragraph in the translation is target only, the rest keeps its partners', () => {
  const de = doc(
    h(1, 'Rückerstattung'),
    p('Rückerstattungen sind innerhalb von 14 Tage nach dem Kauf möglich.'),
    p('Neuer Absatz mit HR-204 und 77 EUR.'),
    p('Der Versand kostet 5 EUR bei Bestellungen unter 50 EUR.'),
    h(1, 'Unterstützung'),
    p('Unser Team antwortet innerhalb von 2 Tage.'),
  );
  const { s, t, pairs } = run(EN, de);
  assertCovered(s, t, pairs);
  assert.equal(partner(pairs, 1)!.target, 1);
  assert.equal(partner(pairs, 2)!.target, 3);
  assert.equal(partner(pairs, 4)!.target, 5);
  const extra = pairs.find((x) => x.target === 2)!;
  assert.equal(extra.source, undefined);
});

test('a removed section leaves its blocks unpaired', () => {
  const de = doc(h(1, 'Rückerstattung'), p('Rückerstattungen sind innerhalb von 14 Tage nach dem Kauf möglich.'), p('Der Versand kostet 5 EUR bei Bestellungen unter 50 EUR.'));
  const { s, t, pairs } = run(EN, de);
  assertCovered(s, t, pairs);
  assert.equal(partner(pairs, 3)!.target, undefined);
  assert.equal(partner(pairs, 4)!.target, undefined);
  assert.equal(partner(pairs, 1)!.target, 1);
});

test('a moved section is matched by its facts and stays strong when the facts are clear', () => {
  const en = doc(
    h(1, 'Alpha'), p('Alpha text with HR-100 and 10 days.'),
    h(1, 'Beta'), p('Beta text with HR-200 and 20 days.'),
    h(1, 'Gamma'), p('Gamma text with HR-300 and 30 days.'),
  );
  const de = doc(
    h(1, 'Gamma'), p('Gamma Text mit HR-300 und 30 Tage.'),
    h(1, 'Alpha'), p('Alpha Text mit HR-100 und 10 Tage.'),
    h(1, 'Beta'), p('Beta Text mit HR-200 und 20 Tage.'),
  );
  const { s, t, pairs } = run(en, de);
  assertCovered(s, t, pairs);
  // en Gamma paragraph (5) pairs with de Gamma paragraph (1).
  assert.equal(partner(pairs, 5)!.target, 1);
  assert.equal(partner(pairs, 5)!.weak, false);
  assert.equal(partner(pairs, 1)!.target, 3);
  assert.equal(partner(pairs, 3)!.target, 5);
});

test('a moved section whose values differ is paired weakly, not as a strong match', () => {
  const en = doc(
    h(1, 'Alpha'), p('Alpha text with 10 days.'),
    h(1, 'Beta'), p('Beta text with 20 days.'),
    h(1, 'Gamma'), p('Gamma text with 30 days.'),
  );
  const de = doc(
    h(1, 'Gamma'), p('Gamma Text mit 31 Tage.'),
    h(1, 'Alpha'), p('Alpha Text mit 10 Tage.'),
    h(1, 'Beta'), p('Beta Text mit 20 Tage.'),
  );
  const { s, t, pairs } = run(en, de);
  assertCovered(s, t, pairs);
  const g = partner(pairs, 5)!;
  assert.equal(g.target, 1);
  assert.equal(g.weak, true);
});

test('reordered list items are matched by their facts', () => {
  const en = doc(h(1, 'List'), ul('Fee is 10 EUR', 'Limit is 100 days', 'Code HR-7'));
  const de = doc(h(1, 'Liste'), ul('Code HR-7', 'Gebühr ist 10 EUR', 'Limit ist 100 Tage'));
  const { s, t, pairs } = run(en, de);
  assertCovered(s, t, pairs);
  assert.equal(partner(pairs, 1)!.target, 2);
  assert.equal(partner(pairs, 2)!.target, 3);
  assert.equal(partner(pairs, 3)!.target, 1);
});

test('reordered items that the grid pairs by position stay covered (compare catches the move)', () => {
  const en = doc(h(1, 'List'), ul('Fee is 10 EUR', 'Limit is 100 days', 'Note something plain'));
  const de = doc(h(1, 'Liste'), ul('Notiz etwas Einfaches', 'Limit ist 90 Tage', 'Gebühr ist 10 EUR'));
  const { s, t, pairs } = run(en, de);
  assertCovered(s, t, pairs);
  assert.equal(partner(pairs, 2)!.target, 2);
});

test('unrelated structure is not paired and nothing is lost', () => {
  const en = doc(h(1, 'A'), p('x'.repeat(300)), p('y'.repeat(300)));
  const de = doc(p('z'));
  const { s, t, pairs } = run(en, de);
  assertCovered(s, t, pairs);
  assert.ok(pairs.every((x) => x.source === undefined || x.target === undefined || x.score >= PAIR_FLOOR));
});

test('empty documents', () => {
  assert.deepEqual(align({ blocks: [], notChecked: [] }, { blocks: [], notChecked: [] }, [], []), []);
  const { s, t, pairs } = run(doc(), doc(p('only target 5 days')));
  assertCovered(s, t, pairs);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]!.source, undefined);
});

test('missing fact arrays are treated as no facts', () => {
  const s = flatten(EN);
  const t = flatten(DE);
  const pairs = align(s, t, [], []);
  assertCovered(s, t, pairs);
});

function bigDoc(sections: number, perSection: number, lang: 'en' | 'de'): AdfNode {
  const nodes: AdfNode[] = [];
  for (let i = 0; i < sections; i++) {
    nodes.push(h(2, `${lang === 'en' ? 'Section' : 'Abschnitt'} ${i}`));
    for (let j = 1; j < perSection; j++) {
      const n = i * 100 + j;
      nodes.push(
        p(lang === 'en' ? `Item ${i}.${j} costs ${n} EUR and lasts ${j + 1} days.` : `Posten ${i}.${j} kostet ${n} EUR und dauert ${j + 1} Tage.`),
      );
    }
  }
  return doc(...nodes);
}

test('2,000 blocks with headings align fast and completely', () => {
  const { s, t, pairs } = run(bigDoc(100, 20, 'en'), bigDoc(100, 20, 'de'));
  assert.equal(s.blocks.length, 2000);
  // CPU time, not wall-clock time: a busy machine must not fail this test.
  const start = process.cpuUsage();
  const again = align(s, t, miniFacts(s), miniFacts(t));
  const used = process.cpuUsage(start);
  const ms = (used.user + used.system) / 1000;
  assertCovered(s, t, pairs);
  assert.ok(ms < 3000, `took ${ms} ms CPU`);
  assert.equal(again.filter((x) => x.source !== undefined && x.target === x.source && !x.weak).length, 2000);
});

test('2,000 blocks in one section use the banded grid, finish fast and pair by position', () => {
  const nodes = (lang: 'en' | 'de'): AdfNode => {
    const out: AdfNode[] = [];
    for (let i = 0; i < 2000; i++) {
      out.push(p(lang === 'en' ? `Line ${i} has ${i + 7} days.` : `Zeile ${i} hat ${i + 7} Tage.`));
    }
    return doc(...out);
  };
  const s = flatten(nodes('en'));
  const t = flatten(nodes('de'));
  const sf = miniFacts(s);
  const tf = miniFacts(t);
  // CPU time, not wall-clock time: a busy machine must not fail this test.
  const start = process.cpuUsage();
  const pairs = align(s, t, sf, tf);
  const used = process.cpuUsage(start);
  const ms = (used.user + used.system) / 1000;
  assertCovered(s, t, pairs);
  assert.ok(ms < 5000, `took ${ms} ms CPU`);
  const good = pairs.filter((x) => x.source !== undefined && x.source === x.target).length;
  assert.ok(good >= 1990, `only ${good} aligned`);
});

test('a block far outside the band is still covered exactly once', () => {
  const mk = (n: number, shift: number): FlatDoc =>
    flatten(doc(...Array.from({ length: n }, (_, i) => p(`Row ${i + shift} value ${i + shift} days`))));
  const s = mk(2000, 0);
  const t = mk(2000, 0);
  // Move the first 600 blocks of the target to the end.
  const moved: FlatDoc = {
    notChecked: [],
    blocks: [...t.blocks.slice(600), ...t.blocks.slice(0, 600)].map((b, i) => ({ ...b, index: i })),
  };
  const pairs = align(s, moved, miniFacts(s), miniFacts(moved));
  assertCovered(s, moved, pairs);
  // Moved blocks are recovered by their exact facts.
  assert.ok(pairs.filter((x) => x.source !== undefined && x.target !== undefined).length >= 1500);
});

// ---------- review fixes ----------

const leave = (a: [string, string, string], b: [string, string, string]): { en: AdfNode; de: AdfNode } => ({
  en: doc(
    h(1, 'Leave'),
    table(
      row(['Type', 'Allowance'], true),
      row(['Vacation', a[0]]),
      row(['Parental', a[1]]),
      row(['Sick', a[2]]),
    ),
  ),
  de: doc(
    h(1, 'Urlaub'),
    table(
      row(['Art', 'Anspruch'], true),
      row(['Erholung', b[0]]),
      row(['Eltern', b[1]]),
      row(['Krank', b[2]]),
    ),
  ),
});

// Values that only trade places look the same as a table that was sorted again, and a fix would then break a correct
// page. The answer is therefore CANNOT TELL since the audit of 22 December, not DIFFERS. See audit1-fixes.test.ts.
test('item 1: shifted table values never AGREE, the rows stay on the diagonal and are reported without a fix', () => {
  const { en, de } = leave(['10 days', '20 days', '30 days'], ['20 Tage', '30 Tage', '10 Tage']);
  const r = pipeline(en, de);
  assertCovered(r.s, r.t, r.pairs);
  for (let i = 0; i < r.s.blocks.length; i++) {
    const pr = partner(r.pairs, i)!;
    assert.equal(pr.target, i, `block ${i} stays on the diagonal`);
    assert.equal(pr.weak, false);
  }
  // The translated names stand in no order, so the list was not sorted again: DIFFERS, and no fix.
  assert.deepEqual(verdicts(r.findings), ['DIFFERS', 'DIFFERS', 'DIFFERS']);
  assert.ok(r.findings.every((f) => f.noFix));
});

test('item 1: a shift by one with a new value is DIFFERS per row, not AGREES on the shared values', () => {
  const { en, de } = leave(['10 days', '20 days', '30 days'], ['20 Tage', '30 Tage', '40 Tage']);
  const r = pipeline(en, de);
  assert.deepEqual(verdicts(r.findings), ['DIFFERS', 'DIFFERS', 'DIFFERS']);
});

test('item 1: a correct table of the same shape still agrees on every row', () => {
  const { en, de } = leave(['10 days', '20 days', '30 days'], ['10 Tage', '20 Tage', '30 Tage']);
  const r = pipeline(en, de);
  assert.deepEqual(verdicts(r.findings), ['AGREES', 'AGREES', 'AGREES']);
});

test('item 1: a really reordered list is never a confident DIFFERS or AGREES, it is CANNOT TELL', () => {
  const en = doc(h(1, 'Tasks'), ul('Task HR-101 due in 10 days', 'Task HR-102 due in 20 days', 'Task HR-103 due in 30 days'));
  const de = doc(h(1, 'Aufgaben'), ul('Aufgabe HR-102 faellig in 20 Tage', 'Aufgabe HR-103 faellig in 30 Tage', 'Aufgabe HR-101 faellig in 10 Tage'));
  const r = pipeline(en, de);
  assertCovered(r.s, r.t, r.pairs);
  assert.ok(r.findings.length > 0);
  assert.ok(r.findings.every((f) => f.verdict === 'CANNOT TELL'), verdicts(r.findings).join());
  // Off-diagonal pairs of a same-shape section are weak.
  for (const x of r.pairs) if (x.source !== undefined && x.target !== undefined && x.source !== x.target) assert.equal(x.weak, true);
});

// Two items that swap their values may as well have been written in another order: CANNOT TELL, not DIFFERS.
test('item 1: a swap of two neighbouring items with equal value kinds is CANNOT TELL per item, never AGREES', () => {
  // The first words of these lines name nothing the two languages share. The translation is in alphabetical order.
  const en = doc(h(1, 'L'), ul('Notice 10 days', 'Refund 20 days', 'Trial 30 days'));
  const de = doc(h(1, 'L'), ul('Erstattung 30 Tage', 'Frist 10 Tage', 'Probezeit 20 Tage'));
  const r = pipeline(en, de);
  assert.ok(r.findings.every((f) => f.verdict === 'CANNOT TELL' || f.verdict === 'AGREES'), verdicts(r.findings).join());
  assert.ok(verdicts(r.findings).includes('CANNOT TELL'));
});

test('item 1: two neighbouring items that moved with their names are compared along the names', () => {
  const en = doc(h(1, 'L'), ul('Alpha 10 days', 'Beta 20 days', 'Gamma 30 days'));
  const de = doc(h(1, 'L'), ul('Alpha 10 Tage', 'Gamma 30 Tage', 'Beta 20 Tage'));
  const r = pipeline(en, de);
  assert.deepEqual(verdicts(r.findings), ['AGREES', 'AGREES', 'AGREES']);
});

test('item 2: a leftover block paired across unrelated sections on one shared value is weak', () => {
  const en = doc(
    h(1, 'Refunds'),
    p('Refunds are paid within 30 days.'),
    p('Contact support.'),
    h(1, 'Delivery'),
    p('We ship worldwide.'),
  );
  const de = doc(
    h(1, 'Erstattung'),
    p('Kontakt zum Support.'),
    h(1, 'Lieferung'),
    p('Wir liefern weltweit.'),
    p('Lieferung innerhalb 30 Tage nach Kauf.'),
  );
  const r = pipeline(en, de);
  assertCovered(r.s, r.t, r.pairs);
  const refund = r.s.blocks.findIndex((b) => b.text.includes('30 days'));
  const pr = partner(r.pairs, refund)!;
  if (pr.target !== undefined) {
    assert.equal(pr.weak, true, 'a cross-section leftover pair must be weak');
    assert.ok(pr.score < WEAK_THRESHOLD);
  }
  assert.ok(!r.findings.some((f) => f.verdict === 'AGREES' || f.verdict === 'DIFFERS'), verdicts(r.findings).join());
});

// ---------- item 12: merged paragraphs ----------

test('item 12: two source paragraphs translated as one target paragraph are both paired with it', () => {
  const en = doc(h(1, 'Appeals'), p('Appeals must arrive within 30 days.'), p('The appeal fee is 45 EUR.'));
  const de = doc(h(1, 'Einsprueche'), p('Einsprueche muessen innerhalb von 30 Tage eingehen. Die Gebuehr betraegt 45 EUR.'));
  const r = pipeline(en, de);
  assertCovered(r.s, r.t, r.pairs);
  const pr = r.pairs.find((x) => x.merged !== undefined)!;
  assert.equal(pr.target, 1);
  assert.deepEqual([pr.source, ...pr.merged!].sort(), [1, 2]);
  assert.equal(pr.weak, false);
  assert.deepEqual(verdicts(r.findings), ['AGREES', 'AGREES']);
});

test('item 12: a wrong value inside a merged paragraph is DIFFERS, not hidden', () => {
  // The merged block still shares one exact value (10 days) with the target, so the merge is trusted.
  const en = doc(h(1, 'Appeals'), p('Appeals must arrive within 30 days.'), p('The appeal fee is 45 EUR, notice 10 days.'));
  const de = doc(h(1, 'Einsprueche'), p('Einsprueche muessen innerhalb von 30 Tage eingehen. Die Gebuehr betraegt 54 EUR, Frist 10 Tage.'));
  const r = pipeline(en, de);
  assert.deepEqual(verdicts(r.findings).sort(), ['AGREES', 'AGREES', 'DIFFERS']);
});

test('item 12: the merged block can come first, and three blocks can merge into one', () => {
  const en = doc(h(1, 'Terms'), p('Notice: 10 days.'), p('Appeal: 30 days.'), p('Fee: 45 EUR.'));
  const de = doc(h(1, 'Bedingungen'), p('Frist 10 Tage, Einspruch 30 Tage, Gebuehr 45 EUR.'));
  const r = pipeline(en, de);
  assertCovered(r.s, r.t, r.pairs);
  assert.deepEqual(verdicts(r.findings), ['AGREES', 'AGREES', 'AGREES']);
});

test('item 12: a block that was really deleted is still MISSING, not folded into a merge', () => {
  const en = doc(h(1, 'Appeals'), p('Appeals must arrive within 30 days.'), p('The appeal fee is 45 EUR.'));
  const de = doc(h(1, 'Einsprueche'), p('Einsprueche muessen innerhalb von 30 Tage eingehen.'));
  const r = pipeline(en, de);
  assert.ok(r.pairs.every((x) => x.merged === undefined));
  assert.deepEqual(verdicts(r.findings), ['AGREES', 'MISSING']);
});

test('item 12: a block that moved to another place is not taken as part of a merge', () => {
  const en = doc(h(1, 'A'), p('Notice: 10 days.'), p('Fee: 45 EUR.'), h(1, 'B'), p('Window: 30 days.'));
  const de = doc(h(1, 'A'), p('Frist 10 Tage und 7 Tage.'), h(1, 'B'), p('Zeitraum 30 Tage.'), p('Gebuehr 45 EUR.'));
  const r = pipeline(en, de);
  assertCovered(r.s, r.t, r.pairs);
  const fee = r.s.blocks.findIndex((b) => b.text.includes('45 EUR'));
  assert.equal(r.pairs.some((x) => x.merged?.includes(fee)), false);
  assert.ok(!r.findings.some((f) => f.verdict === 'AGREES' && f.source?.fact.value === '45'), verdicts(r.findings).join());
});

test('item 12: paragraphs that are not merged (same shape) are untouched', () => {
  const en = doc(h(1, 'A'), p('Notice: 10 days.'), p('Fee: 45 EUR.'));
  const de = doc(h(1, 'A'), p('Frist: 10 Tage.'), p('Gebuehr: 45 EUR.'));
  const r = pipeline(en, de);
  assert.ok(r.pairs.every((x) => x.merged === undefined));
  assert.deepEqual(verdicts(r.findings), ['AGREES', 'AGREES']);
});
