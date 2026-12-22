/**
 * Cross-language matrix on the real extractor: every ordered language pair, several fact types, many values.
 * The values and sentences are written here, not taken from the benchmark. Four promises are checked:
 *  1. the same fact in two languages always AGREES,
 *  2. a changed value never AGREES and is always flagged,
 *  3. swapping source and target gives the mirrored verdict,
 *  4. when a fix is offered, applying it makes the pair agree and touches nothing else.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPair, fixFor } from '../../src/engine/check';
import { extractFacts } from '../../src/engine/facts/index';
import { applyFix } from '../../src/engine/fix';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, Lang, Verdict } from '../../src/engine/types';
import { doc, h, p, ul } from './helpers';

const LANGS: Lang[] = ['en', 'de', 'fr', 'es'];
const PAIRS = LANGS.flatMap((a) => LANGS.filter((b) => b !== a).map((b) => [a, b] as const));
type Say = Record<Lang, (v: string) => string>;

const NBSP = '\u00a0';
/** 1234567.5 written the way each language writes it. */
function num(lang: Lang, v: string): string {
  const [int = '', frac] = v.split('.');
  const group = { en: ',', de: '.', fr: NBSP, es: '.' }[lang];
  // Spanish does not group four-digit numbers.
  const grouped = lang === 'es' && int.length === 4 ? int : int.replace(/\B(?=(\d{3})+$)/g, group);
  return frac === undefined ? grouped : grouped + (lang === 'en' ? '.' : ',') + frac;
}

const MONTHS: Record<Lang, string[]> = {
  en: 'January February March April May June July August September October November December'.split(' '),
  de: 'Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split(' '),
  fr: 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' '),
  es: 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '),
};
const day = (lang: Lang, iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const name = MONTHS[lang][m - 1];
  return { en: `${name} ${d}, ${y}`, de: `${d}. ${name} ${y}`, fr: `${d === 1 ? '1er' : d} ${name} ${y}`, es: `${d} de ${name} de ${y}` }[lang];
};

const TYPES: { name: string; say: Say; values: string[] }[] = [
  {
    name: 'days',
    values: ['2', '3', '5', '7', '10', '14', '21', '28', '30', '45', '60', '90', '120', '180', '365'],
    say: {
      en: (v) => `You have ${v} days to appeal a decision.`,
      de: (v) => `Sie haben ${v} Tage Zeit, um Einspruch einzulegen.`,
      fr: (v) => `Vous disposez de ${v} jours pour contester une décision.`,
      es: (v) => `Dispone de ${v} días para recurrir una decisión.`,
    },
  },
  {
    name: 'months',
    values: ['2', '3', '4', '6', '9', '12', '18', '24', '36'],
    say: {
      en: (v) => `The probation period lasts ${v} months.`,
      de: (v) => `Die Probezeit dauert ${v} Monate.`,
      fr: (v) => `La période d'essai dure ${v} mois.`,
      es: (v) => `El período de prueba dura ${v} meses.`,
    },
  },
  {
    name: 'hours',
    values: ['2', '4', '8', '12', '24', '36', '48', '72'],
    say: {
      en: (v) => `Report an accident within ${v} hours.`,
      de: (v) => `Melden Sie einen Unfall innerhalb von ${v} Stunden.`,
      fr: (v) => `Signalez un accident dans un délai de ${v} heures.`,
      es: (v) => `Comunique un accidente en un plazo de ${v} horas.`,
    },
  },
  {
    name: 'money',
    values: ['12', '45', '120', '210', '999', '2500', '12500', '1250.50', '18.75', '104999.99', '1250000'],
    say: {
      en: (v) => `The hotel limit is €${num('en', v)} per booking.`,
      de: (v) => `Die Hotelgrenze liegt bei ${num('de', v)} € pro Buchung.`,
      fr: (v) => `Le plafond d'hôtel est de ${num('fr', v)}${NBSP}€ par réservation.`,
      es: (v) => `El límite de hotel es de ${num('es', v)} € por reserva.`,
    },
  },
  {
    name: 'percent',
    values: ['2', '2.5', '5', '7.25', '10', '19', '33.3', '50', '80', '99.9'],
    say: {
      en: (v) => `Late claims are reduced by ${num('en', v)}%.`,
      de: (v) => `Verspätete Anträge werden um ${num('de', v)} % gekürzt.`,
      fr: (v) => `Les demandes tardives sont réduites de ${num('fr', v)}${NBSP}%.`,
      es: (v) => `Las solicitudes tardías se reducen un ${num('es', v)} %.`,
    },
  },
  {
    name: 'date',
    values: ['2026-01-01', '2026-02-28', '2028-02-29', '2026-03-31', '2026-05-04', '2026-08-12', '2026-10-25', '2026-12-31', '2027-01-15', '2027-07-09'],
    say: {
      en: (v) => `The policy applies from ${day('en', v)}.`,
      de: (v) => `Die Richtlinie gilt ab dem ${day('de', v)}.`,
      fr: (v) => `La politique s'applique à partir du ${day('fr', v)}.`,
      es: (v) => `La política se aplica a partir del ${day('es', v)}.`,
    },
  },
  {
    name: 'time',
    values: ['07:15', '08:30', '09:45', '12:30', '13:05', '16:40', '17:30', '18:45', '21:10', '23:59'],
    say: {
      en: (v) => `The office closes at ${v}.`,
      de: (v) => `Das Büro schließt um ${v} Uhr.`,
      fr: (v) => `Le bureau ferme à ${v.replace(':', ' h ')}.`,
      es: (v) => `La oficina cierra a las ${v}.`,
    },
  },
  {
    name: 'code',
    values: ['HR-204', 'HR-205', 'HR-240', 'FIN-12', 'IT-7001'],
    say: {
      en: (v) => `See policy ${v} for details.`,
      de: (v) => `Einzelheiten stehen in Richtlinie ${v}.`,
      fr: (v) => `Voir la politique ${v} pour les détails.`,
      es: (v) => `Consulte la política ${v} para más detalles.`,
    },
  },
];

const TITLE: Record<Lang, [string, string, string]> = {
  en: ['Employee handbook', 'Rules', 'Ask your manager first.'],
  de: ['Mitarbeiterhandbuch', 'Regeln', 'Fragen Sie zuerst Ihre Führungskraft.'],
  fr: ['Guide du collaborateur', 'Règles', "Demandez d'abord à votre responsable."],
  es: ['Manual del empleado', 'Normas', 'Pregunte primero a su responsable.'],
};
const page = (lang: Lang, body: string): AdfNode => doc(h(1, TITLE[lang][0]), h(2, TITLE[lang][1]), p(body), ul(TITLE[lang][2]));
const run = (a: Lang, sa: string, b: Lang, sb: string) => checkPair(page(a, sa), page(b, sb), { lang: a }, { lang: b });
const verdicts = (a: Lang, sa: string, b: Lang, sb: string): Verdict[] => run(a, sa, b, sb).result.findings.map((f) => f.verdict).sort();

for (const type of TYPES) {
  const bad = (list: string[]): string => `${list.length} wrong, first: ${list.slice(0, 5).join(' || ')}`;

  test(`matrix ${type.name}: the same value agrees in all 12 language directions`, () => {
    const wrong: string[] = [];
    for (const [a, b] of PAIRS) {
      for (const v of type.values) {
        const got = verdicts(a, type.say[a](v), b, type.say[b](v));
        if (got.join() !== 'AGREES') wrong.push(`${a}>${b} ${v}: ${got.join() || 'nothing found'}`);
      }
    }
    assert.equal(wrong.length, 0, bad(wrong));
  });

  test(`matrix ${type.name}: a changed value is always flagged and mirrors when the pages swap`, () => {
    const wrong: string[] = [];
    for (const [a, b] of PAIRS) {
      type.values.forEach((v, i) => {
        // The neighbour and a far value, so both small and large changes are seen.
        for (const step of [1, Math.floor(type.values.length / 2)]) {
          const w = type.values[(i + step) % type.values.length] as string;
          const got = verdicts(a, type.say[a](v), b, type.say[b](w));
          if (got.join() !== 'DIFFERS') wrong.push(`${a}>${b} ${v} against ${w}: ${got.join() || 'nothing found'}`);
          const back = verdicts(b, type.say[b](w), a, type.say[a](v));
          if (back.join() !== got.join()) wrong.push(`${a}>${b} ${v} against ${w}: ${got.join()} but swapped ${back.join()}`);
        }
      });
    }
    assert.equal(wrong.length, 0, bad(wrong));
  });

  test(`matrix ${type.name}: an offered fix makes the pair agree and changes only that value`, () => {
    const wrong: string[] = [];
    let offered = 0;
    for (const [a, b] of PAIRS) {
      type.values.forEach((v, i) => {
        const w = type.values[(i + 1) % type.values.length] as string;
        const target = page(b, type.say[b](w));
        const before = checkPair(page(a, type.say[a](v)), target, { lang: a }, { lang: b });
        const finding = before.result.findings.find((f) => f.verdict === 'DIFFERS');
        const fix = finding && fixFor(finding, before.target, { lang: b });
        if (!fix) return;
        offered++;
        const fixed = applyFix(target, fix);
        const after = checkPair(page(a, type.say[a](v)), fixed, { lang: a }, { lang: b });
        const left = after.result.findings.map((f) => f.verdict).join();
        if (left !== 'AGREES') wrong.push(`${a}>${b} ${w} to ${v}: wrote "${fix.newText}", then ${left}`);
        const blocks = (n: AdfNode) => flatten(n).blocks.map((x) => x.text);
        const text = blocks(target);
        text[2] = text[2]!.replace(fix.oldText, fix.newText);
        if (blocks(fixed).join('\n') !== text.join('\n')) wrong.push(`${a}>${b} ${v}: other text changed`);
      });
    }
    assert.equal(wrong.length, 0, bad(wrong));
    if (type.name !== 'code' && type.name !== 'date') assert.ok(offered > 0, 'no fix was offered at all');
  });
}

// ---------- number words ----------

const EN1 = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN10 = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function en(n: number): string {
  if (n >= 1000) return `${en(Math.floor(n / 1000))} thousand${n % 1000 ? `${n % 1000 < 100 ? ' and' : ''} ${en(n % 1000)}` : ''}`;
  if (n >= 100) return `${EN1[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${en(n % 100)}` : ''}`;
  return n < 20 ? EN1[n]! : EN10[Math.floor(n / 10)]! + (n % 10 ? `-${EN1[n % 10]}` : '');
}
const DE1 = 'null ein zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn'.split(' ');
const DE10 = '_ _ zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig'.split(' ');
function de(n: number): string {
  if (n >= 1000) return `${de(Math.floor(n / 1000))}tausend${n % 1000 ? de(n % 1000) : ''}`;
  if (n >= 100) return `${DE1[Math.floor(n / 100)]}hundert${n % 100 ? de(n % 100) : ''}`;
  return n < 20 ? DE1[n]! : (n % 10 ? `${DE1[n % 10]}und` : '') + DE10[Math.floor(n / 10)]!;
}
const SPELLED = [...Array.from({ length: 98 }, (_, i) => i + 2), 101, 110, 112, 120, 121, 150, 199, 200, 250, 365, 400, 500, 730, 999, 1100, 1500, 2000, 2026, 3650, 5000, 9999, 12000, 25500, 100000, 250000]
  // "ein" as the last part needs "eins", which a number before a noun never has.
  .filter((n) => n % 100 !== 1);

for (const [lang, words, noun] of [['en', en, 'days'], ['de', de, 'Tage']] as const) {
  test(`number words in ${lang}: the spelled value is the digit value, or it is not claimed`, () => {
    const wrong: string[] = [];
    let read = 0;
    for (const n of SPELLED) {
      const text = lang === 'en' ? `You have ${words(n)} ${noun} left.` : `Sie haben ${words(n)} ${noun} Zeit.`;
      const block = flatten(doc(p(text))).blocks[0]!;
      const facts = extractFacts(block, { lang });
      // "acht Tage" is read as a week and keeps 8 as its literal value.
      if (facts.length === 1 && facts[0]!.type === 'duration' && (facts[0]!.literal ?? facts[0]!.value) === String(n)) read++;
      else if (facts.some((f) => f.ambiguous === undefined)) wrong.push(`${n} "${words(n)}": ${facts.map((f) => `${f.type} ${f.value} "${f.quote}"`).join(', ')}`);
    }
    assert.equal(wrong.length, 0, `${wrong.length} wrong, first: ${wrong.slice(0, 6).join(' || ')}`);
    assert.ok(read > SPELLED.length * 0.9, `only ${read} of ${SPELLED.length} read`);
  });
}

// ---------- phrases that mean a week or two weeks ----------

test('acht Tage, huit jours and ocho días: a week agrees, the literal count is CANNOT TELL, anything else differs', () => {
  const cases: [Lang, string, string, string][] = [
    ['de', 'acht', '7', '8'],
    ['fr', 'huit', '7', '8'],
    ['fr', 'quinze', '14', '15'],
    ['es', 'ocho', '7', '8'],
    ['es', 'quince', '14', '15'],
  ];
  const say = TYPES[0]!.say;
  for (const [lang, word, idiom, literal] of cases) {
    for (const [n, want] of [[idiom, 'AGREES'], [literal, 'CANNOT TELL'], ['30', 'DIFFERS']] as const) {
      assert.deepEqual(verdicts('en', say.en(n), lang, say[lang](word)), [want], `${n} days against ${word}`);
      assert.deepEqual(verdicts(lang, say[lang](word), 'en', say.en(n)), [want], `${word} against ${n} days`);
    }
    const { result, target } = run('en', say.en(literal), lang, say[lang](word));
    assert.equal(fixFor(result.findings[0]!, target, { lang }), undefined, 'no fix on a guess');
    assert.match(result.findings[0]!.reason ?? '', new RegExp(`can mean ${idiom} or ${literal} days`));
  }
});
