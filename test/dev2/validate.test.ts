import assert from 'node:assert/strict';
import { test } from 'node:test';
import { page } from '../dev/markup';
import { PAIRS } from './pairs';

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

test('language balance: 20 per language, at least 60 in total', () => {
  const byLang = count(PAIRS.map((p) => p.lang));
  console.log('by language', byLang);
  assert.ok(PAIRS.length >= 60);
  for (const lang of ['de', 'fr', 'es']) assert.ok((byLang[lang] ?? 0) >= 20, `${lang} has ${byLang[lang]}`);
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
    if (p.tags[0] === 'trap') assert.ok(p.expected.length <= 3, `${p.id}: trap has too many labels`);
    if (p.expected.length === 0) assert.ok(p.expectedAgrees !== undefined, `${p.id}: unlabelled pair needs expectedAgrees`);
  }
});

test('mix: about 30 clean, 18 error, 12 trap', () => {
  const byCat = count(PAIRS.map((p) => p.tags[0]!));
  console.log('by category', byCat);
  assert.ok((byCat.clean ?? 0) >= 28 && (byCat.clean ?? 0) <= 32, `clean ${byCat.clean}`);
  assert.ok((byCat.error ?? 0) >= 16 && (byCat.error ?? 0) <= 20, `error ${byCat.error}`);
  assert.ok((byCat.trap ?? 0) >= 10 && (byCat.trap ?? 0) <= 14, `trap ${byCat.trap}`);
  for (const lang of ['de', 'fr', 'es']) {
    const mine = count(PAIRS.filter((p) => p.lang === lang).map((p) => p.tags[0]!));
    assert.deepEqual(mine, { clean: 10, error: 6, trap: 4 }, `${lang} mix`);
  }
});

test('labelled findings are counted', () => {
  const all = PAIRS.flatMap((p) => p.expected);
  console.log('labelled findings', count(all.map((e) => e.verdict)), count(all.map((e) => e.type)));
  assert.ok(all.length > 0);
});
