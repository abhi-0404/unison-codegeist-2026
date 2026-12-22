import type { Cand, Span } from './internal';
import { mkFact } from './internal';
import { normalizePhone } from './links';
import { DATE_LEAD } from './idioms';
import { claim, isClaimed, isDigit, isGap, wordBefore, type Mask } from './scan';

/**
 * Identifiers whose digits are not numbers: HR-204, ISO 27001, Form 12B, v2.3.1, section signs,
 * phone numbers. All regular expressions have bounded repeats and no nested quantifiers.
 */

const NB = '\\u00a0';
const NOT_ALNUM_BEFORE = '(?<![\\p{L}\\p{N}_])';
const NOT_ALNUM_AFTER = '(?![\\p{L}\\p{N}_])';

const STANDARD = new RegExp(
  `${NOT_ALNUM_BEFORE}((?:ISO/IEC|DIN EN ISO|DIN EN|ISO|IEC|DIN|EN|RFC|IFRS|IAS|SOC|NIST|BS|ANSI|IEEE|PCI DSS|UNE|NF)[ ${NB}]\\d{1,6}(?:[.:\\-]\\d{1,6}){0,4})${NOT_ALNUM_AFTER}`,
  'gu',
);
const FORM = new RegExp(
  `${NOT_ALNUM_BEFORE}(?:Form|FORM|Formular|FORMULAR|Formulaire|FORMULAIRE|Formulario|FORMULARIO|Formblatt|Vordruck)[ ${NB}](\\d{1,4}[A-Za-z]?(?:-\\d{1,4})?)${NOT_ALNUM_AFTER}`,
  'gu',
);
const HYPHEN = new RegExp(
  `${NOT_ALNUM_BEFORE}(?<![\\p{L}\\p{N}_-])[A-Z][A-Z0-9]{0,9}-\\d{1,9}(?:-\\d{1,9}){0,3}[A-Za-z]?${NOT_ALNUM_AFTER}`,
  'gu',
);
const COVID = new RegExp(`${NOT_ALNUM_BEFORE}(covid-19|sars-cov-2)${NOT_ALNUM_AFTER}`, 'giu');
const VERSION = new RegExp(
  `${NOT_ALNUM_BEFORE}(?:(?:Version|Versi\\u00f3n|version|versi\\u00f3n|Release|release)[ ${NB}](\\d{1,4}(?:\\.\\d{1,4}){1,3})|[vV](\\d{1,4}(?:\\.\\d{1,4}){0,3}))(?![\\p{L}\\p{N}_]|\\.\\d)`,
  'gu',
);
/**
 * A bare number with three or four dotted parts: 2.8.1, 6.0.8, 192.168.1.1. Dates (12.01.2027, 1.12.24) and
 * German thousands groups (1.000.000) are not versions.
 */
const BARE_VERSION = new RegExp(`(?<![\\p{L}\\p{N}_.,/-])(\\d{1,4}(?:\\.\\d{1,4}){2,3})(?![\\p{L}\\p{N}_/-]|[.,]\\d)`, 'gu');

/** A three part number that reads like day.month.year is a date after a date word, and a version everywhere else. */
function isBareVersion(text: string, start: number, id: string): boolean {
  const parts = id.split('.');
  if (parts.length === 3) {
    const [d, m] = parts.map(Number) as [number, number, number];
    if (parts[2]!.length === 4) return false;
    if (parts[2]!.length === 2 && d >= 1 && d <= 31 && m >= 1 && m <= 12 && DATE_LEAD.has(wordBefore(text, start))) return false;
  }
  if (parts.slice(1).every((p) => p.length === 3)) return false;
  return true;
}

const SECTION = new RegExp(`(§§?)[ ${NB}]?(\\d{1,4}[a-z]?(?:\\.\\d{1,4})?)${NOT_ALNUM_AFTER}`, 'gu');

function span(text: string, start: number, end: number): Span {
  return { start, end, text: text.slice(start, end) };
}

function* matches(re: RegExp, text: string): Generator<RegExpExecArray> {
  re.lastIndex = 0;
  let m = re.exec(text);
  while (m !== null) {
    yield m;
    if (m[0].length === 0) re.lastIndex++;
    m = re.exec(text);
  }
}

/** The number without a trailing group that starts with an opening bracket that is never closed. */
function trimOpenBracket(text: string, start: number, end: number): { end: number; digits: number } | undefined {
  const open = text.lastIndexOf('(', end);
  if (open <= start || open >= end) return undefined;
  let cut = open;
  while (cut > start && !isDigit(text[cut - 1])) cut--;
  if (cut <= start) return undefined;
  const digits = text.slice(start, cut).replace(/\D/g, '').length;
  return { end: cut, digits };
}

function findPhones(text: string, mask: Mask, out: Cand[]): void {
  const n = text.length;
  for (let i = 0; i < n; i++) {
    if (text[i] !== '+' || mask[i] === 1 || !isDigit(text[i + 1])) continue;
    const prev = text[i - 1];
    if (prev !== undefined && /[\p{L}\p{N}]/u.test(prev)) continue;
    let e = i + 1;
    let digits = 0;
    let lastDigit = e;
    let sepRun = 0;
    while (e < n && e - i < 40) {
      const c = text[e] as string;
      if (isDigit(c)) {
        digits++;
        lastDigit = e + 1;
        sepRun = 0;
      } else if (isGap(c) || c === '-' || c === '.' || c === '(' || c === ')' || c === '/') {
        sepRun++;
        if (sepRun > 2) break;
      } else break;
      e++;
    }
    if (digits > 15) {
      const t = trimOpenBracket(text, i, lastDigit);
      if (t === undefined) continue;
      lastDigit = t.end;
      digits = t.digits;
    }
    if (digits < 8 || digits > 15) continue;
    let quote = text.slice(i, lastDigit);
    // A closing bracket must have its opening bracket. A bracket that opens after the number and is cut off
    // by it ("+33 4 72 00 11 22 (9:00-17:00)") is not part of the number.
    if ((quote.match(/\(/g)?.length ?? 0) !== (quote.match(/\)/g)?.length ?? 0)) {
      const t = trimOpenBracket(text, i, lastDigit);
      if (t === undefined || t.digits < 8) continue;
      lastDigit = t.end;
      quote = text.slice(i, lastDigit);
      if ((quote.match(/\(/g)?.length ?? 0) !== (quote.match(/\)/g)?.length ?? 0)) continue;
    }
    const value = normalizePhone(quote);
    if (value === undefined || isClaimed(mask, i, lastDigit)) continue;
    out.push({ fact: mkFact('code', value, quote, i), d: { t: 'code', kind: 'phone' } });
    claim(mask, i, lastDigit);
    i = lastDigit - 1;
  }
}

const PHONE_LABEL = new RegExp(
  '(?<![\\p{L}])(?:(?:tel|t\u00e9l|telefon|telefone|tel\u00e9fono|t\u00e9l\u00e9phone|telephone|phone|fax|mobile|mobil|handy|hotline|whatsapp)\\.?|(?:call|ring|llame|llama|llamar|ll\u00e1menos|appelez|appeler|rufen|anrufen|ruf)(?:[ \u00a0\u202f]+(?:us|uns|nous|nos|al|le|la|an|auf|unter|au|el|on|at|to|number|nummer|num[e\u00e9]ro|n\u00famero))?)[ :\u00a0\u202f]{0,3}((?:\\(?\\+?\\d[\\d ./()\u00a0\u202f-]{5,22}\\d))',
  'giu',
);
/** Numbers that start with a zero and then run in groups of digits: 0800 555 777. A leading zero is never a quantity. */
const ZERO_PHONE = new RegExp(
  '(?<![\\p{L}\\p{N}.,+-])(0\\d{2,4}(?:[ .\u00a0\u202f-]\\d{2,4}){2,3})(?![\\p{L}\\p{N}]|[.,]\\d)',
  'gu',
);
const FR_PHONE = new RegExp(
  '(?<![\\p{L}\\p{N}.,+-])(0\\d(?:[ .\u00a0\u202f-]?\\d\\d){4})(?![\\p{L}\\p{N}]|[.,]\\d)',
  'gu',
);

/** Phone numbers without a plus sign: after a label (Tel., phone, Telefon) or in the French 01 23 45 67 89 form. */
function findPlainPhones(text: string, mask: Mask, out: Cand[]): void {
  const add = (start: number, quote: string): void => {
    const end = start + quote.length;
    const digits = quote.replace(/\D/g, '').length;
    if (digits < 7 || digits > 15 || isClaimed(mask, start, end)) return;
    if ((quote.match(/\(/g)?.length ?? 0) !== (quote.match(/\)/g)?.length ?? 0)) return;
    const value = normalizePhone(quote);
    if (value === undefined) return;
    out.push({ fact: mkFact('code', value, quote, start), d: { t: 'code', kind: 'phone' } });
    claim(mask, start, end);
  };
  for (const m of matches(PHONE_LABEL, text)) {
    const q = m[1] as string;
    add(m.index + m[0].length - q.length, q);
  }
  for (const m of matches(FR_PHONE, text)) add(m.index, m[1] as string);
  for (const m of matches(ZERO_PHONE, text)) add(m.index, m[1] as string);
}

export function findCodes(text: string, mask: Mask): Cand[] {
  const out: Cand[] = [];
  const add = (start: number, end: number, value: string, d: Cand['d']): void => {
    if (isClaimed(mask, start, end)) return;
    out.push({ fact: mkFact('code', value, text.slice(start, end), start), d });
    claim(mask, start, end);
  };

  findPhones(text, mask, out);
  findPlainPhones(text, mask, out);

  for (const m of matches(STANDARD, text)) {
    const q = m[1] as string;
    add(m.index, m.index + q.length, q.toUpperCase().replace(/[\u00a0]/g, ' '), { t: 'code', kind: 'whole' });
  }
  for (const m of matches(FORM, text)) {
    const id = m[1] as string;
    const idStart = m.index + m[0].length - id.length;
    add(m.index, m.index + m[0].length, `FORM ${id.toUpperCase()}`, { t: 'code', kind: 'prefixed', id: span(text, idStart, idStart + id.length) });
  }
  for (const m of matches(COVID, text)) {
    add(m.index, m.index + m[0].length, (m[1] as string).toUpperCase(), { t: 'code', kind: 'whole' });
  }
  for (const m of matches(HYPHEN, text)) {
    add(m.index, m.index + m[0].length, m[0].toUpperCase(), { t: 'code', kind: 'whole' });
  }
  for (const m of matches(VERSION, text)) {
    const id = (m[1] ?? m[2]) as string;
    const idStart = m.index + m[0].length - id.length;
    // A 'v' followed by digits only counts when it is a version: v2, v2.3.1.
    add(m.index, m.index + m[0].length, `v${id}`, { t: 'code', kind: 'prefixed', id: span(text, idStart, idStart + id.length) });
  }
  for (const m of matches(BARE_VERSION, text)) {
    const id = m[1] as string;
    if (!isBareVersion(text, m.index, id)) continue;
    const start = m.index;
    add(start, start + id.length, `v${id}`, { t: 'code', kind: 'prefixed', id: span(text, start, start + id.length) });
  }
  for (const m of matches(SECTION, text)) {
    const id = m[2] as string;
    const idStart = m.index + m[0].length - id.length;
    add(m.index, m.index + m[0].length, `${m[1]}${id}`, { t: 'code', kind: 'section', id: span(text, idStart, idStart + id.length) });
  }
  return out.sort((a, b) => a.fact.start - b.fact.start);
}
