import type { Verdict } from '../../engine/types';
import type { FindingView, PairView, Quote } from '../../app/contract';
import { VERDICTS, problemTotal } from './verdicts';

const RANK: Record<Verdict, number> = Object.fromEntries(VERDICTS.map((v, i) => [v, i])) as Record<Verdict, number>;

/** Worst verdict first. Findings with the same verdict keep the order they came in (document order). */
export function sortFindings(findings: readonly FindingView[]): FindingView[] {
  return findings
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) => RANK[a.finding.verdict] - RANK[b.finding.verdict] || a.index - b.index)
    .map((x) => x.finding);
}

export function problemFindings(findings: readonly FindingView[]): FindingView[] {
  return sortFindings(findings.filter((f) => f.verdict !== 'AGREES'));
}

export function agreeingFindings(findings: readonly FindingView[]): FindingView[] {
  return findings.filter((f) => f.verdict === 'AGREES');
}

export type VerdictFilter = 'ALL' | Exclude<Verdict, 'AGREES'>;

/** Filters a list of problems. 'ALL' keeps every problem. */
export function filterProblems(problems: readonly FindingView[], filter: VerdictFilter): FindingView[] {
  return filter === 'ALL' ? [...problems] : problems.filter((f) => f.verdict === filter);
}

/** One plain line for a result whose list was cut, or nothing. */
export function cutNotice(pair: Pick<PairView, 'findings' | 'counts' | 'truncated'>): string | undefined {
  if (!pair.truncated) return undefined;
  return `Only ${problemFindings(pair.findings).length} of ${problemTotal(pair.counts)} facts to review are listed here. Fix these, then check again to see the rest.`;
}

/** Headings above a finding, as one line. */
export function sectionLabel(finding: FindingView): string {
  const section = (finding.source ?? finding.target)?.section ?? [];
  const names = section.map((s) => s.trim()).filter((s) => s.length > 0);
  return names.length > 0 ? names.join(' \u203a ') : 'Top of the page';
}

export interface QuoteParts {
  before: string;
  fact: string;
  after: string;
}

const ELLIPSIS = '\u2026';

/**
 * Splits a context sentence around its fact so the fact can be emphasised.
 * Trusts [start, end) only when it really holds the quote, otherwise looks the quote up.
 * Long contexts are cut to `radius` characters either side, on a word edge where possible.
 */
export function splitQuote(q: Quote, radius = 90): QuoteParts {
  const { context, quote } = q;
  let start = q.start;
  let end = q.end;
  const valid = Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= context.length && start < end && context.slice(start, end) === quote;
  if (!valid) {
    const found = quote.length > 0 ? context.indexOf(quote) : -1;
    if (found < 0) return { before: '', fact: '', after: context };
    start = found;
    end = found + quote.length;
  }
  let before = context.slice(0, start);
  let after = context.slice(end);
  if (before.length > radius) {
    const cut = before.slice(before.length - radius);
    const space = cut.indexOf(' ');
    before = ELLIPSIS + (space > 0 && space < 20 ? cut.slice(space + 1) : cut);
  }
  if (after.length > radius) {
    const cut = after.slice(0, radius);
    const space = cut.lastIndexOf(' ');
    after = (space > radius - 20 ? cut.slice(0, space) : cut) + ELLIPSIS;
  }
  return { before, fact: quote, after };
}

/** Plain text of a quote for screen readers, with the fact in brackets. */
export function quoteAria(q: Quote | undefined, languageName: string): string {
  if (!q) return `${languageName}: no matching fact`;
  const parts = splitQuote(q);
  return parts.fact ? `${languageName}: ${parts.before}[${parts.fact}]${parts.after}` : `${languageName}: ${parts.after}`;
}
