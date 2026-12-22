/**
 * Contract between the resolver and the screens. Types only, safe to import from both sides.
 * Every response is built after both pages were read as the current user.
 */
import type { FactType, Lang, Verdict } from '../engine/types';

export interface PageRef {
  id: string;
  title: string;
  lang: Lang;
  region?: string;
  version: number;
  url: string;
}

/** A page of a linked set. `hidden` means the current user cannot open it: no title, values or counts are sent. */
export type Member =
  | { access: 'ok'; role: 'source' | 'translation'; page: PageRef }
  | { access: 'hidden'; role: 'source' | 'translation'; lang: Lang };

export interface Counts {
  agrees: number;
  differs: number;
  missing: number;
  extra: number;
  cannotTell: number;
}

/** Stored outcome of the last check of one source and translation pair. */
export interface PairSummary {
  /** Absent when the user cannot open the source page: a hidden page's ID is never sent. */
  sourceId?: string;
  /** Absent when the user cannot open the translation page: a hidden page's ID is never sent. */
  targetId?: string;
  target: Member;
  /** undefined when never checked, or when the user cannot open both pages. */
  counts?: Counts;
  checkedAt?: string;
  /** True when either page has a newer version than the stored check. */
  stale: boolean;
}

export interface LinkedSet {
  source: Member;
  pairs: PairSummary[];
  sample: boolean;
}

export interface Quote {
  /** Exact text of the fact. */
  quote: string;
  /** Sentence or cell around it, with the quote at [start, end). */
  context: string;
  start: number;
  end: number;
  /** Nearest headings, outermost first. */
  section: string[];
}

export interface FindingView {
  /** Identifies the finding within one check of two exact versions. */
  key: string;
  verdict: Verdict;
  type: FactType;
  source?: Quote;
  target?: Quote;
  reason?: string;
  /** A safe replacement exists and the user may preview it. */
  fixable: boolean;
}

export interface PairView {
  source: PageRef;
  target: PageRef;
  findings: FindingView[];
  counts: Counts;
  /** Set when more facts need review than `findings` holds (storage limit). The counts are complete. */
  truncated?: boolean;
  /** Content the engine does not read, such as macros and images. */
  notChecked: { source: string[]; target: string[] };
  checkedAt: string;
}

export interface CauseView {
  kind: 'found' | 'always' | 'unknown';
  /** One plain sentence, ready to show. */
  summary: string;
  editedPage?: PageRef;
  version?: number;
  editedAt?: string;
  /** Atlassian account ID of the editor, for the User component. */
  editorId?: string;
  before?: string;
  after?: string;
}

export interface FixPreview {
  key: string;
  sourceVersion: number;
  targetVersion: number;
  oldText: string;
  newText: string;
  before: Quote;
  after: Quote;
  /** False when the user cannot edit the translation page, so Apply would be refused. Absent when unknown. */
  canEdit?: boolean;
}

export interface FixResult {
  /** True only when the page was read back and holds the new text. */
  confirmed: boolean;
  newVersion: number;
  pair: PairView;
}

export type PageView =
  | {
      state: 'unlinked';
      /** `canEdit` false: the user can read the page but not edit it, so linking would be refused. Absent when unknown. */
      page: { id: string; title: string; guessedLang?: Lang; canEdit?: boolean };
    }
  | { state: 'linked'; currentPageId: string; set: LinkedSet };

export interface SpaceOption {
  id: string;
  key: string;
  name: string;
}

export type ErrorCode =
  | 'NOT_FOUND' // missing page, or no permission: the two are not told apart
  | 'BAD_INPUT'
  | 'ALREADY_LINKED'
  | 'PAGE_CHANGED' // a newer version exists: check again
  | 'NO_WRITE_ACCESS'
  | 'FIX_NOT_SAFE'
  | 'MAYBE_SAVED' // a write failed in a way that may still have saved it: check before trying again
  | 'BUSY' // another sample change is running: wait and try again
  | 'TEMPORARY';

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode; message: string };

type Pair = { sourceId: string; targetId: string };
type AtVersions = Pair & { key: string; sourceVersion: number; targetVersion: number };

/** Resolver functions by name: request and response. */
export interface Api {
  getPageView: { in: { pageId: string }; out: Result<PageView> };
  /** Page references are IDs or Confluence page URLs. */
  linkPages: {
    in: { source: string; sourceLang: Lang; sourceRegion?: string; target: string; targetLang: Lang; targetRegion?: string };
    out: Result<LinkedSet>;
  };
  unlinkPage: { in: Pair; out: Result<null> };
  checkPair: { in: Pair; out: Result<PairView> };
  explainFinding: { in: AtVersions; out: Result<CauseView> };
  previewFix: { in: AtVersions; out: Result<FixPreview> };
  applyFix: { in: AtVersions & { newText: string }; out: Result<FixResult> };
  getOverview: { in: Record<string, never>; out: Result<{ sets: LinkedSet[]; hasSample: boolean }> };
  listSpaces: { in: Record<string, never>; out: Result<SpaceOption[]> };
  createSample: { in: { spaceId: string }; out: Result<LinkedSet> };
  /** `left`: recorded pages that could not be opened, so the sample record was kept. Absent when none. */
  removeSample: { in: Record<string, never>; out: Result<{ removed: number; left?: number }> };
  /** Clears only the app's sample storage. Deletes no page and needs no app identity. `forgotten`: recorded pages left behind. */
  forgetSample: { in: Record<string, never>; out: Result<{ forgotten: number }> };
}
