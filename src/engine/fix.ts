/**
 * Suggest and apply a one-fact fix in the translation.
 * Nothing here writes to a page: applyFix returns a new document and never mutates its input.
 */
import type { AdfNode, Finding, FlatDoc, SuggestedFix } from './types';

/**
 * A fix exists only for a DIFFERS finding with the same type and unit, no ambiguity,
 * where the target quote lies inside one plain text span. A date written as text can be rewritten; a date or card node,
 * and the visible text of a link to an address, e-mail or code, are never rewritten.
 */
export function suggestFix(finding: Finding, target: FlatDoc, newText: string): SuggestedFix | undefined {
  if (finding.verdict !== 'DIFFERS' || finding.noFix) return undefined;
  const s = finding.source;
  const t = finding.target;
  if (!s || !t) return undefined;
  if (s.fact.type !== t.fact.type || s.fact.unit !== t.fact.unit) return undefined;
  if (s.fact.ambiguous || t.fact.ambiguous) return undefined;
  if (typeof newText !== 'string' || newText === '' || newText === t.fact.quote) return undefined;
  const block = target.blocks[t.blockIndex];
  if (!block) return undefined;
  const { start, end, quote } = t.fact;
  if (block.text.slice(start, end) !== quote || quote === '') return undefined;
  const span = block.spans.find((sp) => sp.start <= start && end <= sp.end);
  if (!span || span.kind !== 'text') return undefined;
  // The old link target would stay in place, so the visible text and the target would disagree.
  if (span.href !== undefined && (t.fact.type === 'url' || t.fact.type === 'email' || t.fact.type === 'code')) {
    return undefined;
  }
  return {
    path: span.path,
    start: start - span.start,
    end: end - span.start,
    oldText: quote,
    newText,
  };
}

function fail(message: string): never {
  throw new Error(`Cannot apply fix: ${message}`);
}

/** Copy of adf with one text range replaced. Marks and every other node stay as they are. */
export function applyFix(adf: AdfNode, fix: SuggestedFix): AdfNode {
  const { path, start, end, oldText, newText } = fix;
  const walk = (node: AdfNode, depth: number): AdfNode => {
    if (depth === path.length) {
      if (node.type !== 'text' || typeof node.text !== 'string') {
        fail(`the node at path [${path.join(',')}] is not a text node.`);
      }
      const found = node.text.slice(start, end);
      if (found !== oldText) {
        fail(`expected "${oldText}" at [${path.join(',')}] range ${start}-${end} but found "${found}".`);
      }
      return { ...node, text: node.text.slice(0, start) + newText + node.text.slice(end) };
    }
    const i = path[depth] as number;
    const kids = node.content;
    if (!Array.isArray(kids) || !Number.isInteger(i) || i < 0 || i >= kids.length) {
      fail(`path [${path.join(',')}] does not exist in the document.`);
    }
    const child = kids[i] as AdfNode | undefined;
    if (child === null || typeof child !== 'object') fail(`path [${path.join(',')}] does not exist in the document.`);
    const next = kids.slice();
    next[i] = walk(child as AdfNode, depth + 1);
    return { ...node, content: next };
  };
  return walk(adf, 0);
}
