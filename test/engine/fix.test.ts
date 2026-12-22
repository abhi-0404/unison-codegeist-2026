import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFix, suggestFix } from '../../src/engine/fix';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, Fact, Finding } from '../../src/engine/types';
import { doc, h, mkFact, p, t, ul } from './helpers';

const src = mkFact('Pay in 30 days', '30 days', 'duration', '30', 'day');

function differs(text: string, quote: string, over: Partial<Finding> = {}, tf?: Fact, blockIndex = 0): Finding {
  const target = tf ?? mkFact(text, quote, 'duration', '14', 'day');
  return { verdict: 'DIFFERS', type: 'duration', source: { blockIndex: 0, fact: src }, target: { blockIndex, fact: target }, ...over };
}

test('suggests a fix for a quote inside one text span and applies it without touching the rest', () => {
  const bold = [{ type: 'strong' }];
  const d = doc(h(1, 'T'), p('Zahlen in ', t('14 Tage', bold), ' bitte'));
  const flat = flatten(d);
  const text = flat.blocks[1]!.text;
  const f = suggestFix(differs(text, '14 Tage', {}, undefined, 1), flat, '30 Tage');
  assert.deepEqual(f, { path: [1, 1], start: 0, end: 7, oldText: '14 Tage', newText: '30 Tage' });
  const before = JSON.stringify(d);
  const out = applyFix(d, f!);
  assert.equal(JSON.stringify(d), before, 'input must not be mutated');
  assert.equal(flatten(out).blocks[1]!.text, 'Zahlen in 30 Tage bitte');
  const node = (out.content![1]!.content![1]) as AdfNode;
  assert.deepEqual(node.marks, bold);
  // Untouched subtrees are the same objects, the edited path is copied.
  assert.equal(out.content![0], d.content![0]);
  assert.notEqual(out.content![1], d.content![1]);
});

test('fix inside a longer text node and a list item', () => {
  const d = doc(ul('Frist: 14 Tage ab Kauf'));
  const flat = flatten(d);
  const text = flat.blocks[0]!.text;
  const f = suggestFix(differs(text, '14 Tage'), flat, '30 Tage')!;
  assert.equal(f.start, 7);
  assert.equal(f.end, 14);
  assert.equal(flatten(applyFix(d, f)).blocks[0]!.text, 'Frist: 30 Tage ab Kauf');
});

test('no fix when the quote spans several text nodes', () => {
  const d = doc(p('Zahlen in 1', t('4 Tage', [{ type: 'strong' }])));
  const flat = flatten(d);
  const text = flat.blocks[0]!.text;
  assert.equal(suggestFix(differs(text, '14 Tage'), flat, '30 Tage'), undefined);
});

test('no fix unless the verdict is DIFFERS with equal type and unit and no ambiguity', () => {
  const d = doc(p('Zahlen in 14 Tage'));
  const flat = flatten(d);
  const text = flat.blocks[0]!.text;
  const base = differs(text, '14 Tage');
  assert.ok(suggestFix(base, flat, '30 Tage'));
  for (const v of ['AGREES', 'MISSING', 'EXTRA', 'CANNOT TELL'] as const) {
    assert.equal(suggestFix({ ...base, verdict: v }, flat, '30 Tage'), undefined, v);
  }
  assert.equal(suggestFix({ ...base, target: undefined }, flat, '30 Tage'), undefined);
  const otherUnit = mkFact(text, '14 Tage', 'duration', '14', 'month');
  assert.equal(suggestFix(differs(text, '14 Tage', {}, otherUnit), flat, '30 Tage'), undefined);
  const otherType = mkFact(text, '14 Tage', 'number', '14');
  assert.equal(suggestFix(differs(text, '14 Tage', {}, otherType), flat, '30 Tage'), undefined);
  const amb = mkFact(text, '14 Tage', 'duration', '14', 'day', { ambiguous: { reason: 'x', candidates: ['14'] } });
  assert.equal(suggestFix(differs(text, '14 Tage', {}, amb), flat, '30 Tage'), undefined);
  assert.equal(suggestFix(base, flat, ''), undefined);
  assert.equal(suggestFix(base, flat, '14 Tage'), undefined);
});

test('no fix when the quote does not match the block text or the block is missing', () => {
  const flat = flatten(doc(p('Zahlen in 14 Tage')));
  const wrong = mkFact('Zahlen in 14 Tage', '14 Tage', 'duration', '14', 'day', { start: 0, end: 7 });
  assert.equal(suggestFix(differs('', '', {}, wrong), flat, '30 Tage'), undefined);
  assert.equal(suggestFix(differs('Zahlen in 14 Tage', '14 Tage', {}, undefined, 9), flat, '30 Tage'), undefined);
});

test('no fix for dates, cards and links whose value comes from an href', () => {
  const ts = String(Date.UTC(2026, 2, 14));
  const dateDoc = doc(p('Frist ', { type: 'date', attrs: { timestamp: ts } }));
  const dflat = flatten(dateDoc);
  const dtext = dflat.blocks[0]!.text;
  const dateFact = mkFact(dtext, '2026-03-14', 'date', '2026-03-14');
  const dateSrc = mkFact('Due 2026-03-15', '2026-03-15', 'date', '2026-03-15');
  const df: Finding = {
    verdict: 'DIFFERS',
    type: 'date',
    source: { blockIndex: 0, fact: dateSrc },
    target: { blockIndex: 0, fact: dateFact },
  };
  assert.equal(suggestFix(df, dflat, '2026-03-15'), undefined);

  const link = 'https://example.com/b';
  const linkDoc = doc(p('Siehe ', t(link, [{ type: 'link', attrs: { href: link } }])));
  const lflat = flatten(linkDoc);
  const ltext = lflat.blocks[0]!.text;
  const urlTarget = mkFact(ltext, link, 'url', link);
  const urlSrc = mkFact('See https://example.com/a', 'https://example.com/a', 'url', 'https://example.com/a');
  const uf: Finding = {
    verdict: 'DIFFERS',
    type: 'url',
    source: { blockIndex: 0, fact: urlSrc },
    target: { blockIndex: 0, fact: urlTarget },
  };
  assert.equal(suggestFix(uf, lflat, 'https://example.com/a'), undefined);

  const cardDoc = doc(p({ type: 'inlineCard', attrs: { url: link } }));
  const cflat = flatten(cardDoc);
  assert.equal(
    suggestFix({ ...uf, target: { blockIndex: 0, fact: mkFact(link, link, 'url', link) } }, cflat, 'https://example.com/a'),
    undefined,
  );
});

test('a plain-text url without a link mark can be fixed', () => {
  const d = doc(p('Siehe https://example.com/b bitte'));
  const flat = flatten(d);
  const text = flat.blocks[0]!.text;
  const tf = mkFact(text, 'https://example.com/b', 'url', 'https://example.com/b');
  const finding: Finding = {
    verdict: 'DIFFERS',
    type: 'url',
    source: { blockIndex: 0, fact: mkFact('See https://example.com/a', 'https://example.com/a', 'url', 'https://example.com/a') },
    target: { blockIndex: 0, fact: tf },
  };
  const f = suggestFix(finding, flat, 'https://example.com/a');
  assert.ok(f);
  assert.equal(flatten(applyFix(d, f)).blocks[0]!.text, 'Siehe https://example.com/a bitte');
});

test('applyFix throws a clear error when the text is not what the fix expects', () => {
  const d = doc(p('Zahlen in 14 Tage'));
  const fix = { path: [0, 0], start: 10, end: 17, oldText: '99 Tage', newText: '30 Tage' };
  assert.throws(() => applyFix(d, fix), /expected "99 Tage".*found "14 Tage"/);
  assert.throws(() => applyFix(d, { ...fix, oldText: '14 Tage', start: 11, end: 18 }), /Cannot apply fix/);
  assert.throws(() => applyFix(d, { ...fix, path: [5, 0] }), /does not exist/);
  assert.throws(() => applyFix(d, { ...fix, path: [0] }), /not a text node/);
  assert.throws(() => applyFix(d, { ...fix, path: [0, 0, 0] }), /does not exist|not a text node/);
});

// ---------- review fixes ----------

test('item 7: no fix when the span is a link and the type is url, email or code', () => {
  const href = 'https://x.com/old';
  for (const [type, quote] of [['url', 'https://x.com/old'], ['email', 'a@old.com'], ['code', 'HR-14']] as const) {
    const d = doc(p('Siehe ', t(quote, [{ type: 'link', attrs: { href } }])));
    const flat = flatten(d);
    const text = flat.blocks[0]!.text;
    const target = mkFact(text, quote, type, quote);
    const source = mkFact('See x', 'x', type, 'other');
    const finding: Finding = { verdict: 'DIFFERS', type, source: { blockIndex: 0, fact: source }, target: { blockIndex: 0, fact: target } };
    assert.equal(suggestFix(finding, flat, 'replacement'), undefined, type);
    // The same fact in plain text can be fixed.
    const plain = flatten(doc(p(`Siehe ${quote}`)));
    const pf: Finding = { ...finding, target: { blockIndex: 0, fact: mkFact(plain.blocks[0]!.text, quote, type, quote) } };
    assert.ok(suggestFix(pf, plain, 'replacement'), `${type} in plain text`);
  }
});
