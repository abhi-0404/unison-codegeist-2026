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
  for (const p of PAIRS) assert.match(p.id, new RegExp(`^d4-${p.lang}-\\d{2}$`));
});

test('language balance: exactly 20 per language, 60 in total', () => {
  const byLang = count(PAIRS.map((p) => p.lang));
  console.log('by language', byLang);
  assert.equal(PAIRS.length, 60);
  for (const lang of ['de', 'fr', 'es']) assert.equal(byLang[lang], 20, `${lang} has ${byLang[lang]}`);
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

test('mix: 36 clean, 18 error, 6 trap, per language 12 / 6 / 2', () => {
  const byCat = count(PAIRS.map((p) => p.tags[0]!));
  console.log('by category', byCat);
  assert.deepEqual(byCat, { clean: 36, error: 18, trap: 6 });
  for (const lang of ['de', 'fr', 'es']) {
    const mine = count(PAIRS.filter((p) => p.lang === lang).map((p) => p.tags[0]!));
    assert.deepEqual(mine, { clean: 12, error: 6, trap: 2 }, `${lang} mix`);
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

/** Labels of the first column (tables, header skipped) or of the list items, one array per block. */
const labelBlocks = (m: string): string[][] =>
  m
    .split('\n\n')
    .join('\n')
    .split('\n')
    .reduce<{ kind: string; rows: string[] }[]>((blocks, line) => {
      const kind = line.startsWith('|') ? 'table' : line.startsWith('- ') ? 'list' : 'other';
      const last = blocks.at(-1);
      const text = kind === 'table' ? line.split('|')[1]!.trim() : line.slice(2);
      if (last && last.kind === kind) last.rows.push(text);
      else blocks.push({ kind, rows: [text] });
      return blocks;
    }, [])
    .filter((b) => b.kind !== 'other')
    .map((b) => (b.kind === 'table' ? b.rows.slice(1) : b.rows));

test('at least 6 clean pairs are re-sorted alphabetically in the target', () => {
  const resorted = PAIRS.filter((p) => p.tags.includes('resorted'));
  console.log('re-sorted pairs', resorted.map((p) => p.id).join(' '));
  assert.ok(resorted.length >= 6);
  for (const p of resorted) {
    assert.equal(p.tags[0], 'clean', `${p.id}: resorted pair must be clean`);
    const target = labelBlocks(p.target)[0]!;
    const source = labelBlocks(p.source)[0]!;
    const collator = new Intl.Collator(p.lang);
    assert.deepEqual(target, [...target].sort(collator.compare), `${p.id}: target not alphabetical`);
    // The numbers of each row identify it, so this shows that rows really moved.
    const key = (markup: string) =>
      markup
        .split('\n')
        .filter((l) => l.startsWith('|'))
        .slice(1)
        .map((l) => l.split('|').slice(2).join('|').replace(/\D/g, ''));
    assert.equal(source.length, target.length, `${p.id}: row count`);
    assert.notDeepEqual(key(p.source), key(p.target), `${p.id}: rows are in the source order`);
  }
});

test('at least 5 error pairs swap two values, labelled as two DIFFERS', () => {
  const swaps = PAIRS.filter((p) => p.tags.includes('swap'));
  console.log('swap pairs', swaps.map((p) => p.id).join(' '));
  assert.ok(swaps.length >= 5);
  for (const p of swaps) {
    assert.equal(p.tags[0], 'error', `${p.id}: swap pair must be an error pair`);
    assert.deepEqual(p.expected.map((e) => e.verdict), ['DIFFERS', 'DIFFERS'], p.id);
  }
});

test('each quote occurs exactly once in its page', () => {
  const times = (text: string, quote: string) => text.split(quote).length - 1;
  for (const p of PAIRS) {
    for (const e of p.expected) {
      if (e.source) assert.equal(times(p.source, e.source), 1, `${p.id}: source quote ${e.source}`);
      if (e.target) assert.equal(times(p.target, e.target), 1, `${p.id}: target quote ${e.target}`);
    }
  }
});
