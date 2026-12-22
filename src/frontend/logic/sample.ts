import type { LinkedSet } from '../../app/contract';
import { pairIds, type PairIds } from './overview';

/** What the person is told after "Remove sample pages". Pure, so the wording is tested. */
export interface RemovalNotice {
  title: string;
  body: string;
  /** Some recorded pages are still there: the person may forget them. */
  partial: boolean;
}

function pages(n: number): string {
  return `${n} sample ${n === 1 ? 'page' : 'pages'}`;
}

export function removalNotice(removed: number, left: number | undefined): RemovalNotice {
  const stuck = left ?? 0;
  if (stuck > 0) {
    return {
      title: `Removed ${pages(removed)}`,
      body: `${stuck} could not be removed: you may not have access, or they were already deleted. Pages you linked yourself were not touched.`,
      partial: true,
    };
  }
  return { title: 'Sample pages removed', body: 'Pages you linked yourself were not touched.', partial: false };
}

export const OPEN_GERMAN_LABEL = 'Open the German result';

export interface CreatedNotice {
  title: string;
  body: string;
  /** The German comparison of the new sample set, when the person can open it. */
  openGerman: PairIds | null;
}

/** What the person is told after "Create sample pages", with a way straight to the German comparison. */
export function createdNotice(set: LinkedSet): CreatedNotice {
  const german = set.pairs.find((p) => p.target.access === 'ok' && p.target.page.lang === 'de');
  return {
    title: 'Sample pages created',
    body: 'Open one to see a result. The sets that need attention are listed first.',
    openGerman: german ? pairIds(german) : null,
  };
}
