import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAIRS } from './index';
import { page } from '../test/dev/markup';

const VERDICTS = ['DIFFERS', 'MISSING', 'EXTRA', 'CANNOT TELL'];
const TYPES = ['number', 'percent', 'money', 'date', 'time', 'duration', 'url', 'email', 'code'];
const lines = (m: string) => m.split('\n').filter((l) => l.trim()).length;
const count = (xs: string[]) => {
  const out: Record<string, number> = {};
  for (const x of xs) out[x] = (out[x] ?? 0) + 1;
  return out;
};

test('ids are unique and well formed', () => {
  const ids = PAIRS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of PAIRS) assert.match(p.id, new RegExp(`^${p.lang}-\\d{2}$`));
});

test('language balance: at least 24 per language, 72 in total', () => {
  const byLang = count(PAIRS.map((p) => p.lang));
  console.log('by language', byLang);
  assert.ok(PAIRS.length >= 72);
  for (const lang of ['de', 'fr', 'es']) assert.ok((byLang[lang] ?? 0) >= 24, `${lang} has ${byLang[lang]}`);
});

test('every quote occurs in its page markup', () => {
  for (const p of PAIRS) {
    for (const e of p.expected) {
      assert.ok(VERDICTS.includes(e.verdict), `${p.id}: verdict ${e.verdict}`);
      assert.ok(TYPES.includes(e.type), `${p.id}: type ${e.type}`);
      if (e.verdict === 'MISSING') assert.ok(e.source && !e.target, `${p.id}: MISSING needs source only`);
      if (e.verdict === 'EXTRA') assert.ok(e.target && !e.source, `${p.id}: EXTRA needs target only`);
      if (e.verdict === 'DIFFERS') assert.ok(e.source && e.target, `${p.id}: DIFFERS needs both`);
      if (e.verdict === 'CANNOT TELL') assert.ok(e.source || e.target, `${p.id}: CANNOT TELL needs a quote`);
      if (e.source) assert.ok(p.source.includes(e.source), `${p.id}: source quote not found: ${e.source}`);
      if (e.target) assert.ok(p.target.includes(e.target), `${p.id}: target quote not found: ${e.target}`);
    }
  }
});

test('pages are realistic: 6 to 25 lines and parse to blocks', () => {
  for (const p of PAIRS) {
    for (const [side, m] of [['source', p.source], ['target', p.target]] as const) {
      const n = lines(m);
      assert.ok(n >= 6 && n <= 25, `${p.id} ${side} has ${n} lines`);
      assert.ok(page(m).content!.length > 0, `${p.id} ${side} parsed empty`);
    }
  }
});

test('categories are consistent with labels', () => {
  for (const p of PAIRS) {
    assert.ok(['clean', 'error', 'trap'].includes(p.tags[0]!), `${p.id}: first tag`);
    if (p.tags[0] === 'clean') assert.equal(p.expected.length, 0, `${p.id} clean but has labels`);
    if (p.tags[0] === 'error') {
      assert.ok(p.expected.length >= 1 && p.expected.length <= 3, `${p.id}: 1 to 3 errors`);
      assert.ok(p.expected.every((e) => e.verdict !== 'CANNOT TELL'), `${p.id}: error pair with CANNOT TELL`);
    }
    if (p.expectedAgrees !== undefined) assert.ok(p.expectedAgrees > 0);
    assert.ok(p.note.length > 10, `${p.id}: note`);
  }
});

test('no long dashes in any pair', () => {
  for (const p of PAIRS) {
    assert.doesNotMatch(JSON.stringify(p), /[\u2013\u2014]/, `${p.id} has a long dash`);
  }
});

test('mix and tag counts', () => {
  const cat = count(PAIRS.map((p) => p.tags[0]!));
  const tags = count(PAIRS.flatMap((p) => p.tags));
  const verdicts = count(PAIRS.flatMap((p) => p.expected.map((e) => e.verdict)));
  const types = count(PAIRS.flatMap((p) => p.expected.map((e) => e.type)));
  console.log('categories', cat);
  console.log('tags', tags);
  console.log('verdicts', verdicts);
  console.log('types', types);
  const n = PAIRS.length;
  assert.ok(cat.clean! / n >= 0.28 && cat.clean! / n <= 0.4, 'about one third clean');
  assert.ok(cat.error! / n >= 0.33 && cat.error! / n <= 0.45, 'about 40 percent errors');
  assert.ok(Object.keys(count(PAIRS.map((p) => p.domain))).length >= 20, 'many domains');
});
