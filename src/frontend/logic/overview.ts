import type { Verdict } from '../../engine/types';
import type { Counts, LinkedSet, Member, PairSummary } from '../../app/contract';
import { languageName } from './languages';
import { PROBLEM_VERDICTS, countFor, problemTotal } from './verdicts';

export function memberTitle(member: Member): string | null {
  return member.access === 'ok' ? member.page.title : null;
}

export function memberLang(member: Member): string {
  return member.access === 'ok' ? member.page.lang : member.lang;
}

/** The two page IDs of a pair the person can open. Null when either page is hidden: no IDs are sent for those. */
export interface PairIds {
  sourceId: string;
  targetId: string;
}

export function pairIds(pair: PairSummary): PairIds | null {
  if (pair.sourceId === undefined || pair.targetId === undefined) return null;
  if (pair.target.access !== 'ok') return null;
  return { sourceId: pair.sourceId, targetId: pair.targetId };
}

/** A stable list key. A hidden pair has no ID, so its position and language stand in. */
export function pairKey(pair: PairSummary, index: number): string {
  return pair.targetId ?? `hidden-${memberLang(pair.target)}-${index}`;
}

export function memberPageId(member: Member): string | null {
  return member.access === 'ok' ? member.page.id : null;
}

export type PairStatus =
  | { kind: 'no-access' }
  | { kind: 'unchecked' }
  | { kind: 'agrees'; counts: Counts }
  | { kind: 'problems'; counts: Counts; lead: Verdict };

export function pairStatus(pair: PairSummary): PairStatus {
  if (pair.target.access === 'hidden') return { kind: 'no-access' };
  if (!pair.counts) return { kind: 'unchecked' };
  const lead = PROBLEM_VERDICTS.find((v) => countFor(pair.counts as Counts, v) > 0);
  if (!lead) return { kind: 'agrees', counts: pair.counts };
  return { kind: 'problems', counts: pair.counts, lead };
}

/** Lower is worse. Pairs and sets are listed in this order. */
export function pairRank(pair: PairSummary): number {
  const status = pairStatus(pair);
  switch (status.kind) {
    case 'problems':
      return status.lead === 'CANNOT TELL' ? 1 : 0;
    case 'unchecked':
      return 2;
    case 'agrees':
      return pair.stale ? 2 : 3;
    case 'no-access':
      return 4;
  }
}

function pairWeight(pair: PairSummary): number {
  const c = pair.counts;
  return c ? c.differs + c.missing + c.extra : 0;
}

/** Worst pair first, then the one with most hard problems, then by language name. */
export function sortPairs(pairs: readonly PairSummary[]): PairSummary[] {
  return [...pairs].sort(
    (a, b) =>
      pairRank(a) - pairRank(b) ||
      pairWeight(b) - pairWeight(a) ||
      languageName(a.target.access === 'ok' ? a.target.page.lang : a.target.lang).localeCompare(languageName(b.target.access === 'ok' ? b.target.page.lang : b.target.lang), 'en'),
  );
}

export function setRank(set: LinkedSet): number {
  if (set.pairs.length === 0) return 2;
  return Math.min(...set.pairs.map(pairRank));
}

function setWeight(set: LinkedSet): number {
  return set.pairs.reduce((sum, p) => sum + pairWeight(p), 0);
}

function setTitle(set: LinkedSet): string {
  return memberTitle(set.source) ?? '';
}

/** Linked sets, worst first. Sets with the same standing are ordered by title. */
export function sortSets(sets: readonly LinkedSet[]): LinkedSet[] {
  return [...sets].sort(
    (a, b) => setRank(a) - setRank(b) || setWeight(b) - setWeight(a) || setTitle(a).localeCompare(setTitle(b), 'en', { sensitivity: 'base' }),
  );
}

/** Matches page titles and language names. An empty query keeps everything. */
export function searchSets(sets: readonly LinkedSet[], query: string): LinkedSet[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...sets];
  return sets.filter((set) => {
    const haystack: string[] = [];
    for (const member of [set.source, ...set.pairs.map((p) => p.target)]) {
      const title = memberTitle(member);
      if (title) haystack.push(title);
      haystack.push(languageName(memberLang(member)));
    }
    return haystack.some((h) => h.toLowerCase().includes(q));
  });
}

export interface OverviewTotals {
  sets: number;
  needAttention: number;
  stale: number;
}

export function overviewTotals(sets: readonly LinkedSet[]): OverviewTotals {
  return {
    sets: sets.length,
    needAttention: sets.filter((s) => setRank(s) <= 1).length,
    stale: sets.filter((s) => s.pairs.some((p) => p.stale)).length,
  };
}

export function overviewSentence(totals: OverviewTotals): string {
  if (totals.sets === 0) return 'No pages are linked yet.';
  const sets = `${totals.sets} linked ${totals.sets === 1 ? 'page' : 'pages'}`;
  if (totals.needAttention === 0) return `${sets}. None have facts that differ.`;
  return `${sets}. ${totals.needAttention} ${totals.needAttention === 1 ? 'has' : 'have'} facts to review.`;
}

/** Pair to open for the page being viewed: its own pair when it is a translation, else null. */
export function pairForTranslation(set: LinkedSet, pageId: string): PairSummary | null {
  return set.pairs.find((p) => p.targetId === pageId) ?? null;
}

export function problemCountOf(pair: PairSummary): number {
  return pair.counts ? problemTotal(pair.counts) : 0;
}
