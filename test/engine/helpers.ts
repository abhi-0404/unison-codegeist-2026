/** Small ADF builders and a toy fact finder for the engine tests. Not part of the engine. */
import { align } from '../../src/engine/align';
import { compare } from '../../src/engine/compare';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, AlignedPair, Fact, FactType, Finding, FlatDoc } from '../../src/engine/types';

export type Inline = string | AdfNode;

export function t(text: string, marks?: AdfNode['marks']): AdfNode {
  return marks ? { type: 'text', text, marks } : { type: 'text', text };
}

function inl(x: Inline): AdfNode {
  return typeof x === 'string' ? t(x) : x;
}

export function doc(...content: AdfNode[]): AdfNode {
  return { type: 'doc', version: 1, content };
}

export function p(...inline: Inline[]): AdfNode {
  return { type: 'paragraph', content: inline.map(inl) };
}

export function h(level: number, text: string): AdfNode {
  return { type: 'heading', attrs: { level }, content: [t(text)] };
}

export function li(...content: (AdfNode | string)[]): AdfNode {
  return { type: 'listItem', content: content.map((c) => (typeof c === 'string' ? p(c) : c)) };
}

export function ul(...items: (AdfNode | string)[]): AdfNode {
  return { type: 'bulletList', content: items.map((i) => (typeof i === 'string' ? li(i) : i)) };
}

export function ol(...items: (AdfNode | string)[]): AdfNode {
  return { type: 'orderedList', content: items.map((i) => (typeof i === 'string' ? li(i) : i)) };
}

export function row(cells: string[], header = false): AdfNode {
  return {
    type: 'tableRow',
    content: cells.map((c) => ({ type: header ? 'tableHeader' : 'tableCell', content: [p(c)] })),
  };
}

export function table(...rows: AdfNode[]): AdfNode {
  return { type: 'table', content: rows };
}

export function code(text: string): AdfNode {
  return { type: 'codeBlock', content: [t(text)] };
}

/** Locate a quote in a block and build a fact. */
export function mkFact(
  text: string,
  quote: string,
  type: FactType,
  value: string,
  unit?: string,
  extra: Partial<Fact> = {},
): Fact {
  const start = text.indexOf(quote);
  if (start < 0) throw new Error(`quote "${quote}" not in "${text}"`);
  const f: Fact = { type, value, quote, start, end: start + quote.length, ...extra };
  if (unit !== undefined) f.unit = unit;
  return f;
}

/**
 * Toy fact finder for tests: "<n> days|Tage|jours" is a duration in days, "<n> EUR|USD" money,
 * "HR-<n>" a code, any other integer a number. The real extractor lives in src/engine/facts.
 */
export function miniFacts(flat: FlatDoc): Fact[][] {
  return flat.blocks.map((b) => {
    const out: Fact[] = [];
    const re = /(HR-\d+)|(\d+(?:\.\d+)?)\s*(days|day|Tage|jours|EUR|USD)?/g;
    for (let m = re.exec(b.text); m; m = re.exec(b.text)) {
      const quote = m[0].trimEnd();
      const start = m.index;
      const base = { quote, start, end: start + quote.length };
      if (m[1]) out.push({ type: 'code', value: m[1], ...base });
      else if (m[3] === 'EUR' || m[3] === 'USD') out.push({ type: 'money', value: m[2]!, unit: m[3], ...base });
      else if (m[3]) out.push({ type: 'duration', value: m[2]!, unit: 'day', ...base });
      else out.push({ type: 'number', value: m[2]!, ...base });
    }
    return out;
  });
}

/** Flatten, extract (toy facts), align and compare two pages. */
export function pipeline(src: AdfNode, tgt: AdfNode): {
  s: FlatDoc;
  t: FlatDoc;
  sf: Fact[][];
  tf: Fact[][];
  pairs: AlignedPair[];
  findings: Finding[];
} {
  const s = flatten(src);
  const t = flatten(tgt);
  const sf = miniFacts(s);
  const tf = miniFacts(t);
  const pairs = align(s, t, sf, tf);
  return { s, t, sf, tf, pairs, findings: compare(pairs, s, t, sf, tf) };
}

export const verdicts = (findings: Finding[]): string[] => findings.map((f) => f.verdict);
