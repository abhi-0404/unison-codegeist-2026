import { align } from './align';
import { findCause } from './cause';
import { asClockTimes } from './clock';
import { compare, countVerdicts } from './compare';
import { extractFacts, formatLike } from './facts/index';
import { suggestFix } from './fix';
import { flatten } from './flatten';
import type {
  AdfNode,
  Cause,
  CheckResult,
  Fact,
  Finding,
  FlatDoc,
  PageHistory,
  PageLocale,
  SuggestedFix,
} from './types';

export interface PairAnalysis {
  source: FlatDoc;
  target: FlatDoc;
  sourceFacts: Fact[][];
  targetFacts: Fact[][];
  result: CheckResult;
}

/** Compares the facts of a source page with those of one translation. */
export function checkPair(
  sourceAdf: AdfNode,
  targetAdf: AdfNode,
  sourceLocale: PageLocale,
  targetLocale: PageLocale,
): PairAnalysis {
  const source = flatten(sourceAdf);
  const target = flatten(targetAdf);
  const sourceRead = source.blocks.map((block) => extractFacts(block, sourceLocale));
  const targetRead = target.blocks.map((block) => extractFacts(block, targetLocale));
  const sourceFacts = asClockTimes(sourceRead, source.blocks, sourceLocale.lang, targetRead);
  const targetFacts = asClockTimes(targetRead, target.blocks, targetLocale.lang, sourceRead);
  const pairs = align(source, target, sourceFacts, targetFacts);
  const findings = compare(pairs, source, target, sourceFacts, targetFacts, { source: sourceLocale.lang, target: targetLocale.lang });
  return {
    source,
    target,
    sourceFacts,
    targetFacts,
    result: {
      findings,
      counts: countVerdicts(findings),
      pairs,
      notChecked: { source: source.notChecked, target: target.notChecked },
    },
  };
}

/** Suggests a replacement for the wrong value in the translation. A person must approve it. */
export function fixFor(
  finding: Finding,
  target: FlatDoc,
  targetLocale: PageLocale,
): SuggestedFix | undefined {
  if (finding.verdict !== 'DIFFERS' || !finding.source || !finding.target) return undefined;
  const newText = formatLike(finding.source.fact, finding.target.fact, targetLocale);
  return newText === undefined ? undefined : suggestFix(finding, target, newText);
}

/** Names the edit that made the two pages disagree on this finding. */
export function causeOf(
  finding: Finding,
  source: PageHistory,
  target: PageHistory,
  maxStates?: number,
): Promise<Cause> {
  return findCause({
    source,
    target,
    finding,
    maxStates,
    prepare: (side, adf) => {
      const locale = side === 'source' ? source.locale : target.locale;
      const flat = flatten(adf);
      return { flat, facts: flat.blocks.map((block) => extractFacts(block, locale)) };
    },
  });
}
