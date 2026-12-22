import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair, fixFor } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';

/* Findings of the review of the cycle 1 fixes. The sentences are invented. */

function run(source: string, target: string, lang: Lang, from: Lang = 'en') {
  const a = checkPair(page(source), page(target), { lang: from }, { lang });
  const all = a.result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
  const fixes = a.result.findings.flatMap((f) => {
    const fix = fixFor(f, a.target, { lang });
    return fix === undefined ? [] : [`${fix.oldText} > ${fix.newText}`];
  });
  return { all, fixes, verdicts: a.result.findings.map((f) => f.verdict) };
}

const list = (...lines: string[]): string => lines.map((l) => `- ${l}`).join('\n');

const noFix = (source: string, target: string, lang: Lang): void => {
  const r = run(source, target, lang);
  assert.ok(r.all.length > 0, `no facts: ${source}`);
  assert.deepEqual(r.fixes, [], `${target}: ${r.all.join('; ')}`);
};

// ---------- 1: a re-sorted list with mixed units or currencies ----------

test('a re-sorted list with days and months offers no fix', () => {
  noFix(
    list('Trial: 14 days', 'Contract: 12 months', 'Refund: 30 days', 'Notice: 60 days'),
    list('Test: 14 Tage', 'Erstattung: 30 Tage', 'Kündigung: 60 Tage', 'Vertrag: 12 Monate'),
    'de',
  );
});

test('a re-sorted list with one length in hours or months among days offers no fix', () => {
  for (const [odd, translated] of [
    ['24 hours', '24 Stunden'],
    ['2 months', '2 Monate'],
  ] as const) {
    noFix(
      list('Trial: 14 days', `Contract: ${odd}`, 'Refund: 30 days', 'Notice: 60 days'),
      list('Test: 14 Tage', 'Erstattung: 30 Tage', 'Kündigung: 60 Tage', `Vertrag: ${translated}`),
      'de',
    );
  }
});

test('a re-sorted money list with two currencies offers no fix', () => {
  noFix(
    list('Taxi: €40', 'Hotel: $150', 'Meals: €28', 'Rail: €90'),
    list('Taxi: 40 €', 'Repas: 28 €', 'Train: 90 €', 'Hôtel: 150 $'),
    'fr',
  );
});

test('a plain changed value and a duplicated value keep their fix', () => {
  const plain = run(list('Trial: 14 days', 'Contract: 12 months', 'Refund: 30 days'), list('Test: 14 Tage', 'Vertrag: 12 Monate', 'Erstattung: 31 Tage'), 'de');
  assert.deepEqual(plain.fixes, ['31 Tage > 30 Tage'], plain.all.join('; '));
  const twice = run(list('Germany: 30 days', 'France: 25 days'), list('Deutschland: 30 Tage', 'Frankreich: 30 Tage'), 'de');
  assert.deepEqual(twice.fixes, ['30 Tage > 25 Tage'], twice.all.join('; '));
});

// ---------- 2: square and cube units ----------

test('square and cube units written as words or plain digits agree', () => {
  for (const [source, target, lang] of [
    ['The room has 40 m² of space.', 'La salle fait 40 mètres carrés.', 'fr'],
    ['The room has 40 m² of space.', 'La sala tiene 40 metros cuadrados.', 'es'],
    ['The room has 40 m² of space.', 'La sala tiene 40 m2 de espacio.', 'es'],
    ['The tank holds 3 m³.', 'El tanque contiene 3 metros cúbicos.', 'es'],
  ] as const) {
    assert.deepEqual(run(source, target, lang).verdicts, ['AGREES'], target);
  }
  for (const [source, target] of [
    ['The room has 40 m² of space.', 'Der Raum hat 40 m Platz.'],
    ['The tank holds 3 m³.', 'Der Tank fasst 3 m² Wasser.'],
  ] as const) {
    assert.deepEqual(run(source, target, 'de').verdicts, ['CANNOT TELL'], target);
  }
});

// ---------- 3: quarters ----------

test('the German genitive and the hyphenated English quarter are read', () => {
  for (const [source, target] of [
    ['Results of the first quarter are out.', 'Die Ergebnisse des ersten Quartals sind da.'],
    ['Results of the first quarter are out.', 'Die Ergebnisse des ersten Quartales sind da.'],
    ['First-quarter results are out.', 'Die Ergebnisse des ersten Quartals sind da.'],
  ] as const) {
    assert.deepEqual(run(source, target, 'de').verdicts, ['AGREES'], `${source} | ${target}`);
  }
});

// ---------- 4 and 5: number words after a million ----------

test('number words after a million are not read on their own', () => {
  for (const [lang, target] of [
    ['fr', 'Nous touchons un million deux cent mille personnes.'],
    ['de', 'Wir erreichen eine Million zweihunderttausend Menschen.'],
    ['es', 'Llegamos a un millón quinientos mil personas.'],
  ] as const) {
    for (const value of ['200,000', '500,000', '1,000,000', '1,200,000', '1,500,000']) {
      const r = run(`We reach ${value} people.`, target, lang);
      assert.ok(!r.verdicts.includes('AGREES'), `${value} | ${target}: ${r.all.join('; ')}`);
      assert.deepEqual(r.fixes, [], `${value} | ${target}: ${r.all.join('; ')}`);
    }
  }
});

test('one billion against mil millones agrees', () => {
  const r = run('We spend one billion.', 'Gastamos mil millones.', 'es');
  assert.deepEqual(r.verdicts, ['AGREES'], r.all.join('; '));
});

// ---------- 6: o'clock in the evening, said anywhere in the block ----------

test("o'clock with an evening word anywhere in the block is CANNOT TELL against a morning time", () => {
  for (const [source, target, lang] of [
    ["In the evening we open at 9 o'clock.", 'Wir öffnen um 9 Uhr.', 'de'],
    ["We open at 9 o'clock tonight.", 'Wir öffnen um 9 Uhr.', 'de'],
    ["We open at nine o'clock every night.", 'Wir öffnen um 9 Uhr.', 'de'],
    ["This afternoon the desk closes at 3 o'clock.", 'El mostrador cierra a las 3 horas.', 'es'],
    ["We open at 9 o'clock in the evening.", 'Wir öffnen um 9 Uhr.', 'de'],
  ] as const) {
    const r = run(source, target, lang);
    assert.deepEqual(r.verdicts, ['CANNOT TELL'], `${source} | ${target}: ${r.all.join('; ')}`);
    assert.deepEqual(r.fixes, [], source);
  }
  const back = run('Wir öffnen um 9 Uhr.', "In the evening we open at 9 o'clock.", 'en', 'de');
  assert.deepEqual(back.verdicts, ['CANNOT TELL'], back.all.join('; '));
});

test("o'clock with its own part of the day is still trusted", () => {
  assert.deepEqual(run("We open at 9 o'clock in the morning, not in the evening.", 'Wir öffnen um 9 Uhr, nicht abends.', 'de').verdicts, ['AGREES']);
  assert.deepEqual(run("In the evening we open at 9 o'clock.", 'Abends öffnen wir um 21 Uhr.', 'de').verdicts, ['CANNOT TELL']);
  assert.deepEqual(run("We open at 9 o'clock in the evening.", 'Abrimos a las 21 horas.', 'es').verdicts, ['AGREES']);
});
