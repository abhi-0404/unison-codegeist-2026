import type { Finding, Verdict } from '../src/engine/types';
import type { BenchPair, Expected } from './types';

/*
 * Scoring rules, fixed before the engine was first run on the frozen pairs.
 * - A finding matches a label when the type is the same and, on every side that both name, one quote
 *   contains the other as whole words.
 * - Each label takes at most one finding; a finding with the right verdict is preferred.
 * - A second finding about an already matched label is a duplicate, not a false alarm.
 * - A finding that matches no label is a false alarm (DIFFERS, MISSING, EXTRA) or a needless
 *   CANNOT TELL. The two are counted apart.
 */

export interface PairScore {
  pair: BenchPair;
  exact: Expected[];
  /** Flagged, but with another verdict. */
  wrongVerdict: { label: Expected; got: Verdict }[];
  missed: Expected[];
  falseAlarms: Finding[];
  needlessCannotTell: Finding[];
}

const WORD = /[\p{L}\p{N}]/u;

function containsWhole(outer: string, inner: string): boolean {
  for (let at = outer.indexOf(inner); at >= 0; at = outer.indexOf(inner, at + 1)) {
    const before = outer[at - 1];
    const after = outer[at + inner.length];
    const openLeft = before === undefined || !WORD.test(before) || !WORD.test(inner[0]!);
    const openRight = after === undefined || !WORD.test(after) || !WORD.test(inner.at(-1)!);
    if (openLeft && openRight) return true;
  }
  return false;
}

function quotesMatch(a: string, b: string): boolean {
  return a !== '' && b !== '' && (containsWhole(a, b) || containsWhole(b, a));
}

function matches(label: Expected, finding: Finding): boolean {
  if (label.type !== finding.type) return false;
  let shared = 0;
  for (const side of ['source', 'target'] as const) {
    const want = label[side];
    const got = finding[side]?.fact.quote;
    if (want === undefined || got === undefined) continue;
    if (!quotesMatch(want, got)) return false;
    shared++;
  }
  return shared > 0;
}

export function scorePair(pair: BenchPair, findings: Finding[]): PairScore {
  const open = new Set(findings.filter((f) => f.verdict !== 'AGREES'));
  const score: PairScore = {
    pair, exact: [], wrongVerdict: [], missed: [], falseAlarms: [], needlessCannotTell: [],
  };
  const rest: Expected[] = [];
  for (const label of pair.expected) {
    const hit = [...open].find((f) => f.verdict === label.verdict && matches(label, f));
    if (hit) {
      open.delete(hit);
      score.exact.push(label);
    } else rest.push(label);
  }
  for (const label of rest) {
    const hit = [...open].find((f) => matches(label, f));
    if (hit) {
      open.delete(hit);
      score.wrongVerdict.push({ label, got: hit.verdict });
    } else score.missed.push(label);
  }
  for (const finding of open) {
    if (pair.expected.some((label) => matches(label, finding))) continue;
    if (finding.verdict === 'CANNOT TELL') score.needlessCannotTell.push(finding);
    else score.falseAlarms.push(finding);
  }
  return score;
}

/** Baseline: compares the digits on both pages and ignores words, formats and positions. */
export function digitBaselineFlags(source: string, target: string): boolean {
  const digits = (text: string) =>
    [...text.matchAll(/\d+(?:[.,:'\u00a0\u202f ]\d+)*/g)].map((m) => m[0].replace(/\D/g, '')).sort();
  return digits(source).join(' ') !== digits(target).join(' ');
}
