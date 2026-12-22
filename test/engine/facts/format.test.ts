import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Fact, Lang } from '../../../src/engine/types';
import { extractFacts, formatLike } from '../../../src/engine/facts/index';
import { block, loc } from './helpers';

const NNBSP = '\u202f';

function first(lang: Lang, text: string): Fact {
  const f = extractFacts(block(text), loc(lang))[0];
  assert.ok(f, `no fact in ${JSON.stringify(text)}`);
  return f;
}

/** [source language, source text, target language, old target text, expected replacement] */
type Row = [Lang, string, Lang, string, string | undefined];

const ROWS: Row[] = [
  // durations: the unit word of the old quote is kept where it converts exactly
  ['en', '30 days', 'de', '14 Tage', '30 Tage'],
  ['en', '14 days', 'de', '1 Woche', '2 Wochen'],
  ['en', '14 days', 'de', 'zwei Wochen', 'zwei Wochen'],
  ['en', '21 days', 'de', 'zwei Wochen', 'drei Wochen'],
  ['en', '15 days', 'de', 'zwei Wochen', 'fünfzehn Tage'],
  ['en', '5 days', 'de', 'acht Tage', 'fünf Tage'],
  ['en', '8 days', 'de', 'acht Tage', '8 Tage'],
  ['en', '8 days', 'fr', 'huit jours', '8 jours'],
  ['en', '3 months', 'es', '2 meses', '3 meses'],
  ['en', '1 month', 'es', '2 meses', '1 mes'],
  ['en', '1 day', 'fr', '3 jours', '1 jour'],
  ['en', '1 day', 'fr', 'trois jours', 'un jour'],
  ['en', '2 weeks', 'es', '1 semana', '2 semanas'],
  ['en', '90 minutes', 'de', '1 Stunde', '90 Minuten'],
  ['en', '3 working days', 'de', '5 Werktage', '3 Werktage'],
  ['en', '3 working days', 'fr', '5 jours ouvrés', '3 jours ouvrés'],
  ['en', '3 working days', 'es', '5 días hábiles', '3 días hábiles'],
  ['en', '30 days', 'de', 'eine 14-tägige Frist', '30-tägige'],
  // numbers, money, percent keep the style of the old quote
  ['en', '€1,250.50', 'de', '1.350,50 €', '1.250,50 €'],
  ['en', '€1,250.50', 'fr', '1 350,50 €', '1 250,50 €'],
  ['en', '€1,250.50', 'fr', `1${NNBSP}350,50 €`, `1${NNBSP}250,50 €`],
  ['en', '€1,250.50', 'es', '1.350,50 €', '1.250,50 €'],
  ['en', '€1,250.50', 'es', 'EUR 1.350,50', 'EUR 1.250,50'],
  ['en', '1,000', 'de', '2.000', '1.000'],
  ['en', '12,000', 'es', '2.000', '12.000'],
  ['en', '2.5%', 'fr', '25 %', '2,5 %'],
  ['en', '2.5%', 'de', '25%', '2,5%'],
  ['en', '10 percent', 'de', '5 Prozent', '10 Prozent'],
  ['en', '45 euros', 'es', 'cincuenta euros', 'cuarenta y cinco euros'],
  ['en', '€45', 'de', '54 €', '45 €'],
  ['en', '$50', 'fr', '40 $', '50 $'],
  // dates keep the written style
  ['en', '3 April 2026', 'de', '5. April 2026', '3. April 2026'],
  ['en', '3 April 2026', 'de', '05.04.2026', '03.04.2026'],
  ['en', '3 April 2026', 'fr', '1er mai 2026', '3 avril 2026'],
  ['en', '1 April 2026', 'fr', '3 mai 2026', '1er avril 2026'],
  ['en', '3 April 2026', 'es', '5 de mayo de 2026', '3 de abril de 2026'],
  ['en', '3 April 2026', 'de', '2026-05-05', '2026-04-03'],
  ['en', '2026-04-03', 'de', '5. Mai 2026', '3. April 2026'],
  // times
  ['en', '5:30 pm', 'de', '16:30 Uhr', '17:30 Uhr'],
  ['en', '9:00 am', 'fr', '10:30', '09:00'],
  // A fr or es time written with h reads as a length of time without its preposition, so it is left alone.
  ['en', '9:00 am', 'fr', '10 h 30', undefined],
  ['en', '17:30', 'es', '16:30 h', '17:30 h'],
  ['en', '5:30 pm', 'en', '4:30 pm', '5:30 pm'],
  // codes, urls, emails
  ['en', 'HR-204', 'es', 'HR-240', 'HR-204'],
  ['en', 'help@example.com', 'de', 'hilfe@example.com', 'help@example.com'],
  // unsafe: different type or unit
  ['en', '30 days', 'es', 'un mes', undefined],
  ['en', '€45', 'de', '45 %', undefined],
  ['en', '€45', 'de', '45 $', undefined],
  ['en', '30 days', 'de', '5 Werktage', undefined],
  // a number word repeated in digits keeps its style
  ['en', '14 days', 'en', 'thirty (30) days', 'fourteen (14) days'],
  ['en', '14 days', 'en', 'Thirty (30) days', 'Fourteen (14) days'],
  ['en', '14 days', 'de', 'dreißig (30) Tage', 'vierzehn (14) Tage'],
];

for (const [sl, st, tl, tt, want] of ROWS) {
  test(`formatLike ${st} over ${JSON.stringify(tt)} (${tl})`, () => {
    const got = formatLike(first(sl, st), first(tl, tt), loc(tl));
    assert.equal(got, want);
  });
}

// ---------- round trip ----------

const SOURCES = [
  '30 days', '2 weeks', '1 week', '1 day', '3 months', '1 year', '90 minutes', '24 hours', '3 working days',
  '€1,250.50', '€45', '$50', '45 EUR', '1,000', '12,500', '0.5', '2.5%', '10 percent', '15%',
  '3 April 2026', '1 January 2026', '2026-04-03', '29 February 2028', 'April 2026',
  '5:30 pm', '9:00 am', '17:30', '12 pm', 'HR-204', 'help@example.com',
];

const TARGETS: Record<Lang, string[]> = {
  en: ['14 days', '1 week', '€5', '4,000', '3%', '5 May 2026', '4:30 pm'],
  de: [
    '14 Tage', '1 Woche', 'zwei Wochen', 'acht Tage', 'ein Monat', '3 Monate', 'ein Jahr', '60 Minuten', '5 Werktage', 'eine 14-tägige Frist',
    '1.350,50 €', '45 Euro', '50 $', '2.000', '2000', '0,5', '25 %', '25%', 'fünf Prozent',
    '5. Mai 2026', '05.05.2026', '5. Mai', 'März 2026', '2026-05-05',
    '16:30 Uhr', '9 Uhr', '09.30 Uhr', 'HR-240', 'hilfe@example.com',
  ],
  fr: [
    '14 jours', '1 semaine', 'quinze jours', 'huit jours', 'un mois', '3 mois', 'un an', '1 h 15', '5 jours ouvrés', 'trois jours',
    '1 350,50 €', '45 euros', '50 $', `2${NNBSP}000`, '2000', '0,5', '25 %', 'dix pour cent',
    '1er mai 2026', '5 mai 2026', '05/05/2026', 'mai 2026',
    '16 h 30', '16h30', '9 h', 'HR-240', 'aide@example.com',
  ],
  es: [
    '14 días', '1 semana', 'quince días', 'ocho días', 'un mes', '3 meses', 'un año', '60 minutos', '5 días hábiles', 'tres días',
    '1.350,50 €', '45 euros', '50 $', 'dos mil euros', '2.000', '2000', '0,5', '25 %', 'diez por ciento',
    '5 de mayo de 2026', '05/05/2026', 'mayo de 2026', '5 mayo 2026',
    '16:30 h', '9 h', '4:30 pm', 'HR-240', 'ayuda@example.com',
  ],
};

test('formatLike round trip: the result extracts to the same type, value and unit', () => {
  let made = 0;
  const bad: string[] = [];
  for (const tl of ['en', 'de', 'fr', 'es'] as const) {
    const target = loc(tl);
    for (const st of SOURCES) {
      const src = first('en', st);
      if (src.ambiguous) continue;
      for (const tt of TARGETS[tl]) {
        const old = extractFacts(block(tt), target)[0];
        if (old === undefined || old.type !== src.type || old.unit !== src.unit) continue;
        const text = formatLike(src, old, target);
        if (text === undefined) continue;
        made++;
        const back = extractFacts(block(text), target);
        const hit = back.find((f) => f.type === src.type && f.value === src.value && f.unit === src.unit && f.ambiguous === undefined);
        if (hit === undefined || back.length !== 1) {
          bad.push(`${st} over ${tt} gave ${JSON.stringify(text)} which reads as ${JSON.stringify(back.map((f) => `${f.type}:${f.value}/${f.unit ?? ''}`))}`);
        }
      }
    }
  }
  assert.ok(made > 150, `only ${made} replacements were made`);
  assert.deepEqual(bad, []);
});

test('formatLike refuses different types and ambiguous facts', () => {
  const money = first('en', '€45');
  const pct = first('de', '45 %');
  assert.equal(formatLike(money, pct, loc('de')), undefined);
  const amb = first('en', '1.000 files');
  assert.equal(formatLike(amb, first('de', '2.000 Dateien'), loc('de')), undefined);
});
