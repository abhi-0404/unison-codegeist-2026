import type { Lang } from '../types';
import type { Cand, NumStyle, UnitSpan } from './internal';
import { mkFact } from './internal';
import { foldWord, numberWords } from './numwords';
import { claim, isClaimed, wordBefore } from './scan';
import type { Mask } from './scan';

/**
 * Spelled-out lengths of time and counts that have no digits: a quarter of an hour, eine halbe Stunde,
 * un quart d'heure, media hora, an hour and a half, a fortnight, una quincena, 24 h/24, tercer trimestre.
 * Each reads the same in every language, so a page and its translation give the same fact.
 * They run before the plain number and unit readers, which would otherwise take the 'an hour' out of
 * 'a quarter of an hour' and report a length of 60 minutes.
 */

const NB = '\\u00a0\\u202f';
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const APOS = "['\\u2019]";

interface Phrase {
  re: RegExp;
  /** Length in minutes, or a function of the match. */
  minutes: number | ((m: RegExpExecArray, lang: Lang) => number | undefined);
  /** The unit of the result. Days for a fortnight. */
  unit?: 'minute' | 'day';
  /** Other readings of the phrase: a quincena is 14 or 15 days. The fact is then ambiguous. */
  also?: number[];
}

const rx = (src: string): RegExp => new RegExp(src, 'giu');

/** Value of a number word or digits in a phrase, with the articles that stand for one. */
function countOf(lang: Lang, raw: string): number | undefined {
  const w = raw.toLowerCase();
  if (/^\d{1,2}$/.test(w)) return Number(w);
  const map = numberWords(lang);
  const hit = map.get(w) ?? map.get(foldWord(w));
  if (hit !== undefined) return hit.value;
  if (lang === 'en' && (w === 'a' || w === 'an')) return 1;
  return undefined;
}

const HALF_PLUS = (lang: Lang) => (m: RegExpExecArray): number | undefined => {
  const n = countOf(lang, m[1] as string);
  return n === undefined || n < 1 || n > 24 ? undefined : n * 60 + 30;
};

const PHRASES: Record<Lang, Phrase[]> = {
  en: [
    { re: rx(`${B}(?:(?:a|one|the) )?quarter(?: of an |[- ])hour${E}`), minutes: 15 },
    { re: rx(`${B}(?:three|3)[- ]quarters of an hour${E}`), minutes: 45 },
    { re: rx(`${B}(?:(?:a|one) )?half(?: an |[- ])hour${E}`), minutes: 30 },
    { re: rx(`${B}(an|one|\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) (?:hours? and a half|and a half hours?)${E}`), minutes: HALF_PLUS('en') },
    { re: rx(`${B}(?:(?:a|one) )?fortnight${E}`), minutes: 14, unit: 'day' },
    { re: rx(`${B}(?:around|round)[- ]the[- ]clock${E}`), minutes: 1440 },
  ],
  de: [
    { re: rx(`${B}(?:(?:ein|eine|einer|einen|einem) )?(?:drei|3)viertelstunde${E}`), minutes: 45 },
    { re: rx(`${B}(?:(?:ein|eine|einer|einen|einem|der|die) )?viertelstunde${E}`), minutes: 15 },
    { re: rx(`${B}(?:(?:ein|eine|einer|einen|einem) )?halbe[nrs]? stunde${E}`), minutes: 30 },
    { re: rx(`${B}(?:anderthalb|eineinhalb) stunden?${E}`), minutes: 90 },
    { re: rx(`${B}rund[- ]um[- ]die[- ]uhr${E}`), minutes: 1440 },
    { re: rx(`${B}(zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)einhalb stunden${E}`), minutes: HALF_PLUS('de') },
  ],
  fr: [
    { re: rx(`${B}(?:(?:un|le) )?quart d${APOS}heure${E}`), minutes: 15 },
    { re: rx(`${B}(?:trois|3) quarts d${APOS}heure${E}`), minutes: 45 },
    { re: rx(`${B}(?:(?:une|la) )?demi[- ]heure${E}`), minutes: 30 },
    { re: rx(`${B}(une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|\\d{1,2}) heures? et demie?${E}`), minutes: HALF_PLUS('fr') },
  ],
  es: [
    { re: rx(`${B}(?:(?:un|el) )?cuarto de hora${E}`), minutes: 15 },
    { re: rx(`${B}(?:tres|3) cuartos de hora${E}`), minutes: 45 },
    { re: rx(`${B}(?:(?:una|la) )?media hora${E}`), minutes: 30 },
    { re: rx(`${B}(?:(?:una|la) )?quincena${E}`), minutes: 14, unit: 'day', also: [14, 15] },
    { re: rx(`${B}(una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|\\d{1,2}) horas? y media${E}`), minutes: HALF_PLUS('es') },
  ],
};

/**
 * Ordinal words before a quarter of the year: third quarter, tercer trimestre, troisieme trimestre, dritte Quartal.
 * In English a quarter is also a share ('the first quarter of attendees'), an hour and a round ('quarter-final').
 */
const QUARTER_ORDINALS: Partial<Record<Lang, RegExp>> = {
  en: rx(`${B}(first|second|third|fourth)[ -]quarter${E}(?![- ](?:hour|final))(?!-)(?! of (?!(?:(?:the|each|every) )?(?:\\d{4}|year|financial year|fiscal year)))`),
  de: rx(`${B}(erste|zweite|dritte|vierte)[nrms]? quartal(?:s|es)?${E}`),
  fr: rx(`${B}(premier|première|premiere|deuxième|deuxieme|second|seconde|troisième|troisieme|quatrième|quatrieme) trimestre${E}`),
  es: rx(`${B}(primer|primero|segundo|tercer|tercero|cuarto) trimestre${E}`),
};
const ORDINAL_VALUE: Record<string, number> = {
  first: 1, third: 3, fourth: 4,
  erste: 1, zweite: 2, dritte: 3, vierte: 4,
  premier: 1, première: 1, premiere: 1, deuxième: 2, deuxieme: 2, second: 2, seconde: 2, troisième: 3, troisieme: 3, quatrième: 4, quatrieme: 4,
  primer: 1, primero: 1, segundo: 2, tercer: 3, tercero: 3, cuarto: 4,
};

/** '24 h/24', '7 j/7', '6 j/7': a count of hours or days per day or week. The whole match is the count N, never the denominator. */
const ALWAYS = rx(`${B}(\\d{1,2})[ ${NB}]?([a-z]{1,2})[ ${NB}]?/[ ${NB}]?(\\d{1,2})${E}`);

/** '24/7': round the clock and every day. Two lengths, 24 hours and 7 days. A date is written with a year or after a date word. */
const ROUND_THE_CLOCK = rx(`${B}24[ ${NB}]?/[ ${NB}]?7(?![\\p{L}\\p{N}]|[/.\\-]\\d)`);
export const DATE_LEAD = new Set(['on', 'until', 'till', 'by', 'before', 'after', 'from', 'since', 'am', 'vom', 'bis', 'ab', 'den', 'zum', 'vor', 'nach', 'seit', 'le', 'du', 'au', 'depuis', 'avant', 'apr\u00e8s', 'apres', 'd\u00e8s', 'dès', 'el', 'del', 'al', 'hasta', 'desde', 'antes', 'despu\u00e9s', 'despues', 'dia', 'd\u00eda']);

function durationCand(text: string, start: number, end: number, value: number, unit: 'minute' | 'day', also?: number[]): Cand {
  const quote = text.slice(start, end);
  const num: NumStyle = { start, end, text: quote, kind: 'word', neg: false, decimals: 0 };
  const u: UnitSpan = { start, end, text: quote, key: unit === 'day' ? 'day' : 'minute', abbr: false, adj: false, hyphen: false };
  return {
    fact: mkFact('duration', String(value), quote, start, unit, also === undefined ? undefined : { reason: 'a quincena is 14 or 15 days', candidates: also.map(String) }),
    d: { t: 'duration', num, unit: u, compound: true },
  };
}

export function findIdioms(text: string, lang: Lang, mask: Mask): Cand[] {
  const out: Cand[] = [];
  const take = (start: number, end: number, make: () => Cand): void => {
    if (isClaimed(mask, start, end)) return;
    out.push(make());
    claim(mask, start, end);
  };
  for (const ph of PHRASES[lang]) {
    ph.re.lastIndex = 0;
    for (let m = ph.re.exec(text); m !== null; m = ph.re.exec(text)) {
      const minutes = typeof ph.minutes === 'number' ? ph.minutes : ph.minutes(m, lang);
      if (minutes === undefined) continue;
      take(m.index, m.index + m[0].length, () => durationCand(text, m.index, m.index + m[0].length, minutes, ph.unit ?? 'minute', ph.also));
    }
  }
  const ord = QUARTER_ORDINALS[lang];
  if (ord !== undefined) {
    ord.lastIndex = 0;
    for (let m = ord.exec(text); m !== null; m = ord.exec(text)) {
      const word = (m[1] as string).toLowerCase();
      const value = ORDINAL_VALUE[word];
      if (value === undefined) continue;
      const start = m.index;
      const end = start + word.length;
      take(start, end, () => {
        const quote = text.slice(start, end);
        const num: NumStyle = { start, end, text: quote, kind: 'word', neg: false, decimals: 0 };
        return { fact: mkFact('number', String(value), quote, start), d: { t: 'number', num } };
      });
    }
  }
  ROUND_THE_CLOCK.lastIndex = 0;
  for (let m = ROUND_THE_CLOCK.exec(text); m !== null; m = ROUND_THE_CLOCK.exec(text)) {
    const start = m.index;
    const end = start + m[0].length;
    if (isClaimed(mask, start, end) || DATE_LEAD.has(wordBefore(text, start))) continue;
    const slash = text.indexOf('/', start);
    out.push(durationCand(text, start, start + 2, 24 * 60, 'minute'));
    out.push(durationCand(text, text.indexOf('7', slash), end, 7, 'day'));
    claim(mask, start, end);
  }
  if (lang === 'fr' || lang === 'es') {
    ALWAYS.lastIndex = 0;
    for (let m = ALWAYS.exec(text); m !== null; m = ALWAYS.exec(text)) {
      const start = m.index;
      const end = start + m[0].length;
      const letter = (m[2] as string).toLowerCase();
      // Only the round-the-clock forms: 24 h/24 and 7 j/7. 7 j/30 and 24 h/12 are something else.
      if ((letter === 'h' && m[3] === '24') || ((letter === 'j' || letter === 'd') && m[3] === '7')) {
        // 24 h/24 is 24 hours, 7 j/7 is 7 days.
        take(start, end, () =>
          letter === 'h' ? durationCand(text, start, end, Number(m[1]) * 60, 'minute') : durationCand(text, start, end, Number(m[1]), 'day'),
        );
        continue;
      }
      take(start, end, () => {
        const quote = text.slice(start, end);
        const num: NumStyle = { start, end, text: quote, kind: 'digits', neg: false, decimals: 0 };
        return { fact: mkFact('number', String(Number(m[1])), quote, start), d: { t: 'number', num } };
      });
    }
  }
  return out;
}
