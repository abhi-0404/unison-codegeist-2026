import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatten } from '../../../src/engine/flatten';
import type { Fact, Lang } from '../../../src/engine/types';
import { extractFacts } from '../../../src/engine/facts/index';
import { DEV_PAIRS } from '../../dev/clean';
import { DE, EN, ES, FR } from '../../dev/handbook';
import { page } from '../../dev/markup';
import { block, loc } from './helpers';

const LANGS: Lang[] = ['en', 'de', 'fr', 'es'];

function check(text: string, lang: Lang, region?: string): Fact[] {
  const out = extractFacts(block(text), loc(lang, region));
  let end = 0;
  for (const f of out) {
    assert.equal(text.slice(f.start, f.end), f.quote, `quote differs from range in ${JSON.stringify(text)}`);
    assert.ok(f.end > f.start, 'empty fact');
    assert.ok(f.start >= end, `overlap or disorder in ${JSON.stringify(text)}`);
    end = f.end;
    assert.ok(f.value !== '', 'empty value');
    if (f.ambiguous !== undefined) assert.ok(f.ambiguous.candidates.length > 0 && f.ambiguous.reason !== '');
  }
  return out;
}

test('quotes equal their ranges on every block of the dev pairs and the handbooks', () => {
  const pages: [Lang, string, string | undefined][] = [
    ['en', EN, undefined],
    ['de', DE, undefined],
    ['fr', FR, undefined],
    ['es', ES, undefined],
  ];
  for (const p of DEV_PAIRS) {
    pages.push(['en', p.en, p.sourceRegion]);
    pages.push([p.lang, p.tgt, p.region]);
  }
  let facts = 0;
  for (const [lang, markup, region] of pages) {
    for (const b of flatten(page(markup)).blocks) {
      const out = extractFacts(b, loc(lang, region));
      let end = 0;
      for (const f of out) {
        assert.equal(b.text.slice(f.start, f.end), f.quote);
        if (f.type !== 'url' && f.type !== 'email') {
          assert.ok(f.start >= end, 'non-link facts do not overlap');
          end = f.end;
        }
        facts++;
      }
    }
  }
  assert.ok(facts > 300, `only ${facts} facts`);
});

// A small deterministic generator, so a failure can be reproduced.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const PIECES = [
  '1', '2', '30', '1.000', '1,000', '12 500', '1\u202f250', '2,5', '-5', '0', '99', '2026', '3.', '03/04/2026', '3. April 2026', '3 avril',
  '14:30', '2:30 pm', '9 Uhr', '14 h 30', '17.30', 'days', 'Tage', 'jours', 'días', 'weeks', 'Wochen', 'semaines', 'mois', 'meses', 'working days',
  'Werktage', 'jours ouvrés', 'días hábiles', '\u20ac', '$', 'EUR', 'Euro', '%', 'percent', 'Prozent', 'pour cent', 'por ciento', 'million', 'Mio.',
  'one', 'a', 'ein', 'eine', 'un', 'une', 'uno', 'once', 'acht', 'huit', 'ocho', 'quinze', 'quince', 'vingt et un', 'treinta y cinco', 'neuf', 'six',
  'to', 'bis', '\u00e0', 'a', '-', '\u2013', '/', ':', '.', ',', ';', '(', ')', '|', '#', '\u00a7', 'HR-204', 'v2.3.1', 'ISO 27001',
  'https://example.com/a', 'a@b.co', '+49 30 123456', 'April', 'may', 'March', 'marzo', 'Januar', '1er', 'de', 'of', '\n', '\u00a0', '\u202f', ' ', ' ',
];

test('random mixes never throw and keep the quote and order rules', () => {
  const next = rng(12345);
  for (let n = 0; n < 4000; n++) {
    const len = 1 + Math.floor(next() * 12);
    let text = '';
    for (let i = 0; i < len; i++) {
      text += PIECES[Math.floor(next() * PIECES.length)] as string;
      if (next() < 0.6) text += ' ';
    }
    for (const lang of LANGS) {
      const out = check(text, lang);
      // Link facts may overlap, nothing else does; this generator has no spans, but plain urls can nest.
      assert.ok(Array.isArray(out));
    }
  }
});

test('large and hostile inputs finish quickly', () => {
  const inputs = [
    '1 '.repeat(Math.floor(30000 / 4)),
    '1,'.repeat(Math.floor(30000 / 4)),
    '1.'.repeat(Math.floor(30000 / 4)),
    '-'.repeat(Math.floor(60000 / 4)),
    'a-'.repeat(Math.floor(30000 / 4)),
    '9'.repeat(Math.floor(60000 / 4)),
    '1 000 '.repeat(Math.floor(10000 / 4)),
    'zwei '.repeat(Math.floor(20000 / 4)),
    'http://' + 'a.'.repeat(Math.floor(20000 / 4)),
    'x@' + 'a'.repeat(Math.floor(50000 / 4)),
    'HR-' + '1'.repeat(Math.floor(50000 / 4)),
    '30 days, '.repeat(Math.floor(8000 / 4)),
    '\u20ac '.repeat(Math.floor(30000 / 4)),
    '3 de '.repeat(Math.floor(20000 / 4)),
    '12:'.repeat(Math.floor(20000 / 4)),
  ];
  const t0 = Date.now();
  for (const text of inputs) for (const lang of LANGS) extractFacts(block(text), loc(lang));
  assert.ok(Date.now() - t0 < 20000, `took ${Date.now() - t0} ms`);
});
