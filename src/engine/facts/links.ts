import type { Block } from '../types';
import type { Cand } from './internal';
import { mkFact } from './internal';
import { claim, isClaimed, isDigit, isLetter, type Mask } from './scan';

const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443', ftp: '21' };

/**
 * Normal form of a link: lower case scheme and host, default port, empty query and fragment and
 * trailing slash dropped. Language segments in the path are kept.
 */
export function normalizeUrl(raw: string): string {
  const s = raw.trim();
  const m = /^(?:([a-zA-Z][a-zA-Z0-9+.-]*):\/\/)?([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/.exec(s);
  if (m === null) return s;
  const scheme = (m[1] ?? '').toLowerCase();
  let authority = m[2] ?? '';
  let path = m[3] ?? '';
  const query = m[4] ?? '';
  const fragment = m[5] ?? '';
  if (scheme === '' && !authority.toLowerCase().startsWith('www.') && !s.startsWith('//') && authority !== '') {
    // A relative reference such as page.html or /wiki/x: keep it as written, minus a trailing slash.
    const rel = s.replace(/#$/, '').replace(/\?$/, '');
    return rel.length > 1 ? rel.replace(/\/+$/, '') : rel;
  }
  const at = authority.lastIndexOf('@');
  const userinfo = at >= 0 ? authority.slice(0, at + 1) : '';
  let hostPort = at >= 0 ? authority.slice(at + 1) : authority;
  const colon = hostPort.lastIndexOf(':');
  let port = '';
  if (colon >= 0 && /^\d*$/.test(hostPort.slice(colon + 1))) {
    port = hostPort.slice(colon + 1);
    hostPort = hostPort.slice(0, colon);
  }
  if (port === DEFAULT_PORTS[scheme]) port = '';
  authority = userinfo + hostPort.toLowerCase() + (port === '' ? '' : `:${port}`);
  path = path.replace(/\/+$/, '');
  const q = query === '?' ? '' : query;
  const f = fragment === '#' ? '' : fragment;
  return `${scheme === '' ? '' : `${scheme}://`}${authority}${path}${q}${f}`;
}

export function normalizeEmail(raw: string): string {
  let a = raw.trim();
  if (a.toLowerCase().startsWith('mailto:')) a = a.slice(7);
  const q = a.indexOf('?');
  if (q >= 0) a = a.slice(0, q);
  try {
    a = decodeURIComponent(a);
  } catch {
    // keep as written
  }
  return a.trim().toLowerCase();
}

/** Digits of a phone number with the country prefix, or undefined when it is too short or long. */
export function normalizePhone(raw: string): string | undefined {
  let s = raw.trim();
  if (s.toLowerCase().startsWith('tel:')) s = s.slice(4);
  s = s.replace(/\(\s*0\s*\)/, '');
  const plus = s.trim().startsWith('+');
  const digits = s.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) return undefined;
  return (plus ? '+' : '') + digits;
}

// ---------- Links from link marks ----------

/** Facts from the href of link marks and inline cards. They may share a range with other facts. */
export function hrefFacts(block: Block): Cand[] {
  const out: Cand[] = [];
  const spans = block.spans.filter((s) => s.href !== undefined && s.href.trim() !== '' && s.end > s.start);
  let i = 0;
  while (i < spans.length) {
    const first = spans[i] as (typeof spans)[number];
    let end = first.end;
    let j = i + 1;
    while (j < spans.length && (spans[j] as (typeof spans)[number]).href === first.href && (spans[j] as (typeof spans)[number]).start === end) {
      end = (spans[j] as (typeof spans)[number]).end;
      j++;
    }
    i = j;
    const href = (first.href as string).trim();
    const quote = block.text.slice(first.start, end);
    if (quote.trim() === '') continue;
    const lower = href.toLowerCase();
    if (href.startsWith('#') || lower.startsWith('javascript:') || lower.startsWith('data:')) continue;
    if (lower.startsWith('mailto:')) {
      const value = normalizeEmail(href);
      if (value !== '') out.push({ fact: mkFact('email', value, quote, first.start), d: { t: 'email' }, href: true });
      continue;
    }
    if (lower.startsWith('tel:')) {
      const value = normalizePhone(href);
      if (value !== undefined) {
        out.push({ fact: mkFact('code', value, quote, first.start), d: { t: 'code', kind: 'phone' }, href: true });
      }
      continue;
    }
    out.push({ fact: mkFact('url', normalizeUrl(href), quote, first.start), d: { t: 'url' }, href: true });
  }
  return out;
}

// ---------- Links written in the text ----------

const URL_STOP = new Set([' ', '\n', '\t', '\r', '\u00a0', '<', '>', '"', '|', '\u202f']);
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', ')', ']', '}', "'", '\u2019', '\u201d', '*']);

function startsWithAt(text: string, i: number, prefix: string): boolean {
  return text.slice(i, i + prefix.length).toLowerCase() === prefix;
}

/** Plain URLs and e-mail addresses in the text, in order. They claim their characters. */
export function findPlainLinks(text: string, mask: Mask): Cand[] {
  const out: Cand[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    if (mask[i] === 1) {
      i++;
      continue;
    }
    const c = text[i] as string;
    const boundaryBefore = !isLetter(text[i - 1]) && !isDigit(text[i - 1]);
    let scheme = 0;
    if (boundaryBefore && (c === 'h' || c === 'H' || c === 'f' || c === 'F')) {
      for (const sch of ['https://', 'http://', 'ftp://']) {
        if (startsWithAt(text, i, sch)) {
          scheme = sch.length;
          break;
        }
      }
    }
    const www = scheme === 0 && boundaryBefore && startsWithAt(text, i, 'www.') && isLetter(text[i + 4]);
    if (scheme > 0 || www) {
      let e = i + (scheme > 0 ? scheme : 4);
      while (e < n && !URL_STOP.has(text[e] as string)) e++;
      while (e > i && TRAILING.has(text[e - 1] as string)) {
        if (text[e - 1] === ')' && text.slice(i, e).includes('(')) break;
        e--;
      }
      if (e - i > (scheme > 0 ? scheme : 4) && !isClaimed(mask, i, e)) {
        const quote = text.slice(i, e);
        out.push({ fact: mkFact('url', normalizeUrl(quote), quote, i), d: { t: 'url' } });
        claim(mask, i, e);
        i = e;
        continue;
      }
    }
    if (c === '@') {
      const r = emailAt(text, i);
      if (r !== undefined && !isClaimed(mask, r.start, r.end)) {
        const quote = text.slice(r.start, r.end);
        out.push({ fact: mkFact('email', quote.toLowerCase(), quote, r.start), d: { t: 'email' } });
        claim(mask, r.start, r.end);
        i = r.end;
        continue;
      }
    }
    i++;
  }
  // The e-mail scan walks left of the '@', so an address can start before i. Keep the output sorted.
  return out.sort((a, b) => a.fact.start - b.fact.start);
}

const LOCAL = /[A-Za-z0-9._%+-]/;
const DOMAIN = /[A-Za-z0-9.-]/;

function emailAt(text: string, at: number): { start: number; end: number } | undefined {
  let s = at;
  while (s > 0 && at - s < 64 && LOCAL.test(text[s - 1] as string)) s--;
  while (s < at && (text[s] === '.' || text[s] === '-' || text[s] === '+')) s++;
  if (s === at || isLetter(text[s - 1])) return undefined;
  let e = at + 1;
  while (e < text.length && e - at < 255 && DOMAIN.test(text[e] as string)) e++;
  while (e > at + 1 && (text[e - 1] === '.' || text[e - 1] === '-')) e--;
  const domain = text.slice(at + 1, e);
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(domain)) return undefined;
  if (text[s] === '.') return undefined;
  return { start: s, end: e };
}
