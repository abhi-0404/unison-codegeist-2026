import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair, fixFor } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';

/* Fixes from the code review before the release. All pages are invented. */

function run(source: string, target: string, from: Lang, to: Lang) {
  const a = checkPair(page(source), page(target), { lang: from }, { lang: to });
  const verdicts = a.result.findings.map((f) => f.verdict);
  const fixes = a.result.findings.flatMap((f) => {
    const fix = fixFor(f, a.target, { lang: to });
    return fix === undefined ? [] : [`${fix.oldText} > ${fix.newText}`];
  });
  return { verdicts, fixes };
}

test('a French length never becomes a clock time in the other page', () => {
  const cases: [string, string, Lang][] = [
    ['Le cours commence à 9 h. Durée du cours : 7 h.', 'The course starts at 9:00. It is full-day and ends at 17:00.', 'en'],
    ['Départ : 9 h 15\nTemps de trajet : 3 h', 'Abfahrt: 9:15 Uhr\nAnkunft: 12:15 Uhr', 'de'],
    ['| Service | Valeur |\n| Délai de livraison | 4 h |', '| Service | Value |\n| Last order | 16:00 |', 'en'],
  ];
  for (const [source, target, to] of cases) assert.deepEqual(run(source, target, 'fr', to).fixes, [], source);
});

test('a length per day or of work does not agree with a clock time', () => {
  const cases: [string, string][] = [
    ['Support desk: from 09:00 daily', 'Assistance : 9 h par jour'],
    ['Gym: Monday at 10:00', 'Gymnase : 10 h par semaine'],
    ['Shift start: 08:00', 'Équipe : 8 h de travail'],
  ];
  for (const [en, fr] of cases) assert.ok(!run(en, fr, 'en', 'fr').verdicts.includes('AGREES'), fr);
});

test('French clock times still agree and still differ', () => {
  assert.deepEqual(run('The train leaves at 16:42.', 'Le train part à 16 h 42.', 'en', 'fr').verdicts, ['AGREES']);
  assert.deepEqual(run('The shop opens at 9:00.', 'Le magasin ouvre à 9 h.', 'en', 'fr').verdicts, ['AGREES']);
  assert.deepEqual(run('The train leaves at 16:24.', 'Le train part à 16 h 42.', 'en', 'fr').verdicts, ['DIFFERS']);
});

test('names are compared in a normal table, but not in one of more than 500 rows', () => {
  // Names shared by both pages show that two values were really swapped. Reading them takes too long on huge tables.
  const name = (i: number): string => ['Zu', 'Ka', 'Mo', 'Ri', 'Te', 'Lo', 'Vi', 'Na', 'Be', 'So'].map((x, k) => (Math.floor(i / 10 ** k) % 10 === k % 10 ? x : x.split('').reverse().join('').toLowerCase())).join('') + String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26), 97 + ((i * 7) % 26));
  const rows = (n: number, swap: boolean): string =>
    Array.from({ length: n }, (_, i) => `| ${name(i)[0]!.toUpperCase()}${name(i).slice(1)} | ${1000 + (swap && i === 10 ? 20 : swap && i === 20 ? 10 : i)} |`).join('\n');
  assert.equal(run(rows(60, false), rows(60, true), 'en', 'de').fixes.length, 2);
  const big = run(rows(520, false), rows(520, true), 'en', 'de');
  assert.deepEqual(big.fixes, []);
  assert.equal(big.verdicts.filter((v) => v !== 'AGREES').length, 2);
});
