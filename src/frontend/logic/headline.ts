import type { Counts } from '../../app/contract';
import { problemTotal, totalFacts } from './verdicts';

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export interface Headline {
  title: string;
  /** Everything else worth knowing at a glance. Empty when there is nothing to add. */
  detail: string;
}

/**
 * The plain sentence at the top of a pair. It leads with the worst thing found and
 * lists the rest in `detail`.
 */
export function pairHeadline(counts: Counts, sourceName: string, targetName: string): Headline {
  if (totalFacts(counts) === 0) {
    return {
      title: `No facts to compare between ${sourceName} and ${targetName}`,
      detail: 'Unison found no numbers, dates, amounts, links or codes it could compare.',
    };
  }
  if (problemTotal(counts) === 0) {
    const n = counts.agrees;
    return {
      title: n === 1 ? `1 fact agrees between ${sourceName} and ${targetName}` : `All ${n} facts agree between ${sourceName} and ${targetName}`,
      detail: 'Unison checks facts, not meaning.',
    };
  }
  const parts: { key: keyof Counts; title: string; detail: string }[] = [
    {
      key: 'differs',
      title: `${counts.differs} ${plural(counts.differs, 'fact differs', 'facts differ')} between ${sourceName} and ${targetName}`,
      detail: `${counts.differs} ${plural(counts.differs, 'differs', 'differ')}`,
    },
    {
      key: 'missing',
      title: `${counts.missing} ${plural(counts.missing, 'fact is', 'facts are')} missing from ${targetName}`,
      detail: `${counts.missing} missing from ${targetName}`,
    },
    {
      key: 'extra',
      title: `${counts.extra} ${plural(counts.extra, 'fact appears', 'facts appear')} only in ${targetName}`,
      detail: `${counts.extra} only in ${targetName}`,
    },
    {
      key: 'cannotTell',
      title: `Unison cannot tell whether ${counts.cannotTell} ${plural(counts.cannotTell, 'fact matches', 'facts match')}`,
      detail: `${counts.cannotTell} cannot tell`,
    },
  ];
  const present = parts.filter((p) => counts[p.key] > 0);
  const [lead, ...rest] = present;
  const detailParts = rest.map((p) => p.detail);
  if (counts.agrees > 0) detailParts.push(`${counts.agrees} ${plural(counts.agrees, 'agrees', 'agree')}`);
  return { title: lead ? lead.title : '', detail: detailParts.join(', ') };
}

/** Short count line for lists: "2 differ, 1 missing, 12 agree". */
export function countsLine(counts: Counts): string {
  const parts: string[] = [];
  if (counts.differs > 0) parts.push(`${counts.differs} ${plural(counts.differs, 'differs', 'differ')}`);
  if (counts.missing > 0) parts.push(`${counts.missing} missing`);
  if (counts.extra > 0) parts.push(`${counts.extra} extra`);
  if (counts.cannotTell > 0) parts.push(`${counts.cannotTell} cannot tell`);
  if (counts.agrees > 0) parts.push(`${counts.agrees} ${plural(counts.agrees, 'agrees', 'agree')}`);
  return parts.length > 0 ? parts.join(', ') : 'No facts found';
}
