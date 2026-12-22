import type { AdfNode, Lang } from '../engine/types';
import { AppError } from './errors';

export const LANGS: readonly Lang[] = ['en', 'de', 'fr', 'es'];

export const LANG_NAME: Record<Lang, string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
};

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** Region such as 'US' or 'GB'. Returns undefined for no region, throws for an unusable one. */
export function cleanRegion(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !/^[A-Za-z]{2}$/.test(value.trim())) {
    throw new AppError('BAD_INPUT', 'A region is two letters, for example US or GB.');
  }
  return value.trim().toUpperCase();
}

const TINY_LINK = /\/wiki\/x\/|\/x\/[A-Za-z0-9_-]+\/?$/;

/**
 * Takes a page ID or a Confluence page address and returns the page ID.
 * Short links (/wiki/x/...) hide the ID, so they are rejected with advice.
 */
export function parsePageRef(input: unknown): string {
  if (typeof input !== 'string') throw new AppError('BAD_INPUT', 'Enter a page address or a page ID.');
  const text = input.trim();
  if (text === '') throw new AppError('BAD_INPUT', 'Enter a page address or a page ID.');
  if (text.length > 2000) throw new AppError('BAD_INPUT', 'That page reference is too long.');
  if (/^\d{1,20}$/.test(text)) return text;

  if (TINY_LINK.test(text)) {
    throw new AppError(
      'BAD_INPUT',
      'That looks like a short link, which hides the page ID. Open the page, copy the address from the browser bar, and paste that instead.',
    );
  }
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw new AppError('BAD_INPUT', 'That is not a page address or a page ID.');
  }
  const fromPath = /\/pages\/(?:edit-v2\/|edit\/)?(\d{1,20})(?:\/|$)/.exec(url.pathname);
  if (fromPath?.[1]) return fromPath[1];
  const fromQuery = url.searchParams.get('pageId');
  if (fromQuery && /^\d{1,20}$/.test(fromQuery)) return fromQuery;
  throw new AppError(
    'BAD_INPUT',
    'No page ID found in that address. A page address looks like .../wiki/spaces/KEY/pages/12345/Title.',
  );
}

// ---------- guessing the language ----------

const STOPWORDS: Record<Lang, string[]> = {
  en: ['the', 'and', 'of', 'to', 'is', 'are', 'for', 'with', 'you', 'that', 'this', 'in', 'on', 'be', 'will'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'für', 'von', 'zu', 'den', 'sie', 'ein', 'eine', 'auf'],
  fr: ['le', 'la', 'les', 'et', 'des', 'est', 'pour', 'une', 'dans', 'que', 'vous', 'du', 'au', 'sur', 'pas'],
  es: ['el', 'la', 'los', 'las', 'y', 'de', 'que', 'en', 'un', 'una', 'es', 'para', 'con', 'por', 'se'],
};

/** All visible text of a document, in order. */
export function adfText(adf: AdfNode, limit = 6000): string {
  const parts: string[] = [];
  let size = 0;
  const walk = (node: AdfNode): void => {
    if (size >= limit) return;
    if (typeof node.text === 'string') {
      parts.push(node.text);
      size += node.text.length;
    }
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
    if (node.type === 'paragraph' || node.type === 'heading') parts.push('\n');
  };
  walk(adf);
  return parts.join(' ');
}

/** Counts common words. Returns undefined when no language clearly wins. */
export function guessLang(text: string): Lang | undefined {
  const words = text.toLowerCase().match(/[a-zà-ÿ]+/g) ?? [];
  if (words.length < 12) return undefined;
  const scores = LANGS.map((lang) => {
    const set = new Set(STOPWORDS[lang]);
    return { lang, hits: words.reduce((n, w) => (set.has(w) ? n + 1 : n), 0) };
  }).sort((a, b) => b.hits - a.hits);
  const best = scores[0];
  const second = scores[1];
  if (!best || !second) return undefined;
  if (best.hits < 4 || best.hits < second.hits * 1.5) return undefined;
  return best.lang;
}
