import type { Lang } from '../types';
import { negDec, normDec } from './decimal';
import { CURRENCY_CODES, DE_COMPOUND_STEMS, EN_ARTICLE_PREV, unitTable } from './lexicon';
import { composeBig } from './numbig';
import { foldWord, matchMulti, numberWords } from './numwords';
import type { Profile } from './profile';
import { hyphenWordEnd, isDigit, isGap, isLetter, letterEnd, type Mask, startsUpper, wordBefore } from './scan';

export interface Amb {
  reason: string;
  candidates: string[];
}

/** A number found in the text, written with digits or as a word. */
export interface NumTok {
  kind: 'digits' | 'word';
  /** Includes a leading minus sign. */
  start: number;
  end: number;
  /** Normalised decimal. First candidate when ambiguous. */
  value: string;
  amb?: Amb;
  neg: boolean;
  /** Digits: style of the quote, used to write another value the same way. */
  groupSep?: string;
  decimalSep?: string;
  decimals: number;
  /** Letters directly after the token, lower case. */
  attached: string;
  /** Words: the word as written, and what kind of word it is. */
  word?: { text: string; one: boolean; careful: boolean; article: boolean };
  /** Words: the same number was repeated in digits and brackets, 'thirty (30)'. The gap before the bracket. */
  parenGap?: string;
}

function readDigits(text: string, i: number): number {
  let j = i;
  while (isDigit(text[j])) j++;
  return j;
}

function validGroups(parts: string[], indian: boolean): boolean {
  const first = parts[0] ?? '';
  if (first.length < 1 || first.length > 3 || first === '0' || (first.length > 1 && first.startsWith('0'))) return false;
  const rest = parts.slice(1);
  if (rest.every((p) => p.length === 3)) return true;
  if (!indian || rest.length < 2) return false;
  const last = rest[rest.length - 1] as string;
  return first.length <= 2 && last.length === 3 && rest.slice(0, -1).every((p) => p.length === 2);
}

interface Parsed {
  end: number;
  invalid?: boolean;
  value?: string;
  amb?: Amb;
  groupSep?: string;
  decimalSep?: string;
  decimals: number;
}

const GROUP_ONLY = new Set([' ', '\u00a0', '\u202f', '\u2009', "'", '\u2019']);

export function parseDigits(text: string, i: number, p: Profile): Parsed {
  const parts: string[] = [];
  const seps: string[] = [];
  let j = readDigits(text, i);
  parts.push(text.slice(i, j));
  for (;;) {
    const c = text[j];
    if (c === undefined || !isDigit(text[j + 1])) break;
    const r = readDigits(text, j + 1);
    const chunk = text.slice(j + 1, r);
    if (c === ',' || c === '.') {
      seps.push(c);
      parts.push(chunk);
      j = r;
      continue;
    }
    const allowed =
      GROUP_ONLY.has(c) &&
      (c === ' ' ? p.spaceGroup : c === "'" || c === '\u2019' ? p.apostropheGroup : true) &&
      seps.every((s) => GROUP_ONLY.has(s)) &&
      chunk.length === 3 &&
      (parts[0] as string).length <= 3;
    if (!allowed) break;
    seps.push(c);
    parts.push(chunk);
    j = r;
  }
  const end = j;
  const bad: Parsed = { end, invalid: true, decimals: 0 };
  const n = seps.length;
  if (n === 0) return { end, value: normDec(parts[0] as string), decimals: 0 };

  const groupOnly = seps.filter((s) => GROUP_ONLY.has(s));
  const dotComma = seps.filter((s) => !GROUP_ONLY.has(s));

  const join = (ps: string[]): string => ps.join('');
  const decimalOf = (intParts: string[], frac: string): string => normDec(`${join(intParts)}.${frac}`);

  if (groupOnly.length > 0) {
    if (dotComma.length > 1) return bad;
    const groupParts = parts.slice(0, groupOnly.length + 1);
    if (!validGroups(groupParts, false)) return bad;
    const gs = groupOnly[0] as string;
    if (dotComma.length === 0) return { end, value: normDec(join(groupParts)), groupSep: gs, decimals: 0 };
    const frac = parts[parts.length - 1] as string;
    return { end, value: decimalOf(groupParts, frac), groupSep: gs, decimalSep: dotComma[0], decimals: frac.length };
  }

  const kinds = new Set(dotComma);
  if (kinds.size === 2) {
    const last = dotComma[n - 1] as string;
    const earlier = dotComma.slice(0, -1);
    if (earlier.some((s) => s === last)) return bad;
    const groupParts = parts.slice(0, n);
    if (!validGroups(groupParts, p.indian)) return bad;
    const frac = parts[n] as string;
    return { end, value: decimalOf(groupParts, frac), groupSep: earlier[0], decimalSep: last, decimals: frac.length };
  }

  const sep = dotComma[0] as string;
  if (n >= 2) {
    if (!validGroups(parts, p.indian)) return bad;
    return { end, value: normDec(join(parts)), groupSep: sep, decimals: 0 };
  }

  const intPart = parts[0] as string;
  const frac = parts[1] as string;
  const groupable = frac.length === 3 && validGroups([intPart, frac], false);
  if (!groupable) {
    return { end, value: decimalOf([intPart], frac), decimalSep: sep, decimals: frac.length };
  }
  const role = sep === ',' ? p.comma : p.dot;
  if (role === 'group') return { end, value: normDec(intPart + frac), groupSep: sep, decimals: 0 };
  if (role === 'decimal') return { end, value: decimalOf([intPart], frac), decimalSep: sep, decimals: 3 };
  const asDecimal = decimalOf([intPart], frac);
  const asGroup = normDec(intPart + frac);
  return {
    end,
    value: asDecimal,
    amb: {
      reason: `'${intPart}${sep}${frac}' is ${asDecimal} or ${asGroup} depending on the number format`,
      candidates: [asDecimal, asGroup],
    },
    decimalSep: sep,
    decimals: 3,
  };
}

/** Index of a minus sign that belongs to the number starting at i, or -1. */
function signBefore(text: string, i: number): number {
  const c = text[i - 1];
  if (c !== '-' && c !== '\u2212') return -1;
  const pc = text[i - 2];
  if (pc === undefined) return i - 1;
  if (isDigit(pc) || isLetter(pc) || pc === ')' || pc === ']' || pc === '%' || pc === '-' || pc === '\u2212') return -1;
  if (isGap(pc)) {
    let k = i - 2;
    while (k >= 0 && isGap(text[k])) k--;
    const q = text[k];
    if (q !== undefined && (isDigit(q) || q === '%')) return -1;
  }
  return i - 1;
}

/** The word is right after a number written with digits, such as 5 tausend. */
function followsDigit(text: string, i: number): boolean {
  let j = i - 1;
  while (j >= 0 && isGap(text[j])) j--;
  return isDigit(text[j]);
}

function precededByCurrencyCode(text: string, i: number): boolean {
  if (i < 3) return false;
  const code = text.slice(i - 3, i);
  return CURRENCY_CODES.has(code) && !isLetter(text[i - 4]);
}

const SENTENCE_BREAK = new Set(['.', '!', '?', ':', ';', '\n', '|', '(', '"', '\u201c', '\u201e', '\u00bb', '\u00bf', '\u00a1', '-', '\u2022']);

function atSentenceStart(text: string, i: number): boolean {
  let j = i - 1;
  while (j >= 0 && isGap(text[j])) j--;
  if (j < 0) return true;
  return SENTENCE_BREAK.has(text[j] as string);
}

const ACHT_AFTER = new Set(['geben', 'haben', 'nehmen', 'lassen', 'gegeben', 'gelassen', 'genommen']);
const ACHT_BEFORE = new Set(['außer', 'ausser']);

function nextWord(text: string, i: number): string {
  let j = i;
  while (isGap(text[j])) j++;
  return text.slice(j, letterEnd(text, j)).toLowerCase();
}

function wordTok(text: string, lang: Lang, start: number, end: number, value: number, nw: { one?: boolean; careful?: boolean }, article = false): NumTok {
  const raw = text.slice(start, end);
  let careful = nw.careful === true;
  const lower = raw.toLowerCase();
  if (lang === 'de') {
    if (startsUpper(raw) && !atSentenceStart(text, start)) careful = true;
    if (lower === 'acht' && (ACHT_AFTER.has(nextWord(text, end)) || ACHT_BEFORE.has(wordBefore(text, start)))) careful = true;
  }
  return {
    kind: 'word',
    start,
    end,
    value: String(value),
    neg: false,
    decimals: 0,
    attached: '',
    word: { text: raw, one: nw.one === true, careful, article },
  };
}

/** German adjective glue: zweiwöchig = zwei + wöchig. Returns the length of the number part. */
function deGlue(lang: Lang, lower: string): { len: number; value: number; one: boolean } | undefined {
  if (lang !== 'de') return undefined;
  const table = unitTable('de');
  const map = numberWords('de');
  for (let k = lower.length - 4; k >= 2; k--) {
    const unit = table.get(lower.slice(k));
    if (unit?.adj !== true) continue;
    const nw = map.get(lower.slice(0, k));
    if (nw !== undefined) return { len: k, value: nw.value, one: nw.one === true };
  }
  // Compounds such as Zweijahresvertrag: a number word, a unit stem and more letters.
  for (let k = 3; k < lower.length - 4; k++) {
    const rest = lower.slice(k);
    if (!DE_COMPOUND_STEMS.some(([stem]) => rest.startsWith(stem) && rest.length > stem.length + 2)) continue;
    const nw = map.get(lower.slice(0, k)) ?? map.get(foldWord(lower.slice(0, k)));
    if (nw !== undefined) return { len: k, value: nw.value, one: nw.one === true };
  }
  return undefined;
}

export function findNumTokens(text: string, lang: Lang, p: Profile, mask: Mask): NumTok[] {
  const out: NumTok[] = [];
  const map = numberWords(lang);
  const n = text.length;
  let i = 0;
  while (i < n) {
    if (mask[i] === 1) {
      i++;
      continue;
    }
    const ch = text[i] as string;
    if (isDigit(ch)) {
      const prev = text[i - 1];
      const r = parseDigits(text, i, p);
      let glued = false;
      if (prev !== undefined && (prev === '_' || (isLetter(prev) && !precededByCurrencyCode(text, i)))) glued = true;
      if ((prev === '.' || prev === ',') && (i < 2 || isGap(text[i - 2]) || text[i - 2] === '(')) glued = true;
      if (r.invalid === true || r.value === undefined || glued) {
        i = r.end;
        continue;
      }
      let start = i;
      let neg = false;
      const s = signBefore(text, i);
      if (s >= 0 && mask[s] !== 1) {
        start = s;
        neg = true;
      }
      const attachedEnd = letterEnd(text, r.end);
      const tok: NumTok = {
        kind: 'digits',
        start,
        end: r.end,
        value: neg ? negDec(r.value) : r.value,
        neg,
        decimals: r.decimals,
        attached: text.slice(r.end, attachedEnd).toLowerCase(),
      };
      if (r.groupSep !== undefined) tok.groupSep = r.groupSep;
      if (r.decimalSep !== undefined) tok.decimalSep = r.decimalSep;
      if (r.amb !== undefined) {
        tok.amb = neg ? { reason: r.amb.reason, candidates: r.amb.candidates.map(negDec) } : r.amb;
      }
      out.push(tok);
      i = r.end;
      continue;
    }
    if (isLetter(ch)) {
      const prev = text[i - 1];
      const end = hyphenWordEnd(text, i);
      if (isDigit(prev) || mask[i] === 1) {
        i = end;
        continue;
      }
      const raw = text.slice(i, end);
      const lower = raw.toLowerCase();
      // Times: twice, zweimal, dreimal. 'einmal' and 'once' are not counted.
      if (lang === 'en' && lower === 'twice') {
        out.push(wordTok(text, lang, i, end, 2, {}));
        i = end;
        continue;
      }
      if (lang === 'de' && lower.length > 5 && lower.endsWith('mal')) {
        const hit = map.get(lower.slice(0, -3)) ?? map.get(foldWord(lower.slice(0, -3)));
        if (hit !== undefined && hit.value >= 2) {
          out.push(wordTok(text, lang, i, end, hit.value, {}));
          i = end;
          continue;
        }
      }
      // Hundreds and thousands: two hundred, tres mil quinientos, dreitausend.
      if (!followsDigit(text, i)) {
        const big = composeBig(text, lang, i);
        if (big !== undefined) {
          out.push(wordTok(text, lang, i, big.end, big.value, { careful: big.bare }));
          i = big.end;
          continue;
        }
      }
      // English 'a' and 'an' before a unit mean one.
      if (lang === 'en' && (lower === 'a' || lower === 'an')) {
        // 'a million' counts wherever it stands.
        if (EN_ARTICLE_PREV.has(wordBefore(text, i)) || /^(?:million|billion|trillion)$/.test(nextWord(text, end))) {
          out.push(wordTok(text, lang, i, end, 1, { one: true }, true));
        }
        i = end;
        continue;
      }
      // Several words: twenty one, vingt et un, treinta y cinco.
      const words: string[] = [lower];
      const ends: number[] = [end];
      let q = end;
      for (let k = 0; k < 2; k++) {
        if (!isGap(text[q]) || !isLetter(text[q + 1])) break;
        const e = hyphenWordEnd(text, q + 1);
        words.push(text.slice(q + 1, e).toLowerCase());
        ends.push(e);
        q = e;
      }
      const multi = matchMulti(lang, words);
      if (multi !== undefined && words.length >= multi.count) {
        out.push(wordTok(text, lang, i, ends[multi.count - 1] as number, multi.value, {}));
        i = ends[multi.count - 1] as number;
        continue;
      }
      const nw = map.get(lower) ?? map.get(foldWord(lower));
      if (nw !== undefined) {
        out.push(wordTok(text, lang, i, end, nw.value, nw));
        i = end;
        continue;
      }
      const glue = deGlue(lang, lower);
      if (glue !== undefined) {
        out.push(wordTok(text, lang, i, i + glue.len, glue.value, { one: glue.one }));
        i = end;
        continue;
      }
      // French ordinals such as dix-septième are not the number ten.
      if (lang === 'fr' && /(?:ième|ieme)s?$/.test(lower)) {
        i = end;
        continue;
      }
      // Hyphenated runs: try each part (Zwei-Wochen-Frist).
      if (raw.includes('-') || raw.includes('\u2011')) {
        let s = i;
        while (s < end) {
          const e = letterEnd(text, s);
          const part = text.slice(s, e).toLowerCase();
          const hit = map.get(part) ?? map.get(foldWord(part));
          if (hit !== undefined) out.push(wordTok(text, lang, s, e, hit.value, hit));
          s = e + 1;
        }
      }
      i = end;
      continue;
    }
    i++;
  }
  return out;
}
