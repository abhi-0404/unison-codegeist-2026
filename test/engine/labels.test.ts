import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair, fixFor } from '../../src/engine/check';
import { matchLines, wordLevel } from '../../src/engine/labels';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';

/* Values that trade places between lines, read by the names of the lines. All pages are invented. */

function run(source: string, target: string, lang: Lang) {
  const a = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  const all = a.result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
  const fixes = a.result.findings.flatMap((f) => {
    const fix = fixFor(f, a.target, { lang });
    return fix === undefined ? [] : [`${a.target.blocks[f.target!.blockIndex]!.text}: ${fix.oldText} > ${fix.newText}`];
  });
  return { all, fixes, verdicts: a.result.findings.map((f) => f.verdict) };
}

const list = (...lines: string[]): string => lines.map((l) => `- ${l}`).join('\n');
const table = (...rows: string[]): string => rows.map((r) => `| ${r} |`).join('\n');

interface Case {
  name: string;
  lang: Lang;
  source: string;
  target: string;
  verdicts: string[];
  fixes?: string[];
}

const A = 'AGREES';
const D = 'DIFFERS';
const C = 'CANNOT TELL';

const CASES: Case[] = [
  // ---------- the names stand where they stood: the values were really swapped ----------
  {
    name: 'fr table, both names in place',
    lang: 'fr',
    source: table('Taxi | €40', 'Hotel | €150'),
    target: table('Taxi | 150 €', 'Hôtel | 40 €'),
    verdicts: [D, D],
    fixes: ['Taxi | 150 €: 150 € > 40 €', 'Hôtel | 40 €: 40 € > 150 €'],
  },
  {
    name: 'de list, both names in place',
    lang: 'de',
    source: list('Standard: 30 days', 'Premium: 60 days'),
    target: list('Standard: 60 Tage', 'Premium: 30 Tage'),
    verdicts: [D, D],
    fixes: ['Standard: 60 Tage: 60 Tage > 30 Tage', 'Premium: 30 Tage: 30 Tage > 60 Tage'],
  },
  {
    name: 'es list, strong cognates in place',
    lang: 'es',
    source: list('France: 30 days', 'Europe: 60 days'),
    target: list('Francia: 60 días', 'Europa: 30 días'),
    verdicts: [D, D],
    fixes: ['Francia: 60 días: 60 días > 30 días', 'Europa: 30 días: 30 días > 60 días'],
  },
  {
    name: 'fr, one exact name in place settles a swap of two',
    lang: 'fr',
    source: list('Taxi: €40', 'Meals: €28'),
    target: list('Taxi : 28 €', 'Repas : 40 €'),
    verdicts: [D, D],
    fixes: ['Taxi : 28 €: 28 € > 40 €', 'Repas : 40 €: 40 € > 28 €'],
  },
  {
    name: 'de, plan letters in place',
    lang: 'de',
    source: list('Plan A: 10 days', 'Plan B: 20 days'),
    target: list('Tarif A: 20 Tage', 'Tarif B: 10 Tage'),
    verdicts: [D, D],
    fixes: ['Tarif A: 20 Tage: 20 Tage > 10 Tage', 'Tarif B: 10 Tage: 10 Tage > 20 Tage'],
  },
  {
    name: 'es, Niger and Nigeria in place: the exact name beats the look-alike',
    lang: 'es',
    source: list('Niger: 10 days', 'Nigeria: 20 days'),
    target: list('Niger: 20 días', 'Nigeria: 10 días'),
    verdicts: [D, D],
    fixes: ['Niger: 20 días: 20 días > 10 días', 'Nigeria: 10 días: 10 días > 20 días'],
  },
  // ---------- the names moved: compare along the names ----------
  {
    name: 'fr list sorted again: two names moved, the third line follows',
    lang: 'fr',
    source: list('Germany: 30 days', 'France: 25 days', 'Europe: 22 days'),
    target: list('Europe : 22 jours', 'Allemagne : 30 jours', 'France : 25 jours'),
    verdicts: [A, A, A],
    fixes: [],
  },
  {
    name: 'de table sorted again, three exact names',
    lang: 'de',
    source: table('Taxi | €40', 'Hotel | €150', 'Parking | €28'),
    target: table('Hotel | 150 €', 'Parking | 28 €', 'Taxi | 40 €'),
    verdicts: [A, A, A],
    fixes: [],
  },
  {
    name: 'es list sorted again, strong cognates on both lines',
    lang: 'es',
    source: list('France: 30 days', 'Europe: 60 days'),
    target: list('Europa: 60 días', 'Francia: 30 días'),
    verdicts: [A, A],
    fixes: [],
  },
  {
    name: 'fr sorted again and one moved value changed: the fix goes to the matched line',
    lang: 'fr',
    source: table('Taxi | €40', 'Hotel | €150'),
    target: table('Hôtel | 150 €', 'Taxi | 45 €'),
    verdicts: [D, A],
    fixes: ['Taxi | 45 €: 45 € > 40 €'],
  },
  {
    name: 'de sorted again with a changed value that is nowhere else',
    lang: 'de',
    source: list('Basic: 30 days', 'Premium: 25 days', 'Standard: 22 days'),
    target: list('Basic: 30 Tage', 'Standard: 23 Tage', 'Premium: 25 Tage'),
    verdicts: [A, A, D],
    fixes: ['Standard: 23 Tage: 23 Tage > 22 Tage'],
  },
  {
    name: 'fr money list with two currencies, all names known',
    lang: 'fr',
    source: list('Taxi: €40', 'Hotel: $150', 'Parking: €28'),
    target: list('Taxi : 40 €', 'Parking : 28 €', 'Hôtel : 150 $'),
    verdicts: [A, A, A],
    fixes: [],
  },
  {
    name: 'de list sorted again, strong cognates on both lines',
    lang: 'de',
    source: list('Canada: 10 days', 'Europe: 20 days'),
    target: list('Europa: 20 Tage', 'Kanada: 10 Tage'),
    verdicts: [A, A],
    fixes: [],
  },
  {
    name: 'fr names in place give back the fix that a value found on another line had taken away',
    lang: 'fr',
    source: list('Taxi: €10', 'Hotel: €20'),
    target: list('Taxi : 20 €', 'Hôtel : 35 €'),
    verdicts: [D, D],
    fixes: ['Taxi : 20 €: 20 € > 10 €', 'Hôtel : 35 €: 35 € > 20 €'],
  },
  // ---------- no clear evidence: CANNOT TELL, no fix ----------
  {
    name: 'es one exact name is not enough to move a swap of two',
    lang: 'es',
    source: list('Taxi: €40', 'Meals: €28'),
    target: list('Comidas: 28 €', 'Taxi: 40 €'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'es ordinary words in small letters are not names, even when they are the same',
    lang: 'es',
    source: list('the alpha: 10 days', 'the bravo: 20 days'),
    target: list('el bravo: 20 días', 'el alpha: 10 días'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'fr one exact name among three is not enough to move lines',
    lang: 'fr',
    source: list('Germany: 30 days', 'France: 25 days', 'Spain: 22 days'),
    target: list('Allemagne : 30 jours', 'Espagne : 22 jours', 'France : 25 jours'),
    verdicts: [A, C, C],
    fixes: [],
  },
  {
    name: 'de a word the translator used for another line does not move lines',
    lang: 'de',
    source: list('Helpline: 8 days', 'Support: 5 days'),
    target: list('Support: 5 Tage', 'Kundendienst: 8 Tage'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'de country names that share too little',
    lang: 'de',
    source: list('Germany: 30 days', 'Spain: 25 days'),
    target: list('Spanien: 25 Tage', 'Deutschland: 30 Tage'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'fr false friend Travel and Travail',
    lang: 'fr',
    source: list('Travel: 10 days', 'Work: 20 days'),
    target: list('Travail : 20 jours', 'Déplacements : 10 jours'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'fr false friend Car',
    lang: 'fr',
    source: list('Car: €40', 'Bus: €28'),
    target: list('Car : 28 €', 'Voiture : 40 €'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'de false friend Gift',
    lang: 'de',
    source: list('Gift: €40', 'Meal: €28'),
    target: list('Gift: 28 €', 'Geschenk: 40 €'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'fr near miss Contact and Contract',
    lang: 'fr',
    source: list('Contact: 10 days', 'Notice: 20 days'),
    target: list('Contrat : 20 jours', 'Préavis : 10 jours'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'es one cognate alone is not enough',
    lang: 'es',
    source: list('France: 25 days', 'Spain: 22 days'),
    target: list('España: 22 días', 'Francia: 25 días'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'de conflicting evidence: two names point at one line',
    lang: 'de',
    source: list('Taxi Hotel: 10 days', 'Parking: 20 days'),
    target: list('Taxi: 20 Tage', 'Hotel: 10 Tage'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'de the same name on both lines: the zone numbers in place show that the values were swapped',
    lang: 'de',
    source: list('Zone 1 parking: 10 days', 'Zone 2 parking: 20 days'),
    target: list('Zone 1 Parking: 20 Tage', 'Zone 2 Parking: 10 Tage'),
    verdicts: [A, D, A, D],
    // Reported, but not fixed: a number in place may have been counted again after a re-sort.
    fixes: [],
  },
  {
    name: 'de long sentences name nothing, even with a shared word',
    lang: 'de',
    source: list('Refunds for any order take at most 14 days.', 'Access to the app stays open for 30 days.'),
    target: list('Erstattungen für jede Bestellung in der App dauern höchstens 30 Tage.', 'Der Zugang bleibt danach noch ganze 14 Tage offen.'),
    verdicts: [C, C],
    fixes: [],
  },
  {
    name: 'fr a list in no order was not sorted again: the named line keeps its fix, the others get none',
    lang: 'fr',
    source: list('Taxi: 10 days', 'Meals: 20 days', 'Rail: 30 days'),
    target: list('Taxi : 20 jours', 'Repas : 30 jours', 'Train : 10 jours'),
    verdicts: [D, D, D],
    fixes: ['Taxi : 20 jours: 20 jours > 10 jours'],
  },
  {
    name: 'fr one moved name among three does not move the others',
    lang: 'fr',
    source: list('Taxi: 10 days', 'Meals: 20 days', 'Rail: 30 days'),
    target: list('Repas : 20 jours', 'Train : 30 jours', 'Taxi : 10 jours'),
    verdicts: [C, C, C],
    fixes: [],
  },
  {
    name: 'es two lines with more values than names stay together',
    lang: 'es',
    source: table('Taxi | 10 days | 20 days', 'Hotel | 30 days | 40 days'),
    target: table('Hotel | 30 días | 40 días', 'Taxi | 10 días | 20 días'),
    verdicts: [A, A, A, A],
    fixes: [],
  },
];

for (const c of CASES) {
  test(c.name, () => {
    const r = run(c.source, c.target, c.lang);
    assert.deepEqual(r.verdicts, c.verdicts, r.all.join('; '));
    assert.deepEqual(r.fixes, c.fixes ?? [], r.all.join('; '));
  });
}

test('word levels: the same word, strong cognates, weak likeness, nothing', () => {
  for (const [a, b] of [['taxi', 'taxi'], ['hr-1', 'hr-1']]) assert.equal(wordLevel(a!, b!), 3, `${a} ${b}`);
  for (const [a, b] of [['france', 'francia'], ['europe', 'europa'], ['canada', 'kanada'], ['basic', 'basis']]) assert.equal(wordLevel(a!, b!), 2, `${a} ${b}`);
  for (const [a, b] of [['travel', 'travail'], ['contact', 'contract'], ['library', 'librairie'], ['personal', 'personnel'], ['italy', 'italien']]) {
    assert.equal(wordLevel(a!, b!), 1, `${a} ${b}`);
  }
  for (const [a, b] of [['germany', 'deutschland'], ['taxi', 'taxe'], ['hostel', 'hotel'], ['a320', 'a321']]) assert.ok(wordLevel(a!, b!) < 2, `${a} ${b}`);
});

test('a line with evidence only from lines that did not trade places is not decided by elimination', () => {
  // Lines 0 and 1 carry exact names and did not move; line 2 is the only one in question.
  const match = matchLines([['alpha'], ['bravo'], ['charlie']], [['alpha'], ['bravo'], ['delta']], [2]);
  assert.equal(match.has(2), false);
});

test('a moved name is returned only with the whole cycle', () => {
  const match = matchLines([['alpha'], ['meals'], ['rail']], [['meals2'], ['train'], ['alpha']], [0, 1, 2]);
  assert.equal(match.size, 0);
});

test('400 rows sorted again are read in reasonable time', () => {
  const rows = Array.from({ length: 400 }, (_, i) => ({ name: `Plan P${i} support`, days: i + 1 }));
  const source = table(...rows.map((r) => `${r.name} | ${r.days} days`));
  const target = table(...[...rows].reverse().map((r) => `${r.name} | ${r.days} Tage`));
  const t0 = performance.now();
  const r = run(source, target, 'de');
  const took = performance.now() - t0;
  assert.equal(r.verdicts.length >= 400, true);
  assert.ok(r.verdicts.every((v) => v === 'AGREES'), r.all.filter((x) => !x.startsWith('AGREES')).slice(0, 5).join('; '));
  assert.ok(took < 8000, `${Math.round(took)} ms`);
});
