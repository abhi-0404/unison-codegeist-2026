import type { Verdict } from '../../engine/types';
import type { Counts } from '../../app/contract';

/** Worst first. This is the order of cards, filters and counts everywhere. */
export const VERDICTS: readonly Verdict[] = ['DIFFERS', 'MISSING', 'EXTRA', 'CANNOT TELL', 'AGREES'];
export const PROBLEM_VERDICTS: readonly Verdict[] = ['DIFFERS', 'MISSING', 'EXTRA', 'CANNOT TELL'];

export type LozengeTone = 'success' | 'danger' | 'warning' | 'discovery' | 'neutral' | 'information';
export type TextTone = 'color.text' | 'color.text.success' | 'color.text.danger' | 'color.text.warning' | 'color.text.discovery' | 'color.text.subtle';
export type BorderTone =
  | 'color.border.success'
  | 'color.border.danger'
  | 'color.border.warning'
  | 'color.border.discovery'
  | 'color.border.bold';

export interface VerdictStyle {
  lozenge: LozengeTone;
  text: TextTone;
  border: BorderTone;
}

/** One colour per verdict. The verdict word is always shown next to it, so colour is never the only signal. */
export const VERDICT_STYLE: Record<Verdict, VerdictStyle> = {
  AGREES: { lozenge: 'success', text: 'color.text.success', border: 'color.border.success' },
  DIFFERS: { lozenge: 'danger', text: 'color.text.danger', border: 'color.border.danger' },
  MISSING: { lozenge: 'warning', text: 'color.text.warning', border: 'color.border.warning' },
  EXTRA: { lozenge: 'discovery', text: 'color.text.discovery', border: 'color.border.discovery' },
  'CANNOT TELL': { lozenge: 'neutral', text: 'color.text', border: 'color.border.bold' },
};

export function countFor(counts: Counts, verdict: Verdict): number {
  switch (verdict) {
    case 'AGREES':
      return counts.agrees;
    case 'DIFFERS':
      return counts.differs;
    case 'MISSING':
      return counts.missing;
    case 'EXTRA':
      return counts.extra;
    case 'CANNOT TELL':
      return counts.cannotTell;
  }
}

export function problemTotal(counts: Counts): number {
  return counts.differs + counts.missing + counts.extra + counts.cannotTell;
}

export function totalFacts(counts: Counts): number {
  return problemTotal(counts) + counts.agrees;
}

/** One plain sentence saying what a verdict means for this pair of languages. */
export function verdictMeaning(verdict: Verdict, sourceName: string, targetName: string): string {
  switch (verdict) {
    case 'AGREES':
      return `Both pages state the same fact.`;
    case 'DIFFERS':
      return `The two pages give different values for the same fact.`;
    case 'MISSING':
      return `The ${sourceName} page has this fact and the ${targetName} page does not.`;
    case 'EXTRA':
      return `Only the ${targetName} page has this fact.`;
    case 'CANNOT TELL':
      return `Unison cannot compare this fact on its own. A person needs to decide.`;
  }
}

const TYPE_LABELS: Record<string, string> = {
  number: 'Number',
  percent: 'Percentage',
  money: 'Amount of money',
  date: 'Date',
  time: 'Time',
  duration: 'Duration',
  url: 'Link',
  email: 'Email address',
  code: 'Code',
};

export function factTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}
