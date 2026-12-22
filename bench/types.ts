import type { FactType, Lang } from '../src/engine/types';

export type ExpectedVerdict = 'DIFFERS' | 'MISSING' | 'EXTRA' | 'CANNOT TELL';

/** One labelled finding. Quotes are the smallest span a person would underline, copied from the page markup. */
export interface Expected {
  verdict: ExpectedVerdict;
  type: FactType;
  /** Exact quote in the source (English) markup. Absent for EXTRA. */
  source?: string;
  /** Exact quote in the target markup. Absent for MISSING. */
  target?: string;
}

export type Category = 'clean' | 'error' | 'trap';

export interface BenchPair {
  id: string;
  lang: Exclude<Lang, 'en'>;
  domain: string;
  /** First tag is the category: clean, error or trap. The rest describe the content. */
  tags: string[];
  /** Page markup in the format of test/dev/markup.ts. */
  source: string;
  target: string;
  /** Everything not listed is expected to agree. An empty list is a clean pair. */
  expected: Expected[];
  /** Lower bound of facts a person counts as agreeing (clean pairs only). Excludes articles and idioms. */
  expectedAgrees?: number;
  note: string;
}
