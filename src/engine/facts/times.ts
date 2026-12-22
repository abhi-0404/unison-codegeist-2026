import type { Lang } from '../types';
import type { Cand, Span } from './internal';
import { mkFact } from './internal';
import { NOON_WORDS } from './lexicon';
import { foldWord, numberWords } from './numwords';
import { claim, isClaimed, isDigit, isGap, isLetter, letterEnd, type Mask } from './scan';

const MARKERS: Record<Lang, string[]> = {
  en: [],
  de: ['uhr', 'h'],
  fr: ['h', 'heures', 'heure'],
  es: ['h', 'horas', 'hs'],
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

function span(text: string, start: number, end: number): Span {
  return { start, end, text: text.slice(start, end) };
}

function twoDigits(text: string, p: number): boolean {
  return isDigit(text[p]) && isDigit(text[p + 1]) && !isDigit(text[p + 2]);
}

/**
 * Reads a clock time that starts at i: 14:30, 14:30:15, 2:30 pm, 14.30 Uhr.
 * `iso` accepts only the plain colon form, for the part after an ISO date.
 */
export function clockAt(text: string, i: number, lang: Lang, iso = false): { cand: Cand; end: number } | undefined {
  let e1 = i;
  while (isDigit(text[e1]) && e1 - i < 3) e1++;
  const hLen = e1 - i;
  if (hLen < 1 || hLen > 2) return undefined;
  const colon = text[e1] === ':';
  const dot = text[e1] === '.' && !iso;
  if (!colon && !dot) return undefined;
  if (!twoDigits(text, e1 + 1)) return undefined;
  const hour = Number(text.slice(i, e1));
  const minute = Number(text.slice(e1 + 1, e1 + 3));
  let end = e1 + 3;
  let secSpan: Span | undefined;
  let sec = 0;
  if (colon && text[end] === ':' && twoDigits(text, end + 1)) {
    sec = Number(text.slice(end + 1, end + 3));
    secSpan = span(text, end, end + 3);
    end += 3;
    if (iso && text[end] === '.' && isDigit(text[end + 1])) {
      end++;
      while (isDigit(text[end])) end++;
    }
  }
  if (isDigit(text[end]) || (text[end] === ':' && isDigit(text[end + 1]))) return undefined;
  if (minute > 59 || sec > 59) return undefined;
  if (hour > 24 || (hour === 24 && (minute !== 0 || sec !== 0))) return undefined;

  let marker: Span | undefined;
  let ampm = false;
  let pm = false;
  if (!iso) {
    let p = end;
    if (isGap(text[p])) p++;
    const we = letterEnd(text, p);
    const w = text.slice(p, we).toLowerCase();
    if (w !== '' && MARKERS[lang].includes(w)) {
      marker = span(text, p, we);
    } else {
      const c = text[p]?.toLowerCase();
      if (c === 'a' || c === 'p') {
        let j = p + 1;
        let dots = false;
        if (text[j] === '.') {
          dots = true;
          j++;
          if (isGap(text[j])) j++;
        }
        if (text[j]?.toLowerCase() === 'm' && !(lang === 'de' && !dots && c === 'a')) {
          j++;
          if (dots && text[j] === '.') j++;
          if (!isLetter(text[j]) && !isDigit(text[j])) {
            marker = span(text, p, j);
            ampm = true;
            pm = c === 'p';
          }
        }
      }
    }
  }
  if (dot && marker === undefined) return undefined;
  if (ampm && (hour < 1 || hour > 12)) {
    // 14:30 pm: a 24-hour time with a stray marker.
    marker = undefined;
    ampm = false;
  }
  const quoteEnd = marker?.end ?? end;
  let h = hour;
  if (ampm) h = (hour % 12) + (pm ? 12 : 0);
  const value = `${pad2(h)}:${pad2(minute)}`;
  let amb: { reason: string; candidates: string[] } | undefined;
  if (sec !== 0) amb = { reason: 'the time has seconds, which a time fact does not hold', candidates: [`${value}:${pad2(sec)}`] };
  const quote = text.slice(i, quoteEnd);
  const detail: Cand['d'] = {
    t: 'time',
    hour: span(text, i, e1),
    minute: span(text, e1 + 1, e1 + 3),
    ampm,
    word: false,
  };
  if (marker !== undefined) detail.marker = marker;
  if (secSpan !== undefined) detail.seconds = secSpan;
  return { cand: { fact: mkFact('time', value, quote, i, undefined, amb), d: detail }, end: quoteEnd };
}

function cleanClockStart(text: string, i: number): boolean {
  const prev = text[i - 1];
  if (prev === undefined) return true;
  if (isDigit(prev) || isLetter(prev)) return false;
  if ((prev === ':' || prev === '.' || prev === ',') && isDigit(text[i - 2])) return false;
  return true;
}

export type DayPart = 'am' | 'pm' | 'night';

/**
 * Words after an hour that name the part of the day: um 9 Uhr abends, a las 7 de la mañana, à 7 heures du soir,
 * at 7 in the evening. 'night' covers the hours around midnight.
 */
const DAY_PARTS: Record<Lang, { re: RegExp; part: (m: RegExpExecArray) => DayPart }[]> = {
  de: [
    {
      re: /^[ \u00a0]+(?:(?:am|in der) (nachmittag|abend|vormittag|morgen|mittag)|(nachmittags|abends|vormittags|morgens|mittags|früh)|(nachts)|in der (nacht))(?![\p{L}])/iu,
      part: (m) => {
        const w = ((m[1] ?? m[2] ?? m[3] ?? m[4]) as string).toLowerCase();
        if (w.startsWith('nacht')) return 'night';
        return /^(?:vormittag|morgen|früh)/.test(w) ? 'am' : 'pm';
      },
    },
  ],
  en: [
    {
      re: /^[ \u00a0]+(?:in the (morning|afternoon|evening)|(at night|tonight))(?![\p{L}])/iu,
      part: (m) => (m[2] !== undefined ? 'night' : (m[1] as string).toLowerCase() === 'morning' ? 'am' : 'pm'),
    },
  ],
  fr: [
    {
      re: /^[ \u00a0]+(?:du (matin|soir)|de l['\u2019](après-midi|apres-midi)|de la (nuit))(?![\p{L}])/iu,
      part: (m) => (m[3] !== undefined ? 'night' : (m[1] ?? '').toLowerCase() === 'matin' ? 'am' : 'pm'),
    },
  ],
  es: [
    {
      re: /^[ \u00a0]+(?:de|por|en) la (mañana|tarde|noche|madrugada)(?![\p{L}])/iu,
      part: (m) => {
        const w = (m[1] as string).toLowerCase();
        return w === 'noche' ? 'night' : w === 'tarde' ? 'pm' : 'am';
      },
    },
  ],
};

export function dayPartAfter(text: string, pos: number, lang: Lang): { end: number; part: DayPart } | undefined {
  const rest = text.slice(pos, pos + 40);
  for (const d of DAY_PARTS[lang]) {
    const m = d.re.exec(rest);
    if (m !== null) return { end: pos + m[0].length, part: d.part(m) };
  }
  return undefined;
}

/**
 * The 24 hour values an hour can have in a part of the day. One value settles it, several stay ambiguous,
 * none means the hour and the part of the day disagree (15 Uhr morgens).
 */
export function hoursInPart(hour: number, part: DayPart): number[] {
  if (hour < 0 || hour > 24) return [];
  if (part === 'am') {
    if (hour >= 1 && hour <= 11) return [hour];
    if (hour === 12) return [0, 12];
    return hour === 0 ? [0] : [];
  }
  if (part === 'pm') {
    if (hour >= 1 && hour <= 11) return [hour + 12];
    return hour === 12 || (hour >= 13 && hour <= 23) ? [hour] : [];
  }
  if (hour === 12 || hour === 0) return [0];
  if (hour >= 1 && hour <= 5) return [hour];
  if (hour >= 6 && hour <= 8) return [hour, hour + 12];
  if (hour >= 9 && hour <= 11) return [hour + 12];
  return hour >= 20 && hour <= 23 ? [hour] : [];
}

/**
 * Spoken clock times: 'halb acht' (7:30), 'Viertel nach drei' (3:15), 'Viertel vor neun' (8:45),
 * 'half past seven', 'quarter past three', 'quarter to nine'. The 12 hour clock is not named, so both
 * readings are listed, unless a part of the day follows (am Nachmittag, in the evening).
 */
function spokenClock(text: string, i: number, lang: Lang): { end: number; value: string; candidates: string[] } | undefined {
  if (lang !== 'de' && lang !== 'en') return undefined;
  const w = text.slice(i, letterEnd(text, i)).toLowerCase();
  let p = letterEnd(text, i);
  let minute: 15 | 30 | 45;
  let shift = 0;
  if (lang === 'de') {
    if (w === 'halb') {
      minute = 30;
      shift = -1;
    } else if (w === 'viertel') {
      if (!isGap(text[p]) || !isLetter(text[p + 1])) return undefined;
      const e = letterEnd(text, p + 1);
      const k = text.slice(p + 1, e).toLowerCase();
      if (k === 'nach') minute = 15;
      else if (k === 'vor') {
        minute = 45;
        shift = -1;
      } else return undefined;
      p = e;
    } else return undefined;
  } else {
    if (w === 'half' || w === 'quarter') {
      if (!isGap(text[p])) return undefined;
      const e = letterEnd(text, p + 1);
      const k = text.slice(p + 1, e).toLowerCase();
      if (k === 'past') minute = w === 'half' ? 30 : 15;
      else if (k === 'to' && w === 'quarter') {
        minute = 45;
        shift = -1;
      } else return undefined;
      p = e;
    } else return undefined;
  }
  if (!isGap(text[p])) return undefined;
  let hour: number | undefined;
  let e = p + 1;
  if (isDigit(text[e])) {
    let d = e;
    while (isDigit(text[d])) d++;
    if (d - e > 2 || isDigit(text[d]) || text[d] === ':' || (text[d] === '.' && isDigit(text[d + 1]))) return undefined;
    hour = Number(text.slice(e, d));
    e = d;
  } else if (isLetter(text[e])) {
    e = letterEnd(text, e);
    const word = text.slice(p + 1, e).toLowerCase();
    const nw = numberWords(lang).get(word) ?? numberWords(lang).get(foldWord(word));
    hour = nw?.value;
  }
  if (hour === undefined || hour < 1 || hour > 12) return undefined;
  // German 'halb acht' counts toward the next hour, and so does 'Viertel vor': both name the hour before.
  const h12 = lang === 'de' && minute === 30 ? (hour + 10) % 12 + 1 : shift !== 0 ? ((hour + 10) % 12) + 1 : hour;
  const am = pad2(h12 % 12);
  const pm = pad2((h12 % 12) + 12);
  let end = e;
  let candidates = [`${am}:${minute}`, `${pm}:${minute}`];
  const dp = dayPartAfter(text, e, lang);
  if (dp !== undefined) {
    const hours = hoursInPart(h12, dp.part);
    if (hours.length > 0) {
      end = dp.end;
      candidates = hours.map((h) => `${pad2(h)}:${minute}`);
    }
  }
  return { end, value: candidates[0] as string, candidates };
}

export function findClocks(text: string, lang: Lang, mask: Mask): Cand[] {
  const out: Cand[] = [];
  const n = text.length;
  const noon = NOON_WORDS[lang];
  let i = 0;
  while (i < n) {
    if (mask[i] === 1) {
      i++;
      continue;
    }
    const c = text[i] as string;
    if (isDigit(c)) {
      let e = i;
      while (isDigit(text[e])) e++;
      if (cleanClockStart(text, i)) {
        const r = clockAt(text, i, lang);
        if (r !== undefined && !isClaimed(mask, i, r.end)) {
          out.push(r.cand);
          claim(mask, i, r.end);
          i = r.end;
          continue;
        }
      }
      i = e;
      continue;
    }
    if (isLetter(c) && !isLetter(text[i - 1])) {
      const e = letterEnd(text, i);
      const half = isClaimed(mask, i, e) ? undefined : spokenClock(text, i, lang);
      if (half !== undefined) {
        const quote = text.slice(i, half.end);
        out.push({
          fact: mkFact('time', half.value, quote, i, undefined, half.candidates.length > 1 ? { reason: 'the clock is not named (am or pm)', candidates: half.candidates } : undefined),
          d: { t: 'time', hour: span(text, i, half.end), ampm: false, word: true },
        });
        claim(mask, i, half.end);
        i = half.end;
        continue;
      }
      const w = text.slice(i, e).toLowerCase();
      const hit = noon.find((x) => x.word === w);
      // 'midi' is also a region (le Midi): only the lower case word is a time.
      if (hit !== undefined && !isDigit(text[i - 1]) && text[i - 1] !== '-' && text[e] !== '-' && (hit.lowerOnly !== true || text.slice(i, e) === w)) {
        const s = span(text, i, e);
        out.push({
          fact: mkFact('time', hit.value, s.text, i),
          d: { t: 'time', hour: s, ampm: false, word: true },
        });
        claim(mask, i, e);
      }
      i = e;
      continue;
    }
    i++;
  }
  return out;
}
