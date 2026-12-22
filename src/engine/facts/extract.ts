import type { Block, BlockKind, Fact, Lang, PageLocale } from '../types';
import { findCodes } from './codes';
import { findDates } from './dates';
import { findIdioms } from './idioms';
import type { Cand } from './internal';
import { mkFact } from './internal';
import { findPlainLinks, hrefFacts } from './links';
import { monthTable } from './lexicon';
import { findNumTokens, type NumTok } from './numtokens';
import { profileOf } from './profile';
import { extractQuantities } from './quantity';
import { claim, isGap, letterEnd, newMask } from './scan';
import { dayPartAfter, findClocks, hoursInPart } from './times';

/** End of a list number or section number at the start of a block, which is not a fact. */
function leadingNumbering(text: string, kind: BlockKind, monthNames: Map<string, unknown>): number {
  let i = 0;
  while (i < text.length && (isGap(text[i]) || text[i] === '\t')) i++;
  const rest = text.slice(i, i + 24);
  const pattern = kind === 'heading' ? /^(?:\d{1,2}(?:\.\d{1,3}){1,5}\.?|\d{1,2}[.)])[ \u00a0]+(?=\S)/ : /^\d{1,3}[.)][ \u00a0]+(?=\S)/;
  const m = pattern.exec(rest);
  if (m === null) return 0;
  const end = i + m[0].length;
  const word = text.slice(end, letterEnd(text, end)).toLowerCase();
  if (monthNames.has(word)) return 0;
  return end;
}

const CLOCK_RANGE = /^[ \t\u00a0\u202f]*(?:-|\u2013|\u2014|bis|to|à|au|a|al|hasta)[ \t\u00a0\u202f]*$/i;

/** 'von 9 bis 17.30 Uhr': a bare hour before a range to a clock time with Uhr, h or horas is a time too. */
function inheritClockMarkers(text: string, cands: Cand[]): void {
  const timed = cands.filter((c) => c.fact.type === 'time' && c.d.t === 'time' && c.d.marker !== undefined && !c.d.ampm);
  for (const t of timed) {
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i] as Cand;
      const f = c.fact;
      if (f.type !== 'number' || f.end >= t.fact.start) continue;
      const hm = /^(\d{1,2})(?:[.:](\d{2}))?$/.exec(f.quote);
      if (hm === null || f.ambiguous !== undefined) continue;
      if (!CLOCK_RANGE.test(text.slice(f.end, t.fact.start))) continue;
      const hour = Number(hm[1]);
      const minute = hm[2] ?? '00';
      if (hour > 24 || Number(minute) > 59 || (hour === 24 && minute !== '00')) continue;
      cands[i] = {
        fact: { ...f, type: 'time', value: `${String(hour).padStart(2, '0')}:${minute}` },
        d: { t: 'time', hour: { start: f.start, end: f.end, text: f.quote }, ampm: false, word: false },
      };
    }
  }
}

/**
 * '1:30-3:00 pm': the am or pm after a range belongs to its start as well. A start that is later on the
 * 12 hour dial than the end is the other half of the day (11:00-1:00 pm is 11 am to 1 pm).
 */
function inheritMeridian(text: string, cands: Cand[]): void {
  const order = cands.map((c, i) => ({ c, i })).sort((a, b) => a.c.fact.start - b.c.fact.start);
  for (let k = 1; k < order.length; k++) {
    const end = order[k]?.c;
    const startIdx = order[k - 1]?.i;
    if (end === undefined || startIdx === undefined) continue;
    const start = cands[startIdx] as Cand;
    if (end.d.t !== 'time' || start.d.t !== 'time') continue;
    if (!end.d.ampm || start.d.ampm || start.d.word || start.d.marker !== undefined || start.d.seconds !== undefined) continue;
    if (start.fact.ambiguous !== undefined || end.fact.ambiguous !== undefined) continue;
    if (!CLOCK_RANGE.test(text.slice(start.fact.end, end.fact.start))) continue;
    const eh = Number(end.fact.value.slice(0, 2));
    if (!/^\d{1,2}(?::\d{2})?$/.test(start.fact.quote)) continue;
    const startHour = Number(start.fact.quote.split(':')[0]);
    if (startHour < 1 || startHour > 12) continue;
    const pm = eh >= 12;
    const flip = (startHour % 12) > (eh % 12);
    const h24 = (startHour % 12) + (pm !== flip ? 12 : 0);
    cands[startIdx] = { ...start, fact: { ...start.fact, value: `${String(h24).padStart(2, '0')}:${start.fact.value.slice(3, 5)}` } };
  }
}

/**
 * A part of the day after an hour settles am or pm: 9 Uhr abends is 21:00, 7 heures du soir is 19:00,
 * 'a las 7 de la mañana' and 'at 7 in the evening' are times too, and '12 noon' is one time. An hour that the
 * part of the day contradicts (15 Uhr morgens), or one that stays open (6 Uhr nachts), is ambiguous.
 */
function applyDayPart(text: string, cands: Cand[], lang: Lang): void {
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i] as Cand;
    const f = c.fact;
    if (f.ambiguous !== undefined || c.href === true) continue;
    let hour: number;
    let minute = '00';
    let detail: Cand['d'];
    if (f.type === 'time' && c.d.t === 'time') {
      if (c.d.ampm || c.d.word || c.d.seconds !== undefined) continue;
      hour = Number(f.value.slice(0, 2));
      minute = f.value.slice(3, 5);
      detail = { ...c.d, word: true };
    } else if (f.type === 'number' && f.unit === undefined && /^\d{1,2}$/.test(f.quote) && f.value === f.quote) {
      hour = Number(f.value);
      if (hour < 1 || hour > 12) continue;
      detail = { t: 'time', hour: { start: f.start, end: f.end, text: f.quote }, ampm: false, word: true };
      if (lang === 'en' && hour === 12) {
        const nm = /^[ \u00a0](noon|midnight)(?![\p{L}])/iu.exec(text.slice(f.end, f.end + 12));
        if (nm !== null) {
          const end = f.end + nm[0].length;
          cands[i] = { fact: mkFact('time', nm[1]?.toLowerCase() === 'noon' ? '12:00' : '00:00', text.slice(f.start, end), f.start), d: detail };
          continue;
        }
      }
    } else continue;
    const dp = dayPartAfter(text, f.end, lang);
    if (dp === undefined) continue;
    const hours = hoursInPart(hour, dp.part);
    const quote = text.slice(f.start, dp.end);
    const values = (hours.length > 0 ? hours : [hour]).map((h) => `${String(h).padStart(2, '0')}:${minute}`);
    const amb =
      hours.length === 1
        ? undefined
        : { reason: hours.length === 0 ? 'the hour and the part of the day disagree' : 'the hour and the part of the day leave am or pm open', candidates: values };
    cands[i] = { fact: mkFact('time', values[0] as string, quote, f.start, undefined, amb), d: detail };
  }
}

/** Candidates with their detail, in the order of the text. Link facts come first on a tie. */
/** "thirty (30) days": a number word followed by the same number in digits and brackets is one number. */
function mergeRepeatedNumbers(text: string, toks: NumTok[]): NumTok[] {
  const out: NumTok[] = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i] as NumTok;
    const b = toks[i + 1];
    if (
      b !== undefined &&
      a.kind === 'word' &&
      b.kind === 'digits' &&
      a.amb === undefined &&
      b.amb === undefined &&
      !a.neg &&
      !b.neg &&
      a.value === b.value &&
      /^[ \t\u00a0]?\($/.test(text.slice(a.end, b.start)) &&
      text[b.end] === ')'
    ) {
      out.push({ ...a, end: b.end + 1, attached: '', parenGap: text.slice(a.end, b.start - 1) });
      i++;
    } else {
      out.push(a);
    }
  }
  return out;
}

export function extractCands(block: Pick<Block, 'text' | 'kind' | 'spans'>, locale: PageLocale): Cand[] {
  const text = block.text;
  const profile = profileOf(locale);
  const lang = locale.lang;
  const mask = newMask(text.length);
  const out: Cand[] = [];

  const hrefs = block.kind === 'code' && block.spans.length === 0 ? [] : hrefFacts(block as Block);
  out.push(...hrefs);

  for (const c of findPlainLinks(text, mask)) {
    const inLink = hrefs.some((h) => c.fact.start >= h.fact.start && c.fact.end <= h.fact.end);
    if (!inLink) out.push(c);
  }

  // A list or section number at the start of a block (2.8.1 Scope) is not a fact, not even a version.
  const lead = block.kind !== 'code' ? leadingNumbering(text, block.kind, monthTable(lang)) : 0;
  if (lead > 0) claim(mask, 0, lead);
  out.push(...findCodes(text, mask));

  if (block.kind !== 'code') {
    out.push(...findIdioms(text, lang, mask));
    out.push(...findDates(text, lang, profile, mask));
    for (const c of findClocks(text, lang, mask)) out.push(c);
    const toks = mergeRepeatedNumbers(text, findNumTokens(text, lang, profile, mask));
    out.push(...extractQuantities(toks, { text, lang, profile, mask }));
  }

  inheritClockMarkers(text, out);
  inheritMeridian(text, out);
  applyDayPart(text, out, lang);

  // 'rund um die Uhr (24/7)': the words and the figures say the same thing once.
  // Only when the figure is a 24/7 form, or is the whole bracket after the words: '(24 hours)', then nothing but punctuation.
  const roundClock = (c: Cand): boolean => c.fact.type === 'duration' && c.fact.value === '1440' && /^(?:(?:around|round)[- ]the[- ]clock|rund[- ]um[- ]die[- ]uhr)$/i.test(c.fact.quote);
  const dayLength = (c: Cand): boolean => !roundClock(c) && c.fact.type === 'duration' && c.fact.value === '1440' && c.fact.unit === 'minute';
  const NEXT_TO = /^[ \u00a0]*\(?[ \u00a0]*$/;
  const figureForm = (o: Cand): boolean => /^24[ \u00a0]?\/[ \u00a0]?7/.test(text.slice(o.fact.start, o.fact.start + 8)) || /^\d{1,2}[ \u00a0]?h[ \u00a0]?\/[ \u00a0]?24/i.test(text.slice(o.fact.start, o.fact.start + 8));
  const figureEnd = (o: Cand): number => o.fact.start + (/^24[ \u00a0]?\/[ \u00a0]?7/.exec(text.slice(o.fact.start, o.fact.start + 8))?.[0].length ?? o.fact.end - o.fact.start);
  const wholeBracket = (o: Cand): boolean => /^\)[ \u00a0]*[.,;:!?]?[ \u00a0]*$/.test(text.slice(o.fact.end)) && /\([ \u00a0]*$/.test(text.slice(0, o.fact.start));
  const kept0 = out.filter(
    (c) =>
      !roundClock(c) ||
      !out.some(
        (o) =>
          dayLength(o) &&
          (figureForm(o) || wholeBracket(o)) &&
          ((o.fact.start >= c.fact.end && NEXT_TO.test(text.slice(c.fact.end, o.fact.start))) || (figureEnd(o) <= c.fact.start && /^[ \u00a0]*[)]?[ \u00a0,;:]*$/.test(text.slice(figureEnd(o), c.fact.start)))),
      ),
  );

  const sorted = kept0.sort((a, b) => {
    if (a.fact.start !== b.fact.start) return a.fact.start - b.fact.start;
    if ((a.href === true) !== (b.href === true)) return a.href === true ? -1 : 1;
    return a.fact.end - b.fact.end;
  });

  // Defensive: facts other than link facts never overlap, and every quote is the text it names.
  const kept: Cand[] = [];
  let lastEnd = 0;
  for (const c of sorted) {
    const f = c.fact;
    if (text.slice(f.start, f.end) !== f.quote || f.end <= f.start) continue;
    if (c.href === true) {
      kept.push(c);
      continue;
    }
    if (f.start < lastEnd) continue;
    kept.push(c);
    lastEnd = f.end;
  }
  return kept;
}

/** Facts of one block, sorted by start and non-overlapping, apart from facts of link marks. */
export function extractFacts(block: Block, locale: PageLocale): Fact[] {
  return extractCands(block, locale).map((c) => c.fact);
}
