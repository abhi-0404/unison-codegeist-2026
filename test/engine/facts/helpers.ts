import type { Block, BlockKind, Fact, Lang, PageLocale, TextSpan } from '../../../src/engine/types';
import { extractFacts } from '../../../src/engine/facts/index';

export function loc(lang: Lang, region?: string): PageLocale {
  return region === undefined ? { lang } : { lang, region };
}

export function block(text: string, kind: BlockKind = 'paragraph', spans: TextSpan[] = []): Block {
  return { index: 0, kind, text, section: [], path: [0], spans };
}

/** A fact as one short string: type:value/unit, a trailing ? when ambiguous, then =quote. */
export function show(f: Fact): string {
  return `${f.type}:${f.value}${f.unit !== undefined ? `/${f.unit}` : ''}${f.ambiguous ? '?' : ''}=${f.quote}`;
}

export function facts(lang: Lang, text: string, region?: string, kind: BlockKind = 'paragraph'): Fact[] {
  return extractFacts(block(text, kind), loc(lang, region));
}

export function ex(lang: Lang, text: string, region?: string): string[] {
  return facts(lang, text, region).map(show);
}

export type Row = [text: string, expected: string[]];
