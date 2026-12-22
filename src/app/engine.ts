/**
 * The only file of the app that calls the engine. Tests can pass another Engine to the service.
 * If an engine signature changes, adjust it here.
 */
import { causeOf, checkPair, fixFor } from '../engine/check';
import type { PairAnalysis } from '../engine/check';
import { applyFix as applyAdfFix } from '../engine/fix';
import type {
  AdfNode,
  Cause,
  Finding,
  FlatDoc,
  PageHistory,
  PageLocale,
  SuggestedFix,
} from '../engine/types';

export interface Engine {
  analyse(sourceAdf: AdfNode, targetAdf: AdfNode, source: PageLocale, target: PageLocale): PairAnalysis;
  fix(finding: Finding, target: FlatDoc, locale: PageLocale): SuggestedFix | undefined;
  applyFix(adf: AdfNode, fix: SuggestedFix): AdfNode;
  cause(finding: Finding, source: PageHistory, target: PageHistory, maxStates: number): Promise<Cause>;
}

export const realEngine: Engine = {
  analyse: checkPair,
  fix: fixFor,
  applyFix: applyAdfFix,
  cause: (finding, source, target, maxStates) => causeOf(finding, source, target, maxStates),
};

/** True when the text node at the fix path holds the new text at the fixed range. */
export function holdsFix(adf: AdfNode, fix: SuggestedFix): boolean {
  let node: AdfNode | undefined = adf;
  for (const index of fix.path) {
    node = node?.content?.[index];
    if (!node) return false;
  }
  return (
    node.type === 'text' &&
    typeof node.text === 'string' &&
    node.text.slice(fix.start, fix.start + fix.newText.length) === fix.newText
  );
}
