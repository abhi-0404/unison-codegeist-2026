import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPair, fixFor } from '../../src/engine/check';
import { compare } from '../../src/engine/compare';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, AlignedPair } from '../../src/engine/types';
import { miniFacts } from './helpers';

const para = (t: string): AdfNode => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const doc = (...ps: string[]): AdfNode => ({ type: 'doc', version: 1, content: ps.map(para) });

function run(src: AdfNode, tgt: AdfNode) {
  const a = checkPair(src, tgt, { lang: 'en' }, { lang: 'de' });
  const fixes = a.result.findings.map((f) => fixFor(f, a.target, { lang: 'de' }));
  return { findings: a.result.findings, fixes, pairs: a.result.pairs };
}

const brief = (r: ReturnType<typeof run>): string[] =>
  r.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);

test('review 1a: a crossed AGREES pair next to a leftover DIFFERS is CANNOT TELL, with no fix', () => {
  const r = run(doc('Price 5 EUR and 7 EUR.'), doc('Preis 7 EUR und 9 EUR.'));
  assert.equal(r.findings.length, 2);
  for (const f of r.findings) {
    assert.equal(f.verdict, 'CANNOT TELL');
    assert.match(f.reason ?? '', /Same values, different order/);
  }
  assert.ok(r.fixes.every((x) => x === undefined));
});

test('review 1b: a merged pair with a crossed AGREES and a leftover DIFFERS is CANNOT TELL', () => {
  const sd = flatten(doc('Trial lasts 14 days.', 'Refunds take 30 days.') as AdfNode);
  const td = flatten(doc('Die Testphase dauert 30 Tage, Erstattungen dauern 15 Tage.') as AdfNode);
  const pairs: AlignedPair[] = [{ source: 0, merged: [1], target: 0, score: 0.9, weak: false }];
  const f = compare(pairs, sd, td, miniFacts(sd), miniFacts(td));
  assert.equal(f.length, 2);
  for (const x of f) {
    assert.equal(x.verdict, 'CANNOT TELL');
    assert.match(x.reason ?? '', /Same values, different order/);
  }
});

test('review 1c: values in the same order stay AGREES and DIFFERS, with a fix', () => {
  const r = run(doc('Price 5 EUR and 7 EUR.'), doc('Preis 5 EUR und 9 EUR.'));
  assert.deepEqual(r.findings.map((f) => f.verdict), ['AGREES', 'DIFFERS']);
  const fix = r.fixes[1]!;
  assert.equal(fix.newText, '7 EUR');
});

test('review 2: a merge without a shared value is not taken, so MISSING and EXTRA instead of a wrong DIFFERS', () => {
  const r = run(
    doc('The price is 10 EUR per month.', 'Refunds take 14 days.'),
    doc('Der Preis ist 10 EUR pro Monat, k\u00fcndbar nach 30 Tagen.'),
  );
  assert.ok(r.pairs.every((p) => p.merged === undefined));
  assert.deepEqual(
    r.findings.map((f) => f.verdict).sort(),
    ['AGREES', 'EXTRA', 'MISSING'].sort(),
    brief(r).join('; '),
  );
  assert.ok(r.fixes.every((x) => x === undefined));
});
