import type { Lang } from '../types';
import type { Cand, DatePart } from './internal';
import { mkFact } from './internal';
import { monthNeedsCapital, monthTable, unitTable } from './lexicon';
import type { Profile } from './profile';
import { claim, isClaimed, isDigit, isGap, isLetter, letterEnd, type Mask, startsUpper, wordBefore } from './scan';
import { clockAt } from './times';

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function daysIn(year: number | undefined, month: number): number {
  if (month === 2) {
    if (year === undefined) return 29;
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function validDate(year: number | undefined, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);
}

function readDigits(text: string, i: number): number {
  let j = i;
  while (isDigit(text[j])) j++;
  return j;
}

const dateOf = (y: number | undefined, m: number | undefined, d: number | undefined): string => {
  const yy = y === undefined ? '-' : String(y).padStart(4, '0');
  if (d === undefined) return `${yy}-${pad2(m as number)}`;
  return y === undefined ? `--${pad2(m as number)}-${pad2(d)}` : `${yy}-${pad2(m as number)}-${pad2(d)}`;
};

function part(text: string, kind: DatePart['kind'], start: number, end: number, extra: Partial<DatePart> = {}): DatePart {
  return { kind, start, end, text: text.slice(start, end), ...extra };
}

function numPart(text: string, kind: 'day' | 'month' | 'year', start: number, end: number): DatePart {
  const t = text.slice(start, end);
  return part(text, kind, start, end, { style: 'digits', padded: kind === 'year' ? t.length === 2 : t.length === 2 && t.startsWith('0') });
}

// ---------- ISO and numeric dates ----------

/** True when a digit run at i starts a clean token: not glued to a digit, letter or a longer dotted chain. */
function cleanStart(text: string, i: number): boolean {
  const prev = text[i - 1];
  if (prev === undefined) return true;
  if (isDigit(prev) || isLetter(prev)) return false;
  if ((prev === '.' || prev === '/' || prev === '-' || prev === ',') && isDigit(text[i - 2])) return false;
  return true;
}

/** A day number in front of a month name: glued to a letter or digit chain is not a day. */
function dayStartOk(text: string, s: number): boolean {
  const prev = text[s - 1];
  if (prev === undefined) return true;
  if (isDigit(prev) || isLetter(prev)) return false;
  if ((prev === '.' || prev === ',') && isDigit(text[s - 2])) return false;
  return true;
}

function cleanEnd(text: string, j: number, sep: string): boolean {
  const c = text[j];
  if (c === undefined) return true;
  if (isDigit(c) || isLetter(c)) return false;
  if ((c === sep || c === '.' || c === '/') && isDigit(text[j + 1])) return false;
  if (c === '-' && isDigit(text[j + 1])) return false;
  return true;
}

/** Words that introduce a date in German: bis zum 31.12. */
const DE_DATE_LEAD = new Set(['am', 'bis', 'zum', 'vom', 'ab', 'dem', 'vor', 'nach', 'seit', 'spätestens', 'bis', 'zwischen']);

function findNumericDates(text: string, lang: Lang, p: Profile, mask: Mask, out: Cand[]): void {
  const n = text.length;
  let i = 0;
  while (i < n) {
    if (!isDigit(text[i]) || mask[i] === 1) {
      i++;
      continue;
    }
    const e1 = readDigits(text, i);
    const len1 = e1 - i;
    const sep = text[e1];
    if (!cleanStart(text, i) || (sep !== '-' && sep !== '/' && sep !== '.') || !isDigit(text[e1 + 1]) || len1 > 4) {
      i = e1;
      continue;
    }
    const e2 = readDigits(text, e1 + 1);
    const len2 = e2 - e1 - 1;
    if (len2 < 1 || len2 > 2 || text[e2] !== sep || !isDigit(text[e2 + 1])) {
      // Year and month only: 2026-04
      if (len1 === 4 && len2 === 2 && sep === '-' && cleanEnd(text, e2, sep)) {
        const y = Number(text.slice(i, e1));
        const m = Number(text.slice(e1 + 1, e2));
        if (y >= 1000 && m >= 1 && m <= 12 && !isClaimed(mask, i, e2)) {
          out.push({
            fact: mkFact('date', dateOf(y, m, undefined), text.slice(i, e2), i),
            d: { t: 'date', parts: [numPart(text, 'year', i, e1), numPart(text, 'month', e1 + 1, e2)] },
          });
          claim(mask, i, e2);
          i = e2;
          continue;
        }
      }
      // German day and month with a closing dot: bis zum 31.12. (no year).
      if (lang === 'de' && p.decimal === ',' && sep === '.' && len1 <= 2 && len2 >= 1 && len2 <= 2 && text[e2] === '.') {
        const day = Number(text.slice(i, e1));
        const month = Number(text.slice(e1 + 1, e2));
        const after = text[e2 + 1];
        if (
          month >= 1 && month <= 12 && day >= 1 && day <= daysIn(undefined, month) &&
          !isDigit(after) && !isLetter(after) && !isClaimed(mask, i, e2 + 1) &&
          DE_DATE_LEAD.has(wordBefore(text, i))
        ) {
          out.push({
            fact: mkFact('date', dateOf(undefined, month, day), text.slice(i, e2 + 1), i),
            d: { t: 'date', parts: [numPart(text, 'day', i, e1), numPart(text, 'month', e1 + 1, e2)] },
          });
          claim(mask, i, e2 + 1);
          i = e2 + 1;
          continue;
        }
      }
      i = e1;
      continue;
    }
    const e3 = readDigits(text, e2 + 1);
    const len3 = e3 - e2 - 1;
    if (!cleanEnd(text, e3, sep) || isClaimed(mask, i, e3)) {
      i = e3;
      continue;
    }
    const a = Number(text.slice(i, e1));
    const b = Number(text.slice(e1 + 1, e2));
    const c = Number(text.slice(e2 + 1, e3));
    const quote = text.slice(i, e3);
    if (len1 === 4 && len3 >= 1 && len3 <= 2 && a >= 1000) {
      // Year first.
      if (validDate(a, b, c)) {
        out.push({
          fact: mkFact('date', dateOf(a, b, c), quote, i),
          d: { t: 'date', parts: [numPart(text, 'year', i, e1), numPart(text, 'month', e1 + 1, e2), numPart(text, 'day', e2 + 1, e3)] },
        });
        claim(mask, i, e3);
        const t = isoTimeAfter(text, e3, lang);
        if (t !== undefined) {
          out.push(t.cand);
          claim(mask, t.cand.fact.start, t.end);
        }
      }
      i = e3;
      continue;
    }
    if (len1 <= 2 && (len3 === 4 || (len3 === 2 && sep === '/'))) {
      const year = len3 === 4 ? c : 2000 + c;
      if (len3 === 4 && year < 1000) {
        i = e3;
        continue;
      }
      const dmy = validDate(year, b, a);
      const mdy = validDate(year, a, b);
      const order = p.dateOrder;
      let day = a;
      let month = b;
      let amb: { reason: string; candidates: string[] } | undefined;
      let dayFirst = true;
      if (order === 'dmy') {
        if (!dmy) {
          i = e3;
          continue;
        }
      } else if (order === 'mdy') {
        if (!mdy) {
          i = e3;
          continue;
        }
        day = b;
        month = a;
        dayFirst = false;
      } else if (dmy && mdy && a !== b) {
        const first = dateOf(year, a, b);
        const second = dateOf(year, b, a);
        amb = {
          reason: `${quote} is day first or month first`,
          candidates: lang === 'en' ? [first, second] : [second, first],
        };
        day = lang === 'en' ? b : a;
        month = lang === 'en' ? a : b;
        dayFirst = lang !== 'en';
      } else if (mdy && !dmy) {
        day = b;
        month = a;
        dayFirst = false;
      } else if (!dmy) {
        i = e3;
        continue;
      }
      const dp = numPart(text, 'day', dayFirst ? i : e1 + 1, dayFirst ? e1 : e2);
      const mp = numPart(text, 'month', dayFirst ? e1 + 1 : i, dayFirst ? e2 : e1);
      const yp = numPart(text, 'year', e2 + 1, e3);
      const parts = dayFirst ? [dp, mp, yp] : [mp, dp, yp];
      out.push({
        fact: mkFact('date', dateOf(year, month, day), quote, i, undefined, amb),
        d: { t: 'date', parts },
      });
      claim(mask, i, e3);
      i = e3;
      continue;
    }
    i = e3;
  }
}

/** A time right after an ISO date: 2026-04-03T10:30:00Z. */
function isoTimeAfter(text: string, pos: number, lang: Lang): { cand: Cand; end: number } | undefined {
  if (text[pos] !== 'T' && text[pos] !== 't') return undefined;
  const r = clockAt(text, pos + 1, lang, true);
  if (r === undefined) return undefined;
  let end = r.end;
  // Time zone: Z, +02:00, -0500
  if (text[end] === 'Z' || text[end] === 'z') end++;
  else if ((text[end] === '+' || text[end] === '-') && isDigit(text[end + 1]) && isDigit(text[end + 2])) {
    end += 3;
    if (text[end] === ':' && isDigit(text[end + 1]) && isDigit(text[end + 2])) end += 3;
    else if (isDigit(text[end]) && isDigit(text[end + 1])) end += 2;
  }
  return { cand: r.cand, end };
}

// ---------- Dates with month names ----------

interface DayRef {
  start: number;
  /** End of the quote part, including the ordinal suffix. */
  end: number;
  day: number;
  digitsEnd: number;
}

const EN_SUFFIX = ['st', 'nd', 'rd', 'th'];

function suffixLenBefore(text: string, q: number, lang: Lang): number {
  if (lang === 'de') return text[q - 1] === '.' ? 1 : 0;
  const two = text.slice(q - 2, q).toLowerCase();
  if (lang === 'en') return EN_SUFFIX.includes(two) ? 2 : 0;
  if (lang === 'fr') {
    if (two === 'er' || two === 're') return 2;
    return 0;
  }
  return 0;
}

function dayBefore(text: string, ms: number, lang: Lang): DayRef | undefined {
  let p = ms;
  if (isGap(text[p - 1])) p--;
  else if (!(lang === 'de' && text[p - 1] === '.')) return undefined;
  if (lang === 'es' && text.slice(p - 2, p).toLowerCase() === 'de' && isGap(text[p - 3])) p -= 3;
  else if (lang === 'en' && text.slice(p - 2, p).toLowerCase() === 'of' && isGap(text[p - 3])) p -= 3;
  const suf = suffixLenBefore(text, p, lang);
  const q = p - suf;
  let s = q;
  while (isDigit(text[s - 1])) s--;
  const len = q - s;
  if (len < 1 || len > 2) return undefined;
  if (!dayStartOk(text, s)) return undefined;
  return { start: s, end: p, day: Number(text.slice(s, q)), digitsEnd: q };
}

function dayAfter(text: string, pos: number, lang: Lang): DayRef | undefined {
  if (!isGap(text[pos])) return undefined;
  const s = pos + 1;
  const e = readDigits(text, s);
  const len = e - s;
  if (len < 1 || len > 2) return undefined;
  let end = e;
  if (lang === 'en') {
    const suf = text.slice(e, e + 2).toLowerCase();
    if (EN_SUFFIX.includes(suf)) end = e + 2;
  }
  if (isDigit(text[end]) || isLetter(text[end])) return undefined;
  if ((text[end] === '.' || text[end] === ',') && isDigit(text[end + 1])) return undefined;
  return { start: s, end, day: Number(text.slice(s, e)), digitsEnd: e };
}

function yearAfter(text: string, pos: number, lang: Lang): { start: number; end: number; year: number } | undefined {
  let p = pos;
  if (lang === 'en' && text[p] === ',') p++;
  if (!isGap(text[p])) return undefined;
  p++;
  if (lang === 'es') {
    const w = text.slice(p, letterEnd(text, p)).toLowerCase();
    if ((w === 'de' || w === 'del') && isGap(text[p + w.length])) p += w.length + 1;
  }
  if (!isDigit(text[p])) return undefined;
  const e = readDigits(text, p);
  if (e - p !== 4) return undefined;
  if (isLetter(text[e]) || ((text[e] === '.' || text[e] === ',') && isDigit(text[e + 1]))) return undefined;
  const year = Number(text.slice(p, e));
  if (year < 1000) return undefined;
  return { start: p, end: e, year };
}

const RANGE_WORDS: Record<Lang, string[]> = {
  en: ['to', 'through', 'and'],
  de: ['bis', 'und'],
  fr: ['au', 'à', 'et'],
  es: ['al', 'a', 'y'],
};

function rangeBefore(text: string, dayStart: number, lang: Lang): DayRef | undefined {
  let q = dayStart;
  while (isGap(text[q - 1])) q--;
  const c = text[q - 1];
  if (c === '-' || c === '\u2013' || c === '\u2014') {
    q--;
    while (isGap(text[q - 1])) q--;
  } else {
    if (q === dayStart || !isGap(text[dayStart - 1])) return undefined;
    const e = q;
    let s = q;
    while (isLetter(text[s - 1])) s--;
    const w = text.slice(s, e).toLowerCase();
    if (!RANGE_WORDS[lang].includes(w) || !isGap(text[s - 1])) return undefined;
    q = s;
    while (isGap(text[q - 1])) q--;
  }
  const dotLen = lang === 'de' && text[q - 1] === '.' ? 1 : 0;
  const base = q - dotLen;
  const suf = dotLen === 0 ? suffixLenBefore(text, base, lang) : 0;
  const dEnd = base - suf;
  let s = dEnd;
  while (isDigit(text[s - 1])) s--;
  const len = dEnd - s;
  if (len < 1 || len > 2 || !dayStartOk(text, s)) return undefined;
  return { start: s, end: base, day: Number(text.slice(s, dEnd)), digitsEnd: dEnd };
}

function findNamedDates(text: string, lang: Lang, mask: Mask, out: Cand[]): void {
  const months = monthTable(lang);
  const n = text.length;
  const units = unitTable(lang);
  let i = 0;
  while (i < n) {
    if (!isLetter(text[i]) || isLetter(text[i - 1]) || mask[i] === 1) {
      i++;
      continue;
    }
    const e = letterEnd(text, i);
    const word = text.slice(i, e);
    const key = word.toLowerCase();
    const mf = months.get(key);
    if (mf === undefined || (monthNeedsCapital(lang, key) && !startsUpper(word))) {
      i = e;
      continue;
    }
    const ms = i;
    let me = e;
    const dot = mf.abbr && text[e] === '.';
    if (dot) me = e + 1;
    const monthPart = (): DatePart =>
      part(text, 'month', ms, me, { style: mf.abbr ? 'abbr' : 'name', dot });
    i = e;

    const before = dayBefore(text, ms, lang);
    if (before !== undefined) {
      const yr = yearAfter(text, me, lang);
      const year = yr?.year;
      if (!validDate(year, mf.month, before.day)) continue;
      const end = yr?.end ?? me;
      if (isClaimed(mask, before.start, end)) continue;
      const dayPart = part(text, 'day', before.start, before.end, { style: 'digits', padded: text[before.start] === '0' && before.digitsEnd - before.start === 2 });
      const parts: DatePart[] = [dayPart, monthPart()];
      if (yr !== undefined) parts.push(part(text, 'year', yr.start, yr.end, { style: 'digits' }));
      out.push({
        fact: mkFact('date', dateOf(year, mf.month, before.day), text.slice(before.start, end), before.start),
        d: { t: 'date', parts },
      });
      claim(mask, before.start, end);
      // Range: 3-5 April 2026 gives the first date too.
      const first = rangeBefore(text, before.start, lang);
      if (first !== undefined && validDate(year, mf.month, first.day) && !isClaimed(mask, first.start, first.end)) {
        out.push({
          fact: mkFact('date', dateOf(year, mf.month, first.day), text.slice(first.start, first.end), first.start),
          d: { t: 'date', parts: [part(text, 'day', first.start, first.end, { style: 'digits' })] },
        });
        claim(mask, first.start, first.end);
      }
      i = end;
      continue;
    }

    if (lang === 'en') {
      const d = dayAfter(text, me, lang);
      if (d !== undefined) {
        // 'April 30 days' is a length of time, not a date.
        let k = d.end;
        if (isGap(text[k])) k++;
        const nextWord = text.slice(k, letterEnd(text, k)).toLowerCase();
        const lengthOfTime = nextWord !== '' && (units.has(nextWord) || nextWord === 'percent');
        if (!lengthOfTime && text[d.end] !== '%') {
          const yr = yearAfter(text, d.end, lang);
          const year = yr?.year;
          if (validDate(year, mf.month, d.day)) {
            const end = yr?.end ?? d.end;
            if (!isClaimed(mask, ms, end)) {
              const parts: DatePart[] = [
                monthPart(),
                part(text, 'day', d.start, d.end, { style: 'digits', padded: text[d.start] === '0' && d.digitsEnd - d.start === 2 }),
              ];
              if (yr !== undefined) parts.push(part(text, 'year', yr.start, yr.end, { style: 'digits' }));
              out.push({
                fact: mkFact('date', dateOf(year, mf.month, d.day), text.slice(ms, end), ms),
                d: { t: 'date', parts },
              });
              claim(mask, ms, end);
              i = end;
              continue;
            }
          }
        }
      }
    }

    const yr = yearAfter(text, me, lang);
    if (yr !== undefined && !isClaimed(mask, ms, yr.end)) {
      out.push({
        fact: mkFact('date', dateOf(yr.year, mf.month, undefined), text.slice(ms, yr.end), ms),
        d: { t: 'date', parts: [monthPart(), part(text, 'year', yr.start, yr.end, { style: 'digits' })] },
      });
      claim(mask, ms, yr.end);
      i = yr.end;
    }
  }
}

export function findDates(text: string, lang: Lang, profile: Profile, mask: Mask): Cand[] {
  const out: Cand[] = [];
  findNumericDates(text, lang, profile, mask, out);
  findNamedDates(text, lang, mask, out);
  return out;
}

/** An ISO date written exactly as the whole text, as in a date node. */
export function parseIsoExact(text: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (m === null) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return validDate(y, mo, d) ? dateOf(y, mo, d) : undefined;
}
