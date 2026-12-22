import type { Lang } from '../types';
import { addDec, negDec, scaleDec, shiftDec } from './decimal';
import type { Cand, CurSpan, MultSpan, NumStyle, Span, UnitSpan } from './internal';
import { mkFact } from './internal';
import {
  CLOCK_WORDS,
  CURRENCY_CODES,
  CURRENCY_SYMBOLS,
  CURRENCY_WORDS,
  DE_COMPOUND_STEMS,
  deCompoundUnit,
  IDIOM_DAYS,
  GAPPED_MULTIPLIER_ABBR,
  MULTIPLIER_ABBR,
  MULTIPLIER_WORDS,
  PREFIX_MULTIPLIER_ABBR,
  ORDINAL_SUFFIX,
  PERCENT_WORDS,
  SAFE_SUFFIX,
  TIME_PREPOSITIONS,
  UNIT_BASE,
  unitTable,
  type CurrencyWord,
  type MultiplierWord,
  type UnitForm,
  type UnitKey,
} from './lexicon';
import type { Amb, NumTok } from './numtokens';
import { foldWord, numberWords } from './numwords';
import { dayPartAfter } from './times';
import type { Profile } from './profile';
import { hyphenWordEnd, isClaimed, isDigit, isGap, isLetter, letterEnd, type Mask, wordBefore } from './scan';

// ---------- phrase lookup ----------

interface PhraseHit {
  key: string;
  end: number;
}

/** Candidate lower case keys of the 1 to 3 words starting at pos, longest first. */
function phraseCandidates(text: string, pos: number, max = 3): PhraseHit[] {
  const out: PhraseHit[] = [];
  let key = '';
  let p = pos;
  for (let k = 0; k < max; k++) {
    if (!isLetter(text[p])) break;
    const e = hyphenWordEnd(text, p);
    const word = text.slice(p, e).toLowerCase();
    const full = key === '' ? word : `${key} ${word}`;
    out.push({ key: full, end: e });
    if (text[e] === '.') out.push({ key: `${full}.`, end: e + 1 });
    if (word.includes('-') || word.includes('\u2011')) {
      let s = p;
      for (;;) {
        const le = letterEnd(text, s);
        if (le >= e) break;
        const part = text.slice(p, le).toLowerCase();
        out.push({ key: key === '' ? part : `${key} ${part}`, end: le });
        s = le + 1;
      }
    }
    key = full;
    if (isGap(text[e]) && isLetter(text[e + 1])) p = e + 1;
    else break;
  }
  return out.sort((a, b) => b.end - a.end);
}

function lookup<T>(text: string, pos: number, table: Map<string, T>): { hit: T; key: string; end: number } | undefined {
  for (const c of phraseCandidates(text, pos)) {
    const hit = table.get(c.key);
    if (hit !== undefined) return { hit, key: c.key, end: c.end };
  }
  return undefined;
}

const curWordCache: Partial<Record<Lang, Map<string, CurrencyWord>>> = {};
function curWordTable(lang: Lang): Map<string, CurrencyWord> {
  let t = curWordCache[lang];
  if (!t) {
    t = new Map();
    for (const w of CURRENCY_WORDS[lang]) for (const f of w.forms) t.set(f, w);
    curWordCache[lang] = t;
  }
  return t;
}

const multCache: Partial<Record<Lang, Map<string, MultiplierWord>>> = {};
function multTable(lang: Lang): Map<string, MultiplierWord> {
  let t = multCache[lang];
  if (!t) {
    t = new Map();
    for (const w of MULTIPLIER_WORDS[lang]) for (const f of w.forms) t.set(f, w);
    multCache[lang] = t;
  }
  return t;
}

const pctCache: Partial<Record<Lang, Map<string, true>>> = {};
function pctTable(lang: Lang): Map<string, true> {
  let t = pctCache[lang];
  if (!t) {
    t = new Map();
    for (const w of PERCENT_WORDS[lang]) t.set(w, true);
    pctCache[lang] = t;
  }
  return t;
}

// ---------- quantities ----------

type QKind = 'percent' | 'money' | 'duration' | 'time' | 'ordinal' | 'mult' | 'plain' | 'drop';

interface Q {
  kind: QKind;
  qs: number;
  qe: number;
  pct?: Span;
  cur?: CurSpan;
  mult?: MultSpan;
  unit?: UnitSpan;
  form?: UnitForm;
  /** Hours and minutes written as 1h30 in a length of time. */
  hm?: Span;
  /** A fraction written after the unit ('and a half', 'et demi'): its decimal value. */
  frac?: string;
  time?: { mode: 'uhr' | 'ampm' | 'h'; marker: Span; pm?: boolean; minute?: Span };
  ord?: Span;
  /** Sign in front of the currency sign. */
  negBefore?: boolean;
  inherited?: boolean;
}

export interface QuantityContext {
  text: string;
  lang: Lang;
  profile: Profile;
  mask: Mask;
}

function styleOf(text: string, t: NumTok): NumStyle {
  const s: NumStyle = {
    start: t.start,
    end: t.end,
    text: text.slice(t.start, t.end),
    kind: t.kind,
    neg: t.neg,
    decimals: t.decimals,
  };
  if (t.groupSep !== undefined) s.groupSep = t.groupSep;
  if (t.decimalSep !== undefined) s.decimalSep = t.decimalSep;
  if (t.parenGap !== undefined) s.parenGap = t.parenGap;
  return s;
}

function mapAmb(t: NumTok, f: (v: string) => string | undefined): { value: string; amb?: Amb } | undefined {
  const v = f(t.value);
  if (v === undefined) return undefined;
  if (t.amb === undefined) return { value: v };
  const cands = t.amb.candidates.map(f).filter((x): x is string => x !== undefined);
  return { value: v, amb: { reason: t.amb.reason, candidates: cands } };
}

/** Contract value and unit of an amount of one unit. Seconds that are not whole minutes stay seconds. */
export function toDuration(value: string, key: UnitKey): { value: string; unit: string } | undefined {
  const b = UNIT_BASE[key];
  if (b.unit === 'minute') {
    const secondsPer = key === 'second' ? 1n : key === 'minute' ? 60n : 3600n;
    const seconds = scaleDec(value, secondsPer, 1n);
    if (seconds === undefined) return undefined;
    const minutes = scaleDec(seconds, 1n, 60n);
    return minutes !== undefined ? { value: minutes, unit: 'minute' } : { value: seconds, unit: 'second' };
  }
  const v = scaleDec(value, b.num, b.den);
  return v === undefined ? undefined : { value: v, unit: b.unit };
}

const RANGE_WORDS: Record<Lang, string[]> = {
  en: ['to', 'through'],
  de: ['bis'],
  fr: ['à', 'au'],
  es: ['a', 'al', 'hasta'],
};

/** Up to n letter-only words right before position i, nearest last. An apostrophe joins words (jusqu'à). */
function wordsBefore(text: string, i: number, n: number): string[] {
  const out: string[] = [];
  let pos = i;
  for (let k = 0; k < n; k++) {
    const w = wordBefore(text, pos);
    if (w === '') break;
    out.unshift(w);
    let j = pos;
    while (j > 0 && isGap(text[j - 1])) j--;
    j -= w.length;
    if (text[j - 1] === "'" || text[j - 1] === '\u2019') j--;
    pos = j;
  }
  return out;
}

/** Words that name an amount or a period, so that 'de 8 heures' after them is a length of time. */
const DURATION_LEAD: Record<Lang, Set<string>> = {
  en: new Set(),
  de: new Set(),
  fr: new Set(['moins', 'plus', 'maximum', 'minimum', 'max', 'min', 'durée', 'duree', 'délai', 'delai', 'période', 'periode', 'environ', 'pendant', 'durant', 'toutes', 'tous', 'chaque', 'pour', 'sous', 'dans', 'sur', 'en']),
  es: new Set(['menos', 'más', 'mas', 'máximo', 'maximo', 'mínimo', 'minimo', 'duración', 'duracion', 'plazo', 'periodo', 'período', 'tiempo', 'aproximadamente', 'durante', 'cada', 'por', 'dentro', 'en', 'cerca']),
};

const GAP = '[ \\u00a0\\u202f]';
const frac = (src: string, value: string): { re: RegExp; value: string } => ({ re: new RegExp(`^${GAP}${src}(?![\\p{L}\\p{N}])`, 'iu'), value });
const UNIT_TAIL = `(?:${GAP}(?:stunde|stunden|tag|tage|woche|wochen|monat|monate|jahr|jahre|minute|minuten))?`;

/** A fraction written right after the unit, which adds to the amount: 2 hours and a half is 2.5 hours. */
const FRACTIONS: Record<Lang, { re: RegExp; value: string }[]> = {
  en: [
    frac('and (?:a|one) half', '0.5'),
    frac('and (?:a|one) quarter', '0.25'),
    frac('and three[- ]quarters', '0.75'),
  ],
  de: [
    frac(`und (?:ein|eine|einer|einen|einem) halb(?:e|er|en|es|em)?${UNIT_TAIL}`, '0.5'),
    frac('und (?:ein|eine|einer|einen|einem) viertel', '0.25'),
    frac('und (?:ein|eine|einer|einen|einem) dreiviertel', '0.75'),
  ],
  fr: [
    frac('et demi(?:e)?', '0.5'),
    frac('et (?:un )?quart', '0.25'),
    frac('et trois quarts', '0.75'),
  ],
  es: [
    frac('y (?:medio|media)', '0.5'),
    frac('y (?:un )?cuarto', '0.25'),
    frac('y tres cuartos', '0.75'),
  ],
};

/** Words that can follow 'une seconde' or 'un segundo' when it is a length of time. */
const SECOND_TRAIL: Record<'fr' | 'es', Set<string>> = {
  fr: new Set(['pour', 'de', 'd', 'avant', 'après', 'apres', 'par', 'et', 'ou', 'à', 'a', 'sur', 'dans', 'puis', 'seulement', 'maximum', 'minimum', 'environ', 'près', 'pres', 'plus', 'moins', 'sans', 'entre', 'chaque']),
  es: new Set(['para', 'de', 'antes', 'después', 'despues', 'por', 'y', 'o', 'a', 'en', 'sobre', 'solo', 'máximo', 'maximo', 'mínimo', 'minimo', 'cada', 'sin', 'entre']),
};

/** Words after 'a second' that keep it a length of time: 'within a second of', 'a second or two', 'a second delay'. */
const EN_SECOND_TRAIL = new Set(['or', 'of', 'later', 'after', 'before', 'at', 'to', 'for', 'and', 'per', 'in', 'on', 'from', 'delay', 'pause', 'timeout', 'interval', 'window']);

/** 'between 8 and 18 Uhr': the two words around a range of clock times. */
const BETWEEN: Record<Lang, [string, string]> = { en: ['between', 'and'], de: ['zwischen', 'und'], fr: ['entre', 'et'], es: ['entre', 'y'] };

/** Words right after 'N heures' that make it a length of time: 20 heures par mois, 4 horas por semana. */
const DURATION_TRAIL: Record<Lang, Set<string>> = {
  en: new Set(),
  de: new Set(),
  fr: new Set(['par', 'de', 'd', 'chaque', 'maximum', 'minimum', 'avant', 'apr\u00e8s', 'apres']),
  es: new Set(['por', 'de', 'cada', 'como', 'máximo', 'maximo', 'antes', 'despu\u00e9s', 'despues']),
};

/** am and pm after an hour. In German 'am' is the preposition (am Montag), so only 'a.m.' counts there. */
function matchAmPm(text: string, pos: number, lang: Lang): { end: number; pm: boolean } | undefined {
  const c = text[pos];
  if (c === undefined) return undefined;
  const lc = c.toLowerCase();
  if (lc !== 'a' && lc !== 'p') return undefined;
  let j = pos + 1;
  let dots = false;
  if (text[j] === '.') {
    dots = true;
    j++;
    if (isGap(text[j])) j++;
  }
  const m = text[j];
  if (m === undefined || m.toLowerCase() !== 'm') return undefined;
  if (lang === 'de' && !dots && lc === 'a') return undefined;
  j++;
  if (dots && text[j] === '.') j++;
  if (isLetter(text[j]) || isDigit(text[j])) return undefined;
  return { end: j, pm: lc === 'p' };
}

export function extractQuantities(toks: NumTok[], ctx: QuantityContext): Cand[] {
  const { text, lang, mask } = ctx;
  const units = unitTable(lang);
  const curWords = curWordTable(lang);
  const mults = multTable(lang);
  const pcts = pctTable(lang);
  const clock = new Map<string, true>(CLOCK_WORDS[lang].map((k) => [k, true] as const));
  const preps = new Set(TIME_PREPOSITIONS[lang]);

  const span = (start: number, end: number): Span => ({ start, end, text: text.slice(start, end) });

  const intHour = (t: NumTok): number | undefined => {
    if (t.amb !== undefined || t.neg || t.value.includes('.')) return undefined;
    if (t.kind === 'digits' && t.end - t.start > 2) return undefined;
    const n = Number(t.value);
    return Number.isInteger(n) ? n : undefined;
  };

  const currencyPrefix = (t: NumTok): { cur: CurSpan; negBefore: boolean } | undefined => {
    let e = t.start;
    if (isGap(text[e - 1])) e--;
    const make = (s: number, unit: string, type: 'sym' | 'code'): { cur: CurSpan; negBefore: boolean } => {
      const c = text[s - 1];
      const pc = text[s - 2];
      const negBefore = (c === '-' || c === '\u2212') && (pc === undefined || isGap(pc) || pc === '(') && !t.neg;
      return { cur: { ...span(s, e), unit, type, where: 'prefix' }, negBefore };
    };
    for (const sym of CURRENCY_SYMBOLS) {
      const s = e - sym.text.length;
      if (s < 0 || text.slice(s, e) !== sym.text) continue;
      if (isLetter(sym.text.charAt(0)) && isLetter(text[s - 1])) continue;
      return make(s, sym.unit, 'sym');
    }
    if (e >= 3 && CURRENCY_CODES.has(text.slice(e - 3, e)) && !isLetter(text[e - 4]) && !isDigit(text[e - 4])) {
      return make(e - 3, text.slice(e - 3, e), 'code');
    }
    return undefined;
  };

  const currencySuffix = (pos: number): CurSpan | undefined => {
    for (const sym of CURRENCY_SYMBOLS) {
      if (!text.startsWith(sym.text, pos)) continue;
      if (sym.word === true && isLetter(text[pos + sym.text.length])) continue;
      if (sym.text.endsWith('$') && sym.text.length > 1 && isLetter(text[pos - 1])) continue;
      return { ...span(pos, pos + sym.text.length), unit: sym.unit, type: 'sym', where: 'suffix' };
    }
    const code = text.slice(pos, pos + 3);
    if (CURRENCY_CODES.has(code) && !isLetter(text[pos + 3]) && !isDigit(text[pos + 3])) {
      return { ...span(pos, pos + 3), unit: code, type: 'code', where: 'suffix' };
    }
    const w = lookup(text, pos, curWords);
    if (w !== undefined) {
      return { ...span(pos, w.end), unit: w.hit.unit, type: 'word', where: 'suffix', wordId: w.hit.id };
    }
    return undefined;
  };

  const unitAfter = (t: NumTok): { unit: UnitSpan; form: UnitForm; end: number } | undefined => {
    const hyphen = (text[t.end] === '-' || text[t.end] === '\u2011') && isLetter(text[t.end + 1]);
    const gapped = isGap(text[t.end]);
    const pos = hyphen ? t.end + 1 : gapped ? t.end + 1 : t.end;
    let hit = lookup(text, pos, units);
    if (hit === undefined && lang === 'de' && t.kind === 'word' && !gapped && !hyphen) {
      const word = text.slice(pos, letterEnd(text, pos)).toLowerCase();
      const stem = DE_COMPOUND_STEMS.find(([st]) => word.startsWith(st) && word.length > st.length + 2);
      if (stem !== undefined) hit = { hit: { key: stem[1], adj: true }, key: stem[0], end: pos + stem[0].length };
    }
    if (hit === undefined && lang === 'de' && !hyphen) {
      const word = text.slice(pos, letterEnd(text, pos));
      const form = word === '' || isLetter(text[pos - 1]) ? undefined : deCompoundUnit(word);
      if (form !== undefined) hit = { hit: form, key: word.toLowerCase(), end: pos + word.length };
    }
    if (hit === undefined) return undefined;
    const form = hit.hit;
    if (form.adj === true && gapped) return undefined;
    if (t.kind === 'word' && !gapped && !hyphen && form.adj !== true) return undefined;
    if (form.abbr === true && (t.kind === 'word' || hyphen)) return undefined;
    if (form.noArticle === true && t.word !== undefined && (t.word.one || t.word.article)) return undefined;
    if (t.word?.article === true && form.abbr === true) return undefined;
    const unit: UnitSpan = {
      ...span(pos, hit.end),
      key: form.key,
      abbr: form.abbr === true,
      adj: form.adj === true,
      hyphen,
    };
    if (form.variant !== undefined) unit.variant = form.variant;
    if (form.fixed === true) unit.fixed = true;
    return { unit, form, end: hit.end };
  };

  const minutesAfter = (pos: number, gapOk: boolean): Span | undefined => {
    let p = pos;
    if (gapOk && isGap(text[p])) p++;
    if (!isDigit(text[p]) || !isDigit(text[p + 1]) || isDigit(text[p + 2])) return undefined;
    if (isLetter(text[p + 2])) return undefined;
    if (Number(text.slice(p, p + 2)) > 59) return undefined;
    let q = p + 2;
    if (isGap(text[q]) && isLetter(text[q + 1])) {
      const w = lookup(text, q + 1, units);
      if (w !== undefined) return undefined;
    }
    q = p + 2;
    return span(p, q);
  };

  /**
   * 'de moins de 8 heures', 'hasta 3 horas', '20 heures par mois' name a length of time even though a
   * preposition that also introduces a clock time stands before the number. The abbreviation h keeps
   * the clock reading (jusqu'à 17 h).
   */
  const hourIsLength = (t: NumTok, ua: { unit: UnitSpan; end: number }): boolean => {
    // 'à 3 heures de l'après-midi', 'a las 7 horas de la tarde': a part of the day makes it a clock time.
    if (dayPartAfter(text, ua.end, lang) !== undefined) return false;
    // 'las 24 horas del día': a spelled-out 24 is a length. A clock reading of the end of the day is written 0:00 or 24 h.
    if (!ua.unit.abbr && intHour(t) === 24) return true;
    const before = wordsBefore(text, t.start, 2);
    if (before.length === 2 && DURATION_LEAD[lang].has(before[0] as string)) return true;
    if (ua.unit.abbr) return false;
    if (lang === 'es' && before[before.length - 1] === 'hasta') return true;
    if (minutesAfter(ua.end, true) !== undefined) return false;
    return DURATION_TRAIL[lang].has(nextWordAt(ua.end));
  };

  const nextWordAt = (pos: number): string => {
    let j = pos;
    while (isGap(text[j])) j++;
    return text.slice(j, letterEnd(text, j)).toLowerCase();
  };

  /** 'and a half', 'et demi', 'y medio', 'und eine halbe': a fraction right after a length of time. */
  const fractionAfter = (pos: number): { end: number; value: string } | undefined => {
    for (const f of FRACTIONS[lang]) {
      const m = f.re.exec(text.slice(pos, pos + 48));
      if (m !== null) return { end: pos + m[0].length, value: f.value };
    }
    return undefined;
  };

  const analyze = (t: NumTok): Q => {
    const drop: Q = { kind: 'drop', qs: t.start, qe: t.end };
    const gapped = isGap(text[t.end]);
    const pos = gapped ? t.end + 1 : t.end;
    const isWord = t.kind === 'word';

    // Percent
    if (text[pos] === '%') return { kind: 'percent', qs: t.start, qe: pos + 1, pct: span(pos, pos + 1) };
    if (gapped || !isWord) {
      const pw = lookup(text, pos, pcts);
      if (pw !== undefined) return { kind: 'percent', qs: t.start, qe: pw.end, pct: span(pos, pw.end) };
    }

    // Money and multipliers
    const prefix = currencyPrefix(t);
    let cursor = t.end;
    let mult: MultSpan | undefined;
    // An abbreviation counts as a multiplier only next to a currency: mn is minutes elsewhere.
    const curAfter = (p: number): boolean => currencySuffix(isGap(text[p]) ? p + 1 : p) !== undefined;
    const abbrAt = (list: { text: string; exp: number }[], at: number): MultSpan | undefined => {
      for (const a of list) {
        const e = at + a.text.length;
        if (!text.startsWith(a.text, at) || isLetter(text[e]) || isDigit(text[e])) continue;
        if (a.text === 'mn' && prefix === undefined && !curAfter(e)) continue;
        return { ...span(at, e), exp: a.exp };
      }
      return undefined;
    };
    if (!isWord) {
      mult = abbrAt(MULTIPLIER_ABBR, t.end);
      // "$2m" is two million and "$2T" two trillion, but only right after a currency (2m alone is metres).
      if (mult === undefined && prefix !== undefined) mult = abbrAt(PREFIX_MULTIPLIER_ABBR, t.end);
      if (mult !== undefined) cursor = mult.end;
    }
    if (mult === undefined && gapped && !isWord && prefix !== undefined) {
      // "\u20ac2 m", "US$ 10 k": one gap before the abbreviation is fine after a currency symbol.
      mult = abbrAt([...MULTIPLIER_ABBR, ...PREFIX_MULTIPLIER_ABBR], pos);
      if (mult !== undefined) cursor = mult.end;
    }
    if (mult === undefined && gapped && !isWord) {
      // "10 k\u20ac", "5 M \u20ac": a spaced abbreviation counts only when a currency follows it, with at most one gap.
      for (const a of GAPPED_MULTIPLIER_ABBR) {
        const e = pos + a.text.length;
        if (text.startsWith(a.text, pos) && !isLetter(text[e]) && curAfter(e) && currencySuffix(isGap(text[e]) ? e + 1 : e)?.type !== 'word') {
          mult = { ...span(pos, e), exp: a.exp };
          cursor = mult.end;
          break;
        }
      }
    }
    if (mult === undefined && (gapped || !isWord)) {
      const m = lookup(text, pos, mults);
      if (m !== undefined) {
        mult = { ...span(pos, m.end), exp: m.hit.exp, id: m.hit.id };
        cursor = m.end;
      }
    }
    if (prefix !== undefined) {
      let pcur = prefix.cur;
      // '$40 CAD' or '$40 (CAD)': a code right after the amount says which dollar it is.
      const dollarCode = pcur.unit === '$' ? dollarCodeAt(text, cursor) : null;
      if (dollarCode !== null) {
        pcur = { ...pcur, unit: dollarCode.code };
        cursor += dollarCode.len;
      }
      const q: Q = { kind: 'money', qs: prefix.negBefore ? pcur.start - 1 : pcur.start, qe: cursor, cur: pcur, negBefore: prefix.negBefore };
      if (mult !== undefined) q.mult = mult;
      if (t.start < q.qs) q.qs = t.start;
      return q;
    }
    {
      let cp = cursor;
      if (isGap(text[cp])) cp++;
      if (mult !== undefined && (lang === 'fr' || lang === 'es')) {
        const rest = text.slice(cp, cp + 3).toLowerCase();
        if (rest.startsWith("d'") || rest.startsWith('d\u2019')) cp += 2;
        else if (rest.startsWith('de') && isGap(text[cp + 2])) cp += 3;
      }
      let cur = isWord && !gapped ? undefined : currencySuffix(cp);
      if (cur !== undefined) {
        // '40 $ CAD' or '40 $ (CAD)': the code after a trailing dollar sign names the dollar.
        const code = cur.unit === '$' ? dollarCodeAt(text, cur.end) : null;
        if (code !== null) cur = { ...cur, unit: code.code, end: cur.end + code.len };
        const q: Q = { kind: 'money', qs: t.start, qe: cur.end, cur };
        if (mult !== undefined) q.mult = mult;
        return q;
      }
      if (mult !== undefined && mult.id !== undefined) {
        return { kind: 'mult', qs: t.start, qe: mult.end, mult };
      }
    }

    // Time of day: 9 Uhr, 5 pm
    if (!t.word?.article) {
      if (clock.size > 0 && (gapped || !isWord)) {
        const c = lookup(text, pos, clock);
        const h = intHour(t);
        if (c !== undefined && h !== undefined && h <= 24) {
          const minute = minutesAfter(c.end, true);
          return {
            kind: 'time',
            qs: t.start,
            qe: minute?.end ?? c.end,
            time: minute !== undefined ? { mode: 'uhr', marker: span(pos, c.end), minute } : { mode: 'uhr', marker: span(pos, c.end) },
          };
        }
      }
      if (gapped || !isWord) {
        const ap = matchAmPm(text, pos, lang);
        const h = intHour(t);
        if (ap !== undefined && h !== undefined && h >= 1 && h <= 12) {
          return { kind: 'time', qs: t.start, qe: ap.end, time: { mode: 'ampm', marker: span(pos, ap.end), pm: ap.pm } };
        }
      }
    }

    // Length of time, or a time of day written with h
    const ua = unitAfter(t);
    if (ua !== undefined) {
      const { unit, form } = ua;
      if (form.timeAmb === true) {
        const h = intHour(t);
        const prep = wordBefore(text, t.start);
        if (h !== undefined && h <= 24 && (preps.has(prep) || dayPartAfter(text, ua.end, lang) !== undefined) && !hourIsLength(t, ua)) {
          const minute = minutesAfter(ua.end, true);
          return {
            kind: 'time',
            qs: t.start,
            qe: minute?.end ?? ua.end,
            time: minute !== undefined ? { mode: 'h', marker: unit, minute } : { mode: 'h', marker: unit },
          };
        }
      }
      if (t.word?.one === true && lang === 'en' && unit.key === 'day' && /^[,;]/.test(text.slice(ua.end, ua.end + 1))) return drop;
      if (t.word?.one === true && lang === 'fr' && unit.key === 'hour' && wordBefore(text, t.start) === 'à') return drop;
      // 'une seconde validation' and 'un segundo plazo' name the second one of something, not a length of time.
      if (t.word?.one === true && (lang === 'fr' || lang === 'es') && unit.key === 'second' && !unit.abbr) {
        const next = nextWordAt(ua.end);
        if (next !== '' && !SECOND_TRAIL[lang].has(next)) return drop;
      }
      // 'a second review' is another review.
      if (t.word?.article === true && lang === 'en' && unit.key === 'second' && !unit.abbr) {
        const next = nextWordAt(ua.end);
        if (next !== '' && !EN_SECOND_TRAIL.has(next)) return drop;
      }
      const q: Q = { kind: 'duration', qs: t.start, qe: ua.end, unit, form };
      if (unit.key === 'hour' && form.timeAmb === true) {
        const hm = minutesAfter(ua.end, true);
        if (hm !== undefined) {
          q.hm = hm;
          q.qe = hm.end;
        }
      }
      return q;
    }

    if (isWord) return { kind: 'plain', qs: t.start, qe: t.end };

    // Ordinal
    const a = t.attached;
    if (a !== '') {
      if (lang === 'es') {
        const o = text.slice(t.end, t.end + 1);
        if ((o === '\u00ba' || o === '\u00aa') && !isLetter(text[t.end + 1])) {
          return { kind: 'ordinal', qs: t.start, qe: t.end + 1, ord: span(t.end, t.end + 1) };
        }
      }
      if (ORDINAL_SUFFIX[lang].includes(a) && t.decimals === 0 && !t.neg) {
        return { kind: 'ordinal', qs: t.start, qe: t.end + a.length, ord: span(t.end, t.end + a.length) };
      }
      if (SAFE_SUFFIX.has(a)) return { kind: 'plain', qs: t.start, qe: t.end };
      return drop;
    }
    if (lang === 'es' && text[t.end] === '.' && (text[t.end + 1] === '\u00ba' || text[t.end + 1] === '\u00aa') && !isLetter(text[t.end + 2])) {
      return { kind: 'ordinal', qs: t.start, qe: t.end + 2, ord: span(t.end, t.end + 2) };
    }
    return { kind: 'plain', qs: t.start, qe: t.end };
  };

  const rangeSep = (a: NumTok, b: NumTok): boolean => rangeSepBetween(a.end, a.start, b.start);

  /** The text from `from` to `to` is a range sign or word. `lead` is where the first value starts. */
  const rangeSepBetween = (from: number, lead: number, to: number): boolean => {
    const s = text.slice(from, to);
    if (s === '') return false;
    const compact = [...s].filter((c) => !isGap(c)).join('');
    if (compact === '-' || compact === '\u2013' || compact === '\u2014') return true;
    if (!isGap(s[0]) || !isGap(s[s.length - 1])) return false;
    const word = compact.toLowerCase();
    // 'von 30 auf 45 Sekunden': a change from one value to another reads like a range.
    if (lang === 'de' && word === 'auf') return wordBefore(text, lead) === 'von';
    return RANGE_WORDS[lang].includes(word);
  };

  const hourOk = (t: NumTok, q: Q): boolean => {
    const h = intHour(t);
    if (h === undefined) return false;
    if (q.time?.mode === 'ampm') return h >= 1 && h <= 12;
    return h <= 24;
  };

  const inherit = (donor: Q, t: NumTok, donorTok?: NumTok): Q | undefined => {
    const base = { qs: t.start, qe: t.end, inherited: true };
    switch (donor.kind) {
      case 'percent':
        return donor.pct === undefined ? undefined : { kind: 'percent', ...base, pct: donor.pct };
      case 'money': {
        if (donor.cur === undefined) return undefined;
        const q: Q = { kind: 'money', ...base, cur: donor.cur };
        if (donor.mult !== undefined) q.mult = donor.mult;
        return q;
      }
      case 'duration':
        if (donor.unit === undefined || donor.hm !== undefined) return undefined;
        return donor.form === undefined ? undefined : { kind: 'duration', ...base, unit: donor.unit, form: donor.form };
      case 'time':
        if (donor.time === undefined || !hourOk(t, donor)) return undefined;
        let pm = donor.time.pm;
        if (donor.time.mode === 'ampm' && pm !== undefined && donorTok !== undefined) {
          // 9-5 pm is 9 am to 5 pm: a start that is later on the 12 hour dial than the end is the other half of the day.
          const start = intHour(t);
          const end = intHour(donorTok);
          if (start !== undefined && end !== undefined && start % 12 > end % 12) pm = !pm;
        }
        return { kind: 'time', ...base, time: { mode: donor.time.mode, marker: donor.time.marker, ...(pm === undefined ? {} : { pm }) } };
      default:
        return undefined;
    }
  };

  /**
   * 'eine Million', 'one million', 'un millón' say 1 million. Not a part of one ('half a million'), not more than one
   * ('un million et demi', 'eine Million fünfhunderttausend') and not 'thanks a million'.
   */
  const PART_OF = /(?:(?:half|quarters?|thirds?|fifths?|tenths?) of|(?:quart|tiers|moiti\u00e9|dixi\u00e8me) d['\u2019]|(?:mitad|cuarto|tercio|d\u00e9cima) de|(?:Viertel|Drittel|H\u00e4lfte|Zehntel) von)[ \u00a0]*$/i;
  const isOneMillion = (t: NumTok, q: Q): boolean => {
    if (q.kind !== 'mult' || q.mult === undefined || q.mult.exp < 6) return false;
    if (/^(?:half|quarter|third|thanks|thank)$/.test(wordBefore(text, t.start))) return false;
    // 'a quarter of a million' is a share, 'a population of one million' is not.
    if (PART_OF.test(text.slice(Math.max(0, t.start - 24), t.start))) return false;
    const next = /^[ \u00a0](\p{L}+|\d)/u.exec(text.slice(q.qe, q.qe + 40))?.[1]?.toLowerCase();
    if (next === undefined) return true;
    if (/^(?:\d|and|und|et|y)$|hundert|tausend|(?:cient|nient)[oa]s$|^(?:cien|hundred|thousand|mil|mille|cent)$/.test(next)) return false;
    const n = numberWords(lang).get(next);
    return n === undefined || n.one === true;
  };

  const gate = (t: NumTok, q: Q): boolean => {
    if (q.kind === 'drop') return false;
    const w = t.word;
    if (w === undefined) return true;
    // The rest of a written number: 'un million deux cent mille'. Reading 200 000 alone would offer a fix that breaks the number.
    if (/(?:^|[^\p{L}])(?:mill?ions?|mill\u00f3n|millones|millionen|billions?|milliarden?|milliards?)[ \u00a0](?:(?:and|und|et|y)[ \u00a0])?$/iu.test(text.slice(Math.max(0, t.start - 24), t.start))) return false;
    if (w.article) return q.kind === 'duration' || isOneMillion(t, q);
    if (w.one) return q.kind === 'duration' || q.kind === 'money' || (q.kind === 'percent' && lang === 'en') || isOneMillion(t, q);
    // Spanish has no word for a billion: 'mil millones'.
    if (w.careful && lang === 'es' && t.value.toString() === '1000' && q.kind === 'mult' && q.mult?.exp === 6) return true;
    if (w.careful) return q.kind !== 'plain' && q.kind !== 'ordinal' && q.kind !== 'mult';
    return true;
  };

  // Phase 1: own reading of each number.
  const own: Q[] = toks.map((t) => analyze(t));

  // Phase 1b: '9 h-17 h' and '8 h 30-16 h 30' are two clock times: two hour abbreviations joined as a range.
  const hourAbbr = (q: Q | undefined, t: NumTok): q is Q & { unit: UnitSpan } =>
    q !== undefined && q.kind === 'duration' && !q.inherited && q.unit !== undefined && q.unit.key === 'hour' && q.unit.abbr && q.form?.timeAmb === true && intHour(t) !== undefined && (intHour(t) as number) <= 24;
  for (let i = 0; i < toks.length; i++) {
    const a = own[i];
    const ta = toks[i] as NumTok;
    if (!hourAbbr(a, ta)) continue;
    let j = i + 1;
    while (j < toks.length && (toks[j] as NumTok).start < a.qe) j++;
    const b = own[j];
    const tb = toks[j];
    if (tb === undefined || !hourAbbr(b, tb) || !rangeSepBetween(a.qe, ta.start, tb.start)) continue;
    for (const [q, k] of [[a, i], [b, j]] as const) {
      const minute = q.hm;
      own[k] = {
        kind: 'time',
        qs: q.qs,
        qe: q.qe,
        time: minute !== undefined ? { mode: 'h', marker: q.unit, minute } : { mode: 'h', marker: q.unit },
      };
    }
  }

  // Phase 2: ranges share a unit, then build the facts.
  const out: Cand[] = [];
  let lastEnd = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i] as NumTok;
    if (t.start < lastEnd) continue;
    let q = own[i] as Q;
    const next = toks[i + 1];
    const nextQ = own[i + 1];
    // Only clock times take the unit across 'between ... and': two amounts joined by 'and' need not share one.
    const between = next !== undefined && nextQ?.kind === 'time' && wordBefore(text, t.start) === BETWEEN[lang][0] && text.slice(t.end, next.start).trim().toLowerCase() === BETWEEN[lang][1];
    if (q.kind === 'plain' && next !== undefined && nextQ !== undefined && (between || rangeSep(t, next))) {
      const sharing = nextQ.kind === 'money' && nextQ.cur?.where === 'prefix' ? undefined : inherit(nextQ, t, next);
      if (sharing !== undefined) q = sharing;
    }
    const prev = toks[i - 1];
    const prevQ = own[i - 1];
    if (q.kind === 'plain' && prev !== undefined && prevQ !== undefined && prevQ.kind === 'money' && prevQ.cur?.where === 'prefix' && rangeSep(prev, t)) {
      const sharing = inherit(prevQ, t);
      if (sharing !== undefined) q = sharing;
    }
    if (!gate(t, q)) continue;
    if (q.qs < lastEnd || isClaimed(mask, q.qs, q.qe)) continue;
    if (q.kind === 'duration' && q.hm === undefined && q.unit !== undefined && !q.inherited) {
      // Compound lengths: 1 hour 30 minutes.
      const parts: { t: NumTok; q: Q }[] = [{ t, q }];
      let k = i + 1;
      for (;;) {
        const nt = toks[k];
        const nq = own[k];
        const last = parts[parts.length - 1] as { t: NumTok; q: Q };
        if (nt === undefined || nq === undefined || nq.kind !== 'duration' || nq.unit === undefined || nq.inherited) break;
        if (!/^,?[ \u00a0\u202f\u2009]+(?:(?:and|und|et|y)[ \u00a0\u202f\u2009]+)?$/i.test(text.slice(last.q.qe, nt.start))) break;
        const a = UNIT_BASE[(last.q.unit as UnitSpan).key];
        const b = UNIT_BASE[nq.unit.key];
        if (a.unit !== b.unit || !(b.num * a.den < a.num * b.den)) break;
        if (nt.amb !== undefined || last.t.amb !== undefined || nt.neg || nq.hm !== undefined || !gate(nt, nq)) break;
        if (nt.value.includes('-')) break;
        parts.push({ t: nt, q: nq });
        k++;
      }
      if (parts.length > 1) {
        const cand = buildCompound(parts);
        if (cand !== undefined && !isClaimed(mask, cand.fact.start, cand.fact.end)) {
          out.push(cand);
          lastEnd = cand.fact.end;
          continue;
        }
      }
    }
    if (q.kind === 'duration' && q.hm === undefined && !q.inherited && q.unit !== undefined && !t.neg) {
      const fr = fractionAfter(q.qe);
      if (fr !== undefined) {
        if (!isClaimed(mask, q.qe, fr.end)) q = { ...q, qe: fr.end, frac: fr.value };
      }
    }
    const cand = build(t, q);
    if (cand === undefined) continue;
    out.push(cand);
    lastEnd = cand.fact.end;
  }
  return out;

  function buildCompound(parts: { t: NumTok; q: Q }[]): Cand | undefined {
    const first = parts[0] as { t: NumTok; q: Q };
    const lastP = parts[parts.length - 1] as { t: NumTok; q: Q };
    const minuteFamily = UNIT_BASE[(first.q.unit as UnitSpan).key].unit === 'minute';
    let total = '0';
    for (const p of parts) {
      const key = (p.q.unit as UnitSpan).key;
      const b = UNIT_BASE[key];
      const piece = minuteFamily
        ? scaleDec(p.t.value, key === 'second' ? 1n : key === 'minute' ? 60n : 3600n, 1n)
        : scaleDec(p.t.value, b.num, b.den);
      if (piece === undefined) return undefined;
      total = addDec(total, piece);
    }
    let value = total;
    let unit = UNIT_BASE[(first.q.unit as UnitSpan).key].unit;
    if (minuteFamily) {
      const minutes = scaleDec(total, 1n, 60n);
      if (minutes !== undefined) {
        value = minutes;
        unit = 'minute';
      } else unit = 'second';
    }
    const qs = first.q.qs;
    const qe = lastP.q.qe;
    return {
      fact: mkFact('duration', value, text.slice(qs, qe), qs, unit),
      d: { t: 'duration', num: styleOf(text, first.t), unit: first.q.unit as UnitSpan, compound: true },
    };
  }

  function build(t: NumTok, q: Q): Cand | undefined {
    const quote = text.slice(q.qs, q.qe);
    const num = styleOf(text, t);
    const flip = q.negBefore === true;
    if (flip) num.signOutside = true;
    const sign = (v: string): string => (flip ? negDec(v) : v);
    switch (q.kind) {
      case 'percent': {
        const r = mapAmb(t, (v) => v);
        if (r === undefined) return undefined;
        return { fact: mkFact('percent', r.value, quote, q.qs, '%', r.amb), d: { t: 'percent', num } };
      }
      case 'money': {
        const exp = q.mult?.exp ?? 0;
        const r = mapAmb(t, (v) => sign(shiftDec(v, exp)));
        if (r === undefined || q.cur === undefined) return undefined;
        const d: Cand['d'] = { t: 'money', num, cur: q.cur };
        if (q.mult !== undefined) d.mult = q.mult;
        return { fact: mkFact('money', r.value, quote, q.qs, q.cur.unit, r.amb), d };
      }
      case 'duration': {
        if (q.unit === undefined) return undefined;
        const key = q.unit.key;
        if (q.hm !== undefined) {
          if (t.amb !== undefined || t.value.includes('.') || t.neg) return undefined;
          const minutes = Number(q.hm.text);
          const total = addDec(scaleDec(t.value, 60n, 1n) ?? '0', String(minutes));
          return {
            fact: mkFact('duration', total, quote, q.qs, 'minute'),
            d: { t: 'duration', num, unit: q.unit, compound: true },
          };
        }
        let unit = '';
        const frac = q.frac;
        const r = mapAmb(t, (v) => {
          const d = toDuration(frac === undefined ? v : addDec(v, frac), key);
          if (d === undefined) return undefined;
          unit = d.unit;
          return d.value;
        });
        if (r === undefined) return undefined;
        // Spelled-out idioms: huit jours and acht Tage are a week, quinze jours and quince días two weeks.
        const idiom = t.word !== undefined && key === 'day' ? IDIOM_DAYS[lang][foldWord(t.word.text.toLowerCase())] : undefined;
        let literal: string | undefined;
        if (idiom !== undefined && unit === 'day' && frac === undefined) {
          literal = r.value;
          r.value = String(idiom);
        }
        let amb = r.amb;
        if (amb !== undefined && (unit === '' || amb.candidates.length === 0)) amb = undefined;
        const fact = mkFact('duration', r.value, quote, q.qs, unit, amb);
        if (literal !== undefined) fact.literal = literal;
        return { fact, d: { t: 'duration', num, unit: q.unit, compound: false } };
      }
      case 'time': {
        if (q.time === undefined || t.amb !== undefined) return undefined;
        const hour = intHour(t);
        if (hour === undefined) return undefined;
        const tm = q.time;
        let h = hour;
        if (tm.mode === 'ampm') {
          if (h < 1 || h > 12) return undefined;
          h = (h % 12) + (tm.pm === true ? 12 : 0);
        }
        const minute = tm.minute !== undefined ? tm.minute.text : '00';
        const value = `${String(h).padStart(2, '0')}:${minute}`;
        if (h === 24 && minute !== '00') return undefined;
        const d: Cand['d'] = {
          t: 'time',
          hour: span(t.start, t.end),
          marker: tm.marker,
          ampm: tm.mode === 'ampm',
          word: false,
        };
        if (tm.minute !== undefined) d.minute = tm.minute;
        return { fact: mkFact('time', value, quote, q.qs), d };
      }
      case 'mult': {
        const r = mapAmb(t, (v) => shiftDec(v, q.mult?.exp ?? 0));
        if (r === undefined) return undefined;
        const d: Cand['d'] = { t: 'number', num };
        if (q.mult !== undefined) d.mult = q.mult;
        return { fact: mkFact('number', r.value, quote, q.qs, undefined, r.amb), d };
      }
      case 'ordinal': {
        const d: Cand['d'] = { t: 'number', num };
        if (q.ord !== undefined) d.ord = q.ord;
        return { fact: mkFact('number', t.value, quote, q.qs, undefined, t.amb), d };
      }
      case 'plain':
        return { fact: mkFact('number', t.value, quote, q.qs, undefined, t.amb), d: { t: 'number', num } };
      default:
        return undefined;
    }
  }
}

/** A dollar code right after an amount: ' CAD', ' (CAD)'. Returns the code and how many characters it takes. */
function dollarCodeAt(text: string, at: number): { code: string; len: number } | null {
  const m = /^[ \u00a0\u202f]?(?:\((CAD|AUD|NZD|MXN|HKD|SGD|USD)\)|(CAD|AUD|NZD|MXN|HKD|SGD|USD)(?![\p{L}\p{N}]))/u.exec(text.slice(at, at + 7));
  if (m === null) return null;
  return { code: (m[1] ?? m[2]) as string, len: m[0].length };
}
