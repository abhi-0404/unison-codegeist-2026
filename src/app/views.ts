/** Builds the contract views from engine output. Pure functions, no Forge. */
import type { PairAnalysis } from '../engine/check';
import type {
  Block,
  Finding,
  FlatDoc,
  FactRef,
  NotChecked,
  PageLocale,
  Verdict,
} from '../engine/types';
import type { Counts, FindingView, PageRef, PairView, Quote } from './contract';
import type { Engine } from './engine';

export const MAX_CONTEXT = 240;
export const MAX_STORED_FINDINGS = 200;
/** Stay well under the 240 KiB limit of one stored value. Applies to the whole StoredResult. */
export const MAX_RESULT_BYTES = 200_000;
/** Distinct node types kept per side. More are folded into one entry. */
export const MAX_NOT_CHECKED_TYPES = 40;
const MAX_TYPE_NAME = 60;
export const MORE_TYPES = 'more types';
/** Most entries one side of notChecked expands to in a view. */
export const MAX_NOT_CHECKED_SHOWN = 2000;
/** Raise when engine output changes in a way that makes stored results wrong. */
export const RESULT_REV = 5;

export function toCounts(counts: Record<Verdict, number>): Counts {
  return {
    agrees: counts.AGREES,
    differs: counts.DIFFERS,
    missing: counts.MISSING,
    extra: counts.EXTRA,
    cannotTell: counts['CANNOT TELL'],
  };
}

// ---------- quotes ----------

/** The sentence or table row around a fact, at most MAX_CONTEXT characters, with the quote inside it. */
export function quoteFor(doc: FlatDoc, blockIndex: number, fact: { quote: string; start: number; end: number }): Quote {
  const block: Block | undefined = doc.blocks[blockIndex];
  const section = (block?.section ?? [])
    .map((i) => doc.blocks[i]?.text ?? '')
    .filter((text) => text !== '');
  if (!block) return { quote: fact.quote.slice(0, MAX_CONTEXT), context: fact.quote.slice(0, MAX_CONTEXT), start: 0, end: Math.min(fact.quote.length, MAX_CONTEXT), section };

  const text = block.text;
  let from = 0;
  let to = text.length;
  if (block.kind !== 'tableRow') {
    for (const m of text.matchAll(/[.!?]+\s+|\n+/g)) {
      const punct = /^[.!?]*/.exec(m[0])?.[0].length ?? 0;
      const cutEnd = m.index + punct;
      const nextStart = m.index + m[0].length;
      if (nextStart <= fact.start) from = nextStart;
      else if (cutEnd >= fact.end) {
        to = cutEnd;
        break;
      }
    }
  }
  // Window of at most MAX_CONTEXT characters that still holds the quote.
  const quoteLength = fact.end - fact.start;
  if (quoteLength >= MAX_CONTEXT) {
    const cut = fact.quote.slice(0, MAX_CONTEXT);
    return { quote: cut, context: cut, start: 0, end: cut.length, section };
  }
  if (to - from > MAX_CONTEXT) {
    const room = MAX_CONTEXT - quoteLength;
    const lo = Math.max(from, Math.min(fact.start - Math.floor(room / 2), to - MAX_CONTEXT));
    from = lo;
    to = lo + MAX_CONTEXT;
  }
  const context = text.slice(from, to);
  const lead = context.length - context.trimStart().length;
  const trimmed = context.trim();
  const start = fact.start - from - lead;
  return { quote: fact.quote, context: trimmed, start, end: start + quoteLength, section };
}

// ---------- findings ----------

/** Identifies a finding inside one check of two exact versions. */
export function findingKey(f: Finding): string {
  const s = f.source ? `${f.source.blockIndex}.${f.source.fact.start}` : '-';
  const t = f.target ? `${f.target.blockIndex}.${f.target.fact.start}` : '-';
  return `${f.verdict}|${f.type}|${s}|${t}`;
}

function refQuote(doc: FlatDoc, ref: FactRef | undefined): Quote | undefined {
  return ref ? quoteFor(doc, ref.blockIndex, ref.fact) : undefined;
}

export function toFindingView(
  finding: Finding,
  analysis: Pick<PairAnalysis, 'source' | 'target'>,
  fixable: boolean,
): FindingView {
  const view: FindingView = {
    key: findingKey(finding),
    verdict: finding.verdict,
    type: finding.type,
    fixable,
  };
  const source = refQuote(analysis.source, finding.source);
  const target = refQuote(analysis.target, finding.target);
  if (source) view.source = source;
  if (target) view.target = target;
  if (finding.reason) view.reason = finding.reason;
  return view;
}

/** Locates a finding of a fresh analysis by its key. */
export function findByKey(analysis: PairAnalysis, key: string): Finding | undefined {
  return analysis.result.findings.find((f) => findingKey(f) === key);
}

const SEVERITY: Record<Verdict, number> = { DIFFERS: 0, MISSING: 1, EXTRA: 2, 'CANNOT TELL': 3, AGREES: 4 };

/** Keeps the worst findings that fit. AGREES is never stored, only counted. */
export function fitFindings(
  views: FindingView[],
  budget: number = MAX_RESULT_BYTES,
): { kept: FindingView[]; truncated: boolean } {
  const ranked = views
    .map((view, index) => ({ view, index, size: byteLength(JSON.stringify(view)) + 1 }))
    .sort((a, b) => SEVERITY[a.view.verdict] - SEVERITY[b.view.verdict] || a.index - b.index);
  const keep = new Set<number>();
  let bytes = 0;
  for (const item of ranked) {
    if (keep.size >= MAX_STORED_FINDINGS || bytes + item.size > budget) continue;
    keep.add(item.index);
    bytes += item.size;
  }
  return { kept: views.filter((_, i) => keep.has(i)), truncated: keep.size < views.length };
}

/** Content the engine does not read, kept as node type and count. The page can hold any number of such nodes. */
export interface NotCheckedCount {
  type: string;
  count: number;
}

export function describeNotChecked(list: NotChecked[]): NotCheckedCount[] {
  const counts = new Map<string, number>();
  for (const item of list) {
    const type = String(item.nodeType).slice(0, MAX_TYPE_NAME);
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  const kept = entries.slice(0, MAX_NOT_CHECKED_TYPES).map(([type, count]) => ({ type, count }));
  const rest = entries.slice(MAX_NOT_CHECKED_TYPES).reduce((n, [, count]) => n + count, 0);
  if (rest > 0) kept.push({ type: MORE_TYPES, count: rest });
  return kept;
}

/** The screens count node type names, so a count of n becomes n entries (at most MAX_NOT_CHECKED_SHOWN per side). */
export function expandNotChecked(list: NotCheckedCount[]): string[] {
  const out: string[] = [];
  for (const { type, count } of list) {
    for (let i = 0; i < count && out.length < MAX_NOT_CHECKED_SHOWN; i++) out.push(type);
  }
  return out;
}

// ---------- stored result ----------

/** Outcome of one check as it is kept in storage. Holds page text, so it is filtered on every read. */
export interface StoredResult {
  rev: number;
  sourceId: string;
  targetId: string;
  sourceVersion: number;
  targetVersion: number;
  checkedAt: string;
  counts: Counts;
  /** Problem findings only, at most MAX_STORED_FINDINGS. */
  findings: FindingView[];
  truncated: boolean;
  notChecked: { source: NotCheckedCount[]; target: NotCheckedCount[] };
}

export function buildStored(
  engine: Engine,
  analysis: PairAnalysis,
  targetLocale: PageLocale,
  ids: { sourceId: string; targetId: string; sourceVersion: number; targetVersion: number },
  checkedAt: string,
): StoredResult {
  const views: FindingView[] = [];
  for (const finding of analysis.result.findings) {
    if (finding.verdict === 'AGREES') continue;
    const fixable = engine.fix(finding, analysis.target, targetLocale) !== undefined;
    views.push(toFindingView(finding, analysis, fixable));
  }
  const base: StoredResult = {
    rev: RESULT_REV,
    ...ids,
    checkedAt,
    counts: toCounts(analysis.result.counts),
    findings: [],
    truncated: false,
    notChecked: {
      source: describeNotChecked(analysis.result.notChecked.source),
      target: describeNotChecked(analysis.result.notChecked.target),
    },
  };
  // The findings get what the rest of the record leaves, so the whole value stays under the limit.
  const room = MAX_RESULT_BYTES - byteLength(JSON.stringify(base));
  const { kept, truncated } = fitFindings(views, Math.max(0, room));
  return { ...base, findings: kept, truncated };
}

export function toPairView(stored: StoredResult, source: PageRef, target: PageRef): PairView {
  return {
    source,
    target,
    findings: stored.findings,
    counts: stored.counts,
    ...(stored.truncated ? { truncated: true } : {}),
    notChecked: {
      source: expandNotChecked(stored.notChecked.source),
      target: expandNotChecked(stored.notChecked.target),
    },
    checkedAt: stored.checkedAt,
  };
}

const encoder = new TextEncoder();
export function byteLength(text: string): number {
  return encoder.encode(text).length;
}
