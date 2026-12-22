import type { Lang } from '../types';

/**
 * Number words zero to one hundred in en, de, fr and es.
 * Words for ONE are articles most of the time: they carry `one` and are only used before a unit.
 */
export interface NumWord {
  value: number;
  /** The word is also an article or pronoun. */
  one?: boolean;
  /** The word is also an ordinary word: count it only right before a unit. */
  careful?: boolean;
}

const EN_ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const DE_ONES = [
  'null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn',
  'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn',
];
const DE_TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

const FR_ONES = [
  'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
  'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf',
];
const FR_TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

const ES_ONES = [
  'cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
  'veintisiete', 'veintiocho', 'veintinueve',
];
const ES_TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];

/** Lower case ASCII fold used for the spelling variants (ü to ue, é to e, ß to ss). */
export function foldWord(w: string): string {
  return w
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function put(map: Map<string, NumWord>, word: string, nw: NumWord, fold: boolean): void {
  map.set(word, nw);
  if (fold) {
    const f = foldWord(word);
    if (!map.has(f)) map.set(f, nw);
  }
}

function buildEn(): Map<string, NumWord> {
  const m = new Map<string, NumWord>();
  EN_ONES.forEach((w, i) => put(m, w, i === 1 ? { value: 1, one: true } : { value: i }, false));
  for (let t = 2; t <= 9; t++) {
    const tw = EN_TENS[t] as string;
    put(m, tw, { value: t * 10 }, false);
    for (let o = 1; o <= 9; o++) put(m, `${tw}-${EN_ONES[o]}`, { value: t * 10 + o }, false);
  }
  put(m, 'fourty', { value: 40 }, false);
  return m;
}

function buildDe(): Map<string, NumWord> {
  const m = new Map<string, NumWord>();
  DE_ONES.forEach((w, i) => put(m, w, i === 1 ? { value: 1, one: true } : { value: i }, true));
  put(m, 'zwo', { value: 2 }, false);
  for (const a of ['ein', 'eine', 'einen', 'einem', 'einer', 'eines']) put(m, a, { value: 1, one: true }, false);
  for (let t = 2; t <= 9; t++) {
    const tw = DE_TENS[t] as string;
    put(m, tw, { value: t * 10 }, true);
    for (let o = 1; o <= 9; o++) {
      const ow = o === 1 ? 'ein' : (DE_ONES[o] as string);
      put(m, `${ow}und${tw}`, { value: t * 10 + o }, true);
    }
  }
  put(m, 'hundert', { value: 100 }, false);
  put(m, 'einhundert', { value: 100 }, false);
  return m;
}

function buildFr(): Map<string, NumWord> {
  const m = new Map<string, NumWord>();
  FR_ONES.forEach((w, i) => {
    const nw: NumWord = i === 1 ? { value: 1, one: true } : i === 9 ? { value: 9, careful: true } : { value: i };
    put(m, w, nw, true);
  });
  put(m, 'une', { value: 1, one: true }, false);
  for (let t = 2; t <= 6; t++) {
    const tw = FR_TENS[t] as string;
    put(m, tw, { value: t * 10 }, true);
    put(m, `${tw}-et-un`, { value: t * 10 + 1 }, false);
    for (let o = 2; o <= 9; o++) put(m, `${tw}-${FR_ONES[o]}`, { value: t * 10 + o }, true);
  }
  put(m, 'soixante-et-onze', { value: 71 }, false);
  for (let o = 12; o <= 19; o++) put(m, `soixante-${FR_ONES[o]}`, { value: 60 + o }, true);
  put(m, 'soixante-dix', { value: 70 }, false);
  put(m, 'quatre-vingt', { value: 80 }, false);
  put(m, 'quatre-vingts', { value: 80 }, false);
  for (let o = 1; o <= 19; o++) put(m, `quatre-vingt-${FR_ONES[o]}`, { value: 80 + o }, true);
  put(m, 'quatre-vingt-dix', { value: 90 }, false);
  // Belgian and Swiss forms.
  for (const [w, v] of [['septante', 70], ['huitante', 80], ['octante', 80], ['nonante', 90]] as const) {
    put(m, w, { value: v }, false);
    put(m, `${w}-et-un`, { value: v + 1 }, false);
    for (let o = 2; o <= 9; o++) put(m, `${w}-${FR_ONES[o]}`, { value: v + o }, true);
  }
  put(m, 'cent', { value: 100 }, false);
  return m;
}

function buildEs(): Map<string, NumWord> {
  const m = new Map<string, NumWord>();
  ES_ONES.forEach((w, i) => put(m, w, i === 1 ? { value: 1, one: true } : { value: i }, true));
  put(m, 'un', { value: 1, one: true }, false);
  put(m, 'una', { value: 1, one: true }, false);
  put(m, 'veintiún', { value: 21 }, true);
  put(m, 'veintiuna', { value: 21 }, false);
  for (let t = 3; t <= 9; t++) put(m, ES_TENS[t] as string, { value: t * 10 }, false);
  put(m, 'cien', { value: 100 }, false);
  return m;
}

let cache: Record<Lang, Map<string, NumWord>> | undefined;

export function numberWords(lang: Lang): Map<string, NumWord> {
  cache ??= { en: buildEn(), de: buildDe(), fr: buildFr(), es: buildEs() };
  return cache[lang];
}

/** Multi-word forms: 'twenty one', 'one hundred', 'vingt et un', 'treinta y cinco'. */
export function matchMulti(lang: Lang, words: string[]): { count: number; value: number } | undefined {
  const [a, b, c] = words;
  if (a === undefined || b === undefined) return undefined;
  const map = numberWords(lang);
  if (lang === 'en') {
    const t = EN_TENS.indexOf(a);
    const o = EN_ONES.indexOf(b);
    if (t >= 2 && o >= 1 && o <= 9) return { count: 2, value: t * 10 + o };
    if ((a === 'one' || a === 'a') && b === 'hundred') return { count: 2, value: 100 };
    return undefined;
  }
  if (lang === 'fr') {
    if (c === undefined || b !== 'et') return undefined;
    const t = FR_TENS.indexOf(a);
    if (t >= 2 && (c === 'un' || c === 'une')) return { count: 3, value: t * 10 + 1 };
    if (a === 'soixante' && c === 'onze') return { count: 3, value: 71 };
    return undefined;
  }
  if (lang === 'es') {
    if (c === undefined || b !== 'y') return undefined;
    const t = ES_TENS.indexOf(a);
    const o = map.get(c);
    if (t >= 3 && o !== undefined && o.value >= 1 && o.value <= 9) return { count: 3, value: t * 10 + o.value };
    return undefined;
  }
  return undefined;
}

/**
 * Spell a whole number from 0 to 100 as a word, or undefined when the word would depend on
 * grammar (a final 'one' in fr and es changes with gender) or the value is out of range.
 * The value 1 is never spelled here: it is an article and the caller decides.
 */
export function wordFor(lang: Lang, n: number): string | undefined {
  if (!Number.isInteger(n) || n < 0 || n > 100 || n === 1) return undefined;
  switch (lang) {
    case 'en': {
      if (n < 20) return EN_ONES[n];
      if (n === 100) return 'one hundred';
      const t = Math.floor(n / 10);
      const o = n % 10;
      return o === 0 ? EN_TENS[t] : `${EN_TENS[t]}-${EN_ONES[o]}`;
    }
    case 'de': {
      if (n < 20) return DE_ONES[n];
      if (n === 100) return 'hundert';
      const t = Math.floor(n / 10);
      const o = n % 10;
      return o === 0 ? DE_TENS[t] : `${o === 1 ? 'ein' : DE_ONES[o]}und${DE_TENS[t]}`;
    }
    case 'fr': {
      if (n < 20) return FR_ONES[n];
      if (n === 100) return 'cent';
      if (n % 10 === 1) return undefined;
      if (n < 70) {
        const o = n % 10;
        return o === 0 ? FR_TENS[n / 10] : `${FR_TENS[Math.floor(n / 10)]}-${FR_ONES[o]}`;
      }
      if (n === 70) return 'soixante-dix';
      if (n < 80) return `soixante-${FR_ONES[n - 60]}`;
      if (n === 80) return 'quatre-vingts';
      if (n < 90) return `quatre-vingt-${FR_ONES[n - 80]}`;
      if (n === 90) return 'quatre-vingt-dix';
      return `quatre-vingt-${FR_ONES[n - 80]}`;
    }
    case 'es': {
      if (n === 100) return 'cien';
      if (n < 30) return n === 21 ? undefined : ES_ONES[n];
      if (n % 10 === 1) return undefined;
      const t = Math.floor(n / 10);
      const o = n % 10;
      return o === 0 ? ES_TENS[t] : `${ES_TENS[t]} y ${ES_ONES[o]}`;
    }
  }
}

/** The word for ONE before a unit of the given gender, or undefined when digits are safer. */
export function oneWord(lang: Lang, gender: 'm' | 'f' | 'n'): string | undefined {
  switch (lang) {
    case 'en':
      return 'one';
    case 'de':
      return undefined;
    case 'fr':
      return gender === 'f' ? 'une' : 'un';
    case 'es':
      return gender === 'f' ? 'una' : 'un';
  }
}
