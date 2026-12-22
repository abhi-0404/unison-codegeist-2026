import type { Fact, Lang, PageLocale } from '../types';
import { cmpDec, scaleDec, shiftDec } from './decimal';
import { extractCands } from './extract';
import type { Cand, DatePart, NumStyle, Span } from './internal';
import {
  CURRENCY_WORDS,
  MONTH_OUT,
  MULTIPLIER_WORDS,
  NOON_WORDS,
  UNIT_BASE,
  UNIT_WORDS,
  type UnitKey,
} from './lexicon';
import { oneWord, wordFor } from './numwords';
import { type Profile, profileOf } from './profile';
import { matchCase, startsUpper } from './scan';

// ---------- helpers ----------

/** The single fact that spans the whole text, or undefined. */
function wholeCand(text: string, locale: PageLocale): Cand | undefined {
  const cands = extractCands({ text, kind: 'paragraph', spans: [] }, locale);
  if (cands.length !== 1) return undefined;
  const c = cands[0] as Cand;
  return c.fact.start === 0 && c.fact.end === text.length ? c : undefined;
}

function sameFact(a: Fact, b: Fact): boolean {
  return a.type === b.type && a.value === b.value && a.unit === b.unit && a.ambiguous === undefined;
}

function replaceSpans(quote: string, edits: { span: Span; text: string }[]): string {
  let out = quote;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start)) {
    out = out.slice(0, e.span.start) + e.text + out.slice(e.span.end);
  }
  return out;
}

function groupDigits(int: string, sep: string): string {
  let out = '';
  for (let i = 0; i < int.length; i++) {
    if (i > 0 && (int.length - i) % 3 === 0) out += sep;
    out += int[i];
  }
  return out;
}

/** Singular word forms: one for 1 everywhere, and below 2 in French. */
function isSingular(lang: Lang, value: string): boolean {
  if (lang === 'fr') {
    const n = Math.abs(Number(value));
    return n < 2;
  }
  return value === '1';
}

type NumMode = 'old' | 'locale' | 'plain';

function renderDigits(value: string, style: NumStyle | undefined, p: Profile, mode: NumMode): string {
  const neg = value.startsWith('-');
  const abs = neg ? value.slice(1) : value;
  const [ip = '0', fp = ''] = abs.split('.');
  let groupSep: string | undefined;
  let decSep = p.decimal as string;
  let frac = fp;
  let minusChar = '-';
  if (mode === 'old' && style !== undefined) {
    const lead = /^[-\u2212]?(\d*)/.exec(style.text)?.[1]?.length ?? 0;
    if (style.groupSep !== undefined) groupSep = style.groupSep;
    else if (lead < 4 && ip.length >= 5) groupSep = p.defaultGroup;
    if (style.decimalSep !== undefined) decSep = style.decimalSep;
    if (style.decimals >= 2 && frac.length < style.decimals) frac = frac.padEnd(style.decimals, '0');
    if (style.text.startsWith('\u2212')) minusChar = '\u2212';
  } else if (mode === 'locale') {
    if (ip.length >= 5) groupSep = p.defaultGroup;
  }
  const body = groupSep !== undefined && ip.length > 3 ? groupDigits(ip, groupSep) : ip;
  return (neg ? minusChar : '') + body + (frac === '' ? '' : decSep + frac);
}

/** Ways to write a value like the old number, in order of preference. */
function renderNumber(value: string, style: NumStyle | undefined, p: Profile, lang: Lang): string[] {
  const out: string[] = [];
  if (style?.kind === 'word' && !value.includes('.') && !value.startsWith('-')) {
    const w = wordFor(lang, Number(value));
    if (w !== undefined) {
      if (style.parenGap === undefined) out.push(matchCase(w, style.text));
      else {
        // 'thirty (30)' keeps its style: the word, then the number in digits in brackets.
        const open = style.text.indexOf('(');
        const asWritten = open > 0 ? style.text.slice(0, open).trimEnd() : style.text;
        out.push(`${matchCase(w, asWritten)}${style.parenGap}(${value})`);
      }
    }
  }
  for (const mode of ['old', 'locale', 'plain'] as const) {
    const r = renderDigits(value, style, p, mode);
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

// ---------- number, percent, money ----------

function multWordText(lang: Lang, id: string, value: string, like: string): string | undefined {
  const w = MULTIPLIER_WORDS[lang].find((x) => x.id === id);
  if (w === undefined) return undefined;
  const text = isSingular(lang, value) ? w.one : w.many;
  return lang === 'de' ? text : matchCase(text, like);
}

function ordinalSuffix(lang: Lang, n: number, old: string): string | undefined {
  if (lang === 'en') {
    const t = n % 100;
    const s = t >= 11 && t <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
    return old === old.toUpperCase() ? s.toUpperCase() : s;
  }
  if (lang === 'fr') {
    if (n === 1) return 'er';
    return /^(er|re|ère|ere)$/i.test(old) ? 'e' : old;
  }
  if (lang === 'es') return old;
  return undefined;
}

function formatNumberLike(fact: Fact, old: Cand, p: Profile, lang: Lang): string[] {
  const d = old.d;
  if (d.t !== 'number') return [];
  let value = fact.value;
  const edits: { span: Span; text: string }[] = [];
  if (d.mult !== undefined) {
    value = shiftDec(value, -d.mult.exp);
    if (cmpDec(value.startsWith('-') ? value.slice(1) : value, '1') < 0) return [];
    if (d.mult.id !== undefined) {
      const t = multWordText(lang, d.mult.id, value, d.mult.text);
      if (t === undefined) return [];
      edits.push({ span: d.mult, text: t });
    }
  }
  const results: string[] = [];
  if (d.ord !== undefined) {
    if (value.includes('.') || value.startsWith('-')) return [];
    const suf = ordinalSuffix(lang, Number(value), d.ord.text.replace(/^\./, ''));
    if (suf === undefined) return [];
    const dot = d.ord.text.startsWith('.') ? '.' : '';
    edits.push({ span: d.ord, text: dot + suf });
    for (const n of renderDigitsOnly(value, d.num, p)) results.push(replaceSpans(old.fact.quote, [...edits, { span: d.num, text: n }]));
    return results;
  }
  for (const n of renderNumber(value, d.num, p, lang)) {
    results.push(replaceSpans(old.fact.quote, [...edits, { span: d.num, text: n }]));
  }
  return results;
}

function renderDigitsOnly(value: string, style: NumStyle, p: Profile): string[] {
  return (['old', 'locale', 'plain'] as const).map((m) => renderDigits(value, style, p, m));
}

function formatPercentLike(fact: Fact, old: Cand, p: Profile, lang: Lang): string[] {
  const d = old.d;
  if (d.t !== 'percent') return [];
  return renderNumber(fact.value, d.num, p, lang).map((n) => replaceSpans(old.fact.quote, [{ span: d.num, text: n }]));
}

function formatMoneyLike(fact: Fact, old: Cand, p: Profile, lang: Lang): string[] {
  const d = old.d;
  if (d.t !== 'money' || d.num.signOutside === true) return [];
  let value = fact.value;
  const edits: { span: Span; text: string }[] = [];
  if (d.mult !== undefined) {
    value = shiftDec(value, -d.mult.exp);
    if (cmpDec(value.startsWith('-') ? value.slice(1) : value, '1') < 0) return [];
    if (d.mult.id !== undefined) {
      const t = multWordText(lang, d.mult.id, value, d.mult.text);
      if (t === undefined) return [];
      edits.push({ span: d.mult, text: t });
    }
  }
  if (d.cur.type === 'word' && d.cur.wordId !== undefined) {
    const w = CURRENCY_WORDS[lang].find((x) => x.id === d.cur.wordId);
    if (w === undefined) return [];
    const t = isSingular(lang, value) ? w.one : w.many;
    edits.push({ span: d.cur, text: lang === 'de' ? t : matchCase(t, d.cur.text) });
  }
  return renderNumber(value, d.num, p, lang).map((n) => replaceSpans(old.fact.quote, [...edits, { span: d.num, text: n }]));
}

// ---------- duration ----------

const SECONDS_PER: Partial<Record<UnitKey, bigint>> = { second: 1n, minute: 60n, hour: 3600n };

/** Amount of a contract value in a unit key, when it is a finite decimal. */
function amountIn(fact: Fact, key: UnitKey): string | undefined {
  const b = UNIT_BASE[key];
  const factUnit = fact.unit ?? '';
  if (b.unit === 'minute') {
    if (factUnit !== 'minute' && factUnit !== 'second') return undefined;
    const seconds = factUnit === 'second' ? fact.value : scaleDec(fact.value, 60n, 1n);
    if (seconds === undefined) return undefined;
    return scaleDec(seconds, 1n, SECONDS_PER[key] as bigint);
  }
  if (factUnit !== b.unit) return undefined;
  return scaleDec(fact.value, b.den, b.num);
}

function baseKeyOf(unit: string): UnitKey {
  switch (unit) {
    case 'minute':
      return 'minute';
    case 'day':
      return 'day';
    case 'month':
      return 'month';
    case 'business-day':
      return 'business-day';
    default:
      return 'clear-day';
  }
}

function formatDurationLike(fact: Fact, old: Cand, p: Profile, lang: Lang): string[] {
  const d = old.d;
  if (d.t !== 'duration' || d.compound || d.unit.fixed === true) return [];
  const oldKey = d.unit.key;
  const oldFamily = UNIT_BASE[oldKey].unit;
  const factFamily = fact.unit === 'second' ? 'minute' : fact.unit;
  if (factFamily !== oldFamily) return [];
  const fixedUnit = d.unit.adj || d.unit.hyphen;

  const order: UnitKey[] = [oldKey];
  if (!fixedUnit) {
    const base = baseKeyOf(oldFamily);
    if (!order.includes(base)) order.push(base);
    if (oldFamily === 'minute' && !order.includes('second')) order.push('second');
  }
  let key: UnitKey | undefined;
  let amount: string | undefined;
  for (const k of order) {
    const a = amountIn(fact, k);
    if (a !== undefined && !a.includes('.') && !a.startsWith('-')) {
      key = k;
      amount = a;
      break;
    }
  }
  if (key === undefined || amount === undefined) {
    if (fixedUnit) return [];
    const k = baseKeyOf(oldFamily);
    const a = amountIn(fact, k) ?? (oldFamily === 'minute' ? amountIn(fact, 'second') : undefined);
    if (a === undefined) return [];
    key = k === 'minute' && amountIn(fact, 'minute') === undefined ? 'second' : k;
    amount = a;
  }

  const sameKey = key === oldKey;
  const variant = sameKey ? d.unit.variant : undefined;
  const words = UNIT_WORDS[lang][variant !== undefined ? `${key}:${variant}` : key] ?? UNIT_WORDS[lang][key];
  if (words === undefined) return [];

  let unitText: string;
  if (fixedUnit || (d.unit.abbr && sameKey)) unitText = d.unit.text;
  else {
    const t = isSingular(lang, amount) ? words.one : words.many;
    unitText = lang === 'de' ? t : matchCase(t, d.unit.text);
  }

  const numTexts: string[] = [];
  const oldNum = d.num;
  if (oldNum.kind === 'word' && amount === '1') {
    const w = oneWord(lang, words.g);
    if (w !== undefined) numTexts.push(matchCase(w, oldNum.text));
  }
  for (const t of renderNumber(amount, oldNum, p, lang)) numTexts.push(t);

  const out: string[] = [];
  for (const n of numTexts) {
    // German adjectives are glued to the number word: zweiwöchig.
    let numText = n;
    if (d.unit.adj && oldNum.end === d.unit.start && oldNum.kind === 'word') {
      numText = /\d/.test(n) ? `${n}-` : amount === '1' ? 'ein' : n;
    }
    const res = replaceSpans(old.fact.quote, [
      { span: oldNum, text: numText },
      { span: d.unit, text: unitText },
    ]);
    out.push(res);
  }
  return out;
}

// ---------- time ----------

function formatTimeLike(fact: Fact, old: Cand, lang: Lang): string[] {
  const d = old.d;
  if (d.t !== 'time') return [];
  const m = /^(\d{2}):(\d{2})$/.exec(fact.value);
  if (m === null) return [];
  const hour = Number(m[1]);
  const minute = m[2] as string;
  if (d.word) {
    const hit = NOON_WORDS[lang].find((x) => x.value === fact.value);
    if (hit !== undefined) return [matchCase(hit.word, old.fact.quote)];
    return [fact.value];
  }
  if (d.minute === undefined && minute !== '00') return [];
  const edits: { span: Span; text: string }[] = [];
  let h = hour;
  let pm = false;
  if (d.ampm) {
    pm = hour >= 12;
    h = hour % 12 === 0 ? 12 : hour % 12;
  }
  const padded = d.hour.text.length === 2;
  edits.push({ span: d.hour, text: padded || h >= 10 ? String(h).padStart(2, '0') : String(h) });
  if (d.minute !== undefined) edits.push({ span: d.minute, text: minute });
  if (d.seconds !== undefined) {
    if (!/^:?00$/.test(d.seconds.text)) return [];
  }
  if (d.ampm && d.marker !== undefined) {
    const letter = pm ? 'p' : 'a';
    const text = d.marker.text.replace(/[apAP]/, (c) => (c === c.toUpperCase() ? letter.toUpperCase() : letter));
    edits.push({ span: d.marker, text });
  }
  return [replaceSpans(old.fact.quote, edits)];
}

// ---------- date ----------

function monthText(lang: Lang, month: number, old: DatePart): string {
  const full = MONTH_OUT[lang].full[month - 1] as string;
  let text: string;
  if (old.style === 'abbr') {
    let stem = MONTH_OUT[lang].abbr[month - 1] as string;
    if (lang === 'en' && month === 9 && /^sept/i.test(old.text)) stem = 'Sept';
    const isFull = stem.toLowerCase() === full.toLowerCase();
    text = isFull ? full : stem + (old.dot === true ? '.' : '');
  } else text = full;
  return caseLike(text, old.text.replace(/\.$/, ''));
}

function caseLike(word: string, like: string): string {
  if (like.length > 1 && like === like.toUpperCase() && like !== like.toLowerCase()) return word.toUpperCase();
  if (startsUpper(like)) return word.charAt(0).toUpperCase() + word.slice(1);
  return word.charAt(0).toLowerCase() + word.slice(1);
}

function formatDateLike(fact: Fact, old: Cand, lang: Lang): string[] {
  const d = old.d;
  if (d.t !== 'date') return [];
  let y: number | undefined;
  let mo: number | undefined;
  let da: number | undefined;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fact.value);
  if (m !== null) [y, mo, da] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^--(\d{2})-(\d{2})$/.exec(fact.value)) !== null) [mo, da] = [Number(m[1]), Number(m[2])];
  else if ((m = /^(\d{4})-(\d{2})$/.exec(fact.value)) !== null) [y, mo] = [Number(m[1]), Number(m[2])];
  else return [];
  const kinds = d.parts.map((x) => x.kind);
  const need = [y !== undefined ? 'year' : '', mo !== undefined ? 'month' : '', da !== undefined ? 'day' : ''].filter((x) => x !== '');
  if (kinds.length !== need.length || !need.every((k) => (kinds as string[]).includes(k))) return [];

  const numericDate = d.parts.every((x) => x.style === 'digits');
  const numeric = d.parts.filter((x) => x.kind !== 'year' && x.style === 'digits');
  let pad = true;
  if (numeric.some((x) => x.padded === true)) pad = true;
  else if (numeric.some((x) => x.text.replace(/\D/g, '').length === 1)) pad = false;

  const edits: { span: Span; text: string }[] = [];
  for (const part of d.parts) {
    if (part.kind === 'year') {
      const yy = y as number;
      if (part.text.length === 2) {
        if (yy < 2000 || yy > 2099) return [];
        edits.push({ span: part, text: String(yy - 2000).padStart(2, '0') });
      } else edits.push({ span: part, text: String(yy).padStart(4, '0') });
    } else if (part.kind === 'month') {
      const mm = mo as number;
      if (part.style === 'digits') edits.push({ span: part, text: pad ? String(mm).padStart(2, '0') : String(mm) });
      else edits.push({ span: part, text: monthText(lang, mm, part) });
    } else {
      const dd = da as number;
      const digits = /^\d+/.exec(part.text)?.[0] ?? '';
      const suffix = part.text.slice(digits.length);
      const padded = numericDate ? pad : part.padded === true;
      const base = padded ? String(dd).padStart(2, '0') : String(dd);
      let text: string;
      if (lang === 'fr') text = dd === 1 ? '1er' : base;
      else if (lang === 'en') text = base + (suffix === '' ? '' : (ordinalSuffix('en', dd, suffix) ?? ''));
      else if (lang === 'de') text = base + suffix;
      else text = base;
      edits.push({ span: part, text });
    }
  }
  return [replaceSpans(old.fact.quote, edits)];
}

// ---------- links and codes ----------

function formatCodeLike(fact: Fact, old: Cand): string[] {
  const d = old.d;
  if (d.t !== 'code') return [];
  const quote = old.fact.quote;
  switch (d.kind) {
    case 'whole':
      return [fact.value];
    case 'prefixed': {
      if (d.id === undefined) return [];
      const oldValue = old.fact.value;
      const prefix = oldValue.startsWith('FORM ') ? 'FORM ' : 'v';
      if (!fact.value.startsWith(prefix)) return [];
      const id = fact.value.slice(prefix.length);
      const keep = /[a-z]/.test(old.fact.quote.slice(d.id.start, d.id.end)) ? id : id.toUpperCase();
      return [replaceSpans(quote, [{ span: d.id, text: keep }])];
    }
    case 'section': {
      if (d.id === undefined) return [];
      const sign = old.fact.value.startsWith('§§') ? '§§' : '§';
      if (!fact.value.startsWith(sign) || (sign === '§' && fact.value.startsWith('§§'))) return [];
      return [replaceSpans(quote, [{ span: d.id, text: fact.value.slice(sign.length) }])];
    }
    case 'phone': {
      const newDigits = fact.value.replace(/\D/g, '');
      const slots = [...quote.matchAll(/\d/g)];
      if (slots.length !== newDigits.length || fact.value.startsWith('+') !== old.fact.value.startsWith('+')) return [];
      let i = 0;
      return [quote.replace(/\d/g, () => newDigits[i++] as string)];
    }
  }
}

// ---------- entry point ----------

/**
 * Writes the value of `fact` in the target language, in the style of `oldFact.quote`.
 * The result is read back with the target locale and must give the same type, value and unit.
 */
export function formatLike(fact: Fact, oldFact: Fact, locale: PageLocale): string | undefined {
  if (fact.type !== oldFact.type) return undefined;
  if (fact.ambiguous !== undefined || oldFact.ambiguous !== undefined) return undefined;
  const sameUnit =
    fact.unit === oldFact.unit ||
    (fact.type === 'duration' && (fact.unit === 'second' || fact.unit === 'minute') && (oldFact.unit === 'second' || oldFact.unit === 'minute'));
  if (!sameUnit) return undefined;
  const old = wholeCand(oldFact.quote, locale);
  if (old === undefined || old.fact.type !== oldFact.type || old.fact.ambiguous !== undefined) return undefined;

  const p = profileOf(locale);
  const lang = locale.lang;
  let attempts: string[];
  switch (fact.type) {
    case 'number':
      attempts = formatNumberLike(fact, old, p, lang);
      break;
    case 'percent':
      attempts = formatPercentLike(fact, old, p, lang);
      break;
    case 'money':
      attempts = formatMoneyLike(fact, old, p, lang);
      break;
    case 'duration':
      attempts = formatDurationLike(fact, old, p, lang);
      break;
    case 'time':
      attempts = formatTimeLike(fact, old, lang);
      break;
    case 'date':
      attempts = formatDateLike(fact, old, lang);
      break;
    case 'url':
    case 'email':
      attempts = [fact.value];
      break;
    case 'code':
      attempts = formatCodeLike(fact, old);
      break;
  }
  for (const a of attempts) {
    if (a === '') continue;
    const back = wholeCand(a, locale);
    if (back !== undefined && sameFact(back.fact, fact)) return a;
  }
  return undefined;
}

