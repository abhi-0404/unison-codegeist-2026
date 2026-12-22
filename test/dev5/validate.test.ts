import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  for (const p of PAIRS) assert.match(p.id, new RegExp(`^d5-${p.lang}-\\d{2}$`));
});

test('language balance: exactly 15 per language, 45 in total', () => {
  const byLang = count(PAIRS.map((p) => p.lang));
  console.log('by language', byLang);
  assert.equal(PAIRS.length, 45);
  for (const lang of ['de', 'fr', 'es']) assert.equal(byLang[lang], 15, `${lang} has ${byLang[lang]}`);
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

test('pages are realistic: 6 to 25 lines, 4 to 12 blocks', () => {
  for (const p of PAIRS) {
    for (const [side, m] of [['source', p.source], ['target', p.target]] as const) {
      const n = lines(m);
      assert.ok(n >= 6 && n <= 25, `${p.id} ${side} has ${n} lines`);
      const blocks = page(m).content!.length;
      assert.ok(blocks >= 4 && blocks <= 12, `${p.id} ${side} has ${blocks} blocks`);
    }
  }
});

test('source and target have the same table and list shape', () => {
  for (const p of PAIRS) {
    const kinds = (m: string) => page(m).content!.filter((n) => n.type === 'table' || n.type === 'bulletList').map((n) => n.type).join(',');
    assert.equal(kinds(p.source), kinds(p.target), `${p.id}: table or list blocks differ`);
  }
});

test('categories are consistent with labels', () => {
  for (const p of PAIRS) {
    assert.ok(['clean', 'error', 'trap'].includes(p.tags[0]!), `${p.id}: first tag`);
    if (p.tags[0] === 'clean') assert.equal(p.expected.length, 0, `${p.id} clean but has labels`);
    if (p.tags[0] === 'error') {
      assert.ok(p.expected.length >= 1 && p.expected.length <= 2, `${p.id}: 1 to 2 errors`);
      assert.ok(p.expected.every((e) => e.verdict !== 'CANNOT TELL'), `${p.id}: error pair with CANNOT TELL`);
    }
    if (p.tags[0] === 'trap') {
      assert.equal(p.expected.length, 1, `${p.id}: trap has exactly one label`);
      assert.equal(p.expected[0]!.verdict, 'CANNOT TELL', `${p.id}: trap is CANNOT TELL`);
    }
    if (p.expected.length === 0) assert.ok(p.expectedAgrees !== undefined, `${p.id}: unlabelled pair needs expectedAgrees`);
  }
});

test('mix: 27 clean, 15 error, 3 trap, per language 9 / 5 / 1', () => {
  const byCat = count(PAIRS.map((p) => p.tags[0]!));
  console.log('by category', byCat);
  assert.deepEqual(byCat, { clean: 27, error: 15, trap: 3 });
  for (const lang of ['de', 'fr', 'es']) {
    const mine = count(PAIRS.filter((p) => p.lang === lang).map((p) => p.tags[0]!));
    assert.deepEqual(mine, { clean: 9, error: 5, trap: 1 }, `${lang} mix`);
  }
});

test('labelled findings are counted', () => {
  const all = PAIRS.flatMap((p) => p.expected);
  console.log('labelled findings', count(all.map((e) => e.verdict)), count(all.map((e) => e.type)));
  assert.ok(all.length > 0);
});

test('no em or en dash characters in the set files', () => {
  for (const f of ['de.ts', 'fr.ts', 'es.ts', 'pairs.ts', 'run.ts', 'validate.test.ts', 'README.md']) {
    const text = readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
    assert.ok(!/[\u2013\u2014]/.test(text), `${f} contains a long dash`);
  }
});
