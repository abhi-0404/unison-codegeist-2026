/**
 * Shared contract of the Unison engine.
 * The engine is deterministic and has no Forge imports.
 */

export type Lang = 'en' | 'de' | 'fr' | 'es';

/** Language of a page. Region settles formats that differ inside a language, such as en-US and en-GB dates. */
export interface PageLocale {
  lang: Lang;
  region?: string;
}

// ---------- Document ----------

/** Any node of an atlas_doc_format document. */
export interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: AdfNode[];
  [key: string]: unknown;
}

/** Child indexes from the document root down to a node. */
export type NodePath = number[];

/** Maps a range of Block.text back to the ADF node it came from. */
export interface TextSpan {
  /** Range in Block.text, end exclusive. */
  start: number;
  end: number;
  path: NodePath;
  /** 'text' can be rewritten by a fix. 'date' and 'card' are inline nodes shown as text. */
  kind: 'text' | 'date' | 'card';
  /** Target of a link mark or inline card. */
  href?: string;
}

export type BlockKind = 'heading' | 'paragraph' | 'listItem' | 'tableRow' | 'code';

export interface Block {
  /** Position in document order, from 0. */
  index: number;
  kind: BlockKind;
  /** Heading level 1 to 6, headings only. */
  level?: number;
  /** Text of the block. Table cells are joined with ' | ', hard breaks are '\n'. */
  text: string;
  /** Indexes of the headings above this block, outermost first. */
  section: number[];
  path: NodePath;
  spans: TextSpan[];
}

/** Content that the engine does not read, reported to the user as "not checked". */
export interface NotChecked {
  nodeType: string;
  path: NodePath;
  section: number[];
}

export interface FlatDoc {
  blocks: Block[];
  notChecked: NotChecked[];
}

// ---------- Facts ----------

export type FactType =
  | 'number'
  | 'percent'
  | 'money'
  | 'date'
  | 'time'
  | 'duration'
  | 'url'
  | 'email'
  | 'code';

export interface Fact {
  type: FactType;
  /**
   * Normalised value. Two unambiguous facts of one type are equal only if value and unit are equal.
   * number, percent, money: plain decimal such as '1000.5', no trailing zeros
   * date: 'YYYY-MM-DD', '--MM-DD' without a year, 'YYYY-MM' without a day
   * time: 'HH:MM' on a 24-hour clock
   * duration: decimal amount in the base unit
   * url, email, code: normalised text
   */
  value: string;
  /** money: ISO 4217 code, or the bare symbol when it names several currencies. duration: 'minute', 'day' or 'month'. */
  unit?: string;
  /** Exact text from the block. */
  quote: string;
  /** Range of the quote in Block.text, end exclusive. */
  start: number;
  end: number;
  /** Set when the text has more than one reading. Such a fact can only lead to CANNOT TELL. */
  ambiguous?: { reason: string; candidates: string[] };
  /** The word-for-word value of a phrase read as an idiom: '8' for 'acht Tage', which is read as a week. */
  literal?: string;
}

// ---------- Findings ----------

export type Verdict = 'AGREES' | 'DIFFERS' | 'MISSING' | 'EXTRA' | 'CANNOT TELL';

export interface FactRef {
  blockIndex: number;
  fact: Fact;
}

export interface Finding {
  verdict: Verdict;
  type: FactType;
  source?: FactRef;
  target?: FactRef;
  /** Short plain-English reason, always set for CANNOT TELL. */
  reason?: string;
  /** Set on a DIFFERS whose lines may have moved: writing the other value here could break a correct page. */
  noFix?: boolean;
}

/** A pair of aligned blocks. One side is undefined when the block has no partner. */
export interface AlignedPair {
  source?: number;
  target?: number;
  /**
   * Further source blocks that were translated into the same target block (a merge). Their facts
   * are compared together with those of `source` against the target block. Never set on its own.
   */
  merged?: number[];
  /** 0 to 1. */
  score: number;
  /** True when the score is below the threshold: facts in the pair lead to CANNOT TELL. */
  weak: boolean;
}

export interface CheckResult {
  findings: Finding[];
  counts: Record<Verdict, number>;
  pairs: AlignedPair[];
  notChecked: { source: NotChecked[]; target: NotChecked[] };
}

// ---------- Fix ----------

export interface SuggestedFix {
  /** Text node to change in the translation. */
  path: NodePath;
  /** Range inside that text node, end exclusive. */
  start: number;
  end: number;
  oldText: string;
  newText: string;
}

// ---------- Cause ----------

export interface VersionInfo {
  number: number;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

export interface PageHistory {
  locale: PageLocale;
  /** Any order. Must include the current version. */
  versions: VersionInfo[];
  load(version: number): Promise<AdfNode>;
}

export type Cause =
  | {
      kind: 'found';
      side: 'source' | 'target';
      version: number;
      createdAt: string;
      /** Quotes on the edited side. `before` is undefined when the edit added the fact. */
      before?: string;
      after?: string;
    }
  /** The pages already disagreed in the first state where both existed. */
  | { kind: 'always' }
  | { kind: 'unknown'; reason: string; capped: boolean };
