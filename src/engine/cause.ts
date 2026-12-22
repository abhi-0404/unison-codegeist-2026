/**
 * Find the edit that started the current stretch of disagreement.
 *
 * Both page histories are merged by time into page states, starting at the first state where
 * both pages exist. From the current state the walk goes back one edit at a time. The fact is
 * followed across edits of the same page by aligning a version with the one before it.
 * The first earlier state where the fact agrees names the edit that began the disagreement.
 *
 * Anything uncertain gives kind 'unknown' with a reason: a state that is CANNOT TELL, a fact
 * that cannot be followed, a version that fails to load, a finding that no longer holds, a
 * history that does not start at version 1, or one of the two caps. It never guesses.
 *
 * Cost control: with a `prepare` callback every page version is flattened and its facts read once.
 * Following a fact across an edit aligns only the changed stretch of blocks, not the whole page.
 * The work cap counts dynamic programming cells, so it is deterministic (no clock).
 */
import { align, alignCost } from './align';
import { asClockTimes } from './clock';
import { compare } from './compare';
import type {
  AdfNode,
  Block,
  Cause,
  Fact,
  FactRef,
  Finding,
  FlatDoc,
  PageHistory,
  VersionInfo,
} from './types';

export const DEFAULT_MAX_STATES = 50;
/** Default work cap in dynamic programming cells. A 300 row table over 50 versions costs about 5 million. */
export const DEFAULT_MAX_WORK = 30_000_000;
/** Unchanged blocks kept on each side of a changed stretch as context when following a fact. */
const HUNK_MARGIN = 2;

export interface CheckOutput {
  source: FlatDoc;
  target: FlatDoc;
  sourceFacts: Fact[][];
  targetFacts: Fact[][];
  findings: Finding[];
}

export type CheckFn = (sourceAdf: AdfNode, targetAdf: AdfNode) => CheckOutput | Promise<CheckOutput>;

type Side = 'source' | 'target';

/** One page version, flattened and with its facts read. */
export interface PreparedPage {
  flat: FlatDoc;
  facts: Fact[][];
}

/** Flatten a page version and read its facts. Called once per side and version. */
export type PrepareFn = (side: Side, adf: AdfNode) => PreparedPage | Promise<PreparedPage>;

export interface FindCauseInput {
  source: PageHistory;
  target: PageHistory;
  finding: Finding;
  /** Prepares one page version. When set, findCause aligns and compares itself and caches every version. */
  prepare?: PrepareFn;
  /** Checks a whole pair of versions, with no caching. Used when `prepare` is not set. */
  check?: CheckFn;
  /** Most page states to evaluate, the current one included. Default 50. */
  maxStates?: number;
  /** Most work, in dynamic programming cells, before giving up. Default 30 million. */
  maxWork?: number;
}

interface Edit {
  side: Side;
  from: number;
  to: number;
  createdAt: string;
}

interface State {
  sourceVersion: number;
  targetVersion: number;
  /** The edit that led to this state. Undefined for the first state. */
  edit?: Edit;
}

interface Loc {
  block: number;
  index: number;
}

class Stop extends Error {
  cause2: Cause;
  constructor(cause: Cause) {
    super('stop');
    this.cause2 = cause;
  }
}

function unknown(reason: string, capped = false): Stop {
  return new Stop({ kind: 'unknown', reason, capped });
}

function sameFact(a: Fact, b: Fact): boolean {
  return (
    a.type === b.type && a.value === b.value && a.unit === b.unit && a.start === b.start && a.end === b.end
  );
}

function keyOf(f: Fact): string {
  return `${f.type}|${f.value}|${f.unit ?? ''}`;
}

function sameRef(a: FactRef | undefined, b: FactRef | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.blockIndex === b.blockIndex && sameFact(a.fact, b.fact);
}

function countType(d: SideData, type: Fact['type']): number {
  let n = 0;
  for (const list of d.facts) for (const f of list) if (f.type === type) n++;
  return n;
}

function blockKey(b: Block): string {
  return `${b.kind}\u0001${b.text}`;
}

/**
 * For every block of the later version, the index of the identical block in the earlier one
 * (same kind and text), or -1. Anchors on blocks that occur once on each side, so it is
 * quick for small edits. The pairs keep their order.
 */
function equalBlocks(prev: Block[], cur: Block[]): Int32Array {
  const pk = prev.map(blockKey);
  const ck = cur.map(blockKey);
  const out = new Int32Array(cur.length).fill(-1);
  const stack: [number, number, number, number][] = [[0, prev.length, 0, cur.length]];
  while (stack.length > 0) {
    let [pl, ph, cl, ch] = stack.pop()!;
    while (pl < ph && cl < ch && pk[pl] === ck[cl]) out[cl++] = pl++;
    while (pl < ph && cl < ch && pk[ph - 1] === ck[ch - 1]) out[--ch] = --ph;
    if (pl >= ph || cl >= ch) continue;
    const seen = new Map<string, { p: number; pc: number; c: number; cc: number }>();
    for (let i = pl; i < ph; i++) {
      const e = seen.get(pk[i]!);
      if (e) e.pc++;
      else seen.set(pk[i]!, { p: i, pc: 1, c: -1, cc: 0 });
    }
    for (let j = cl; j < ch; j++) {
      const e = seen.get(ck[j]!);
      if (e) {
        e.c = j;
        e.cc++;
      }
    }
    const anchors: { p: number; c: number }[] = [];
    for (const e of seen.values()) if (e.pc === 1 && e.cc === 1) anchors.push({ p: e.p, c: e.c });
    if (anchors.length === 0) continue;
    anchors.sort((a, b) => a.c - b.c);
    // Longest increasing run of prev positions.
    const tails: number[] = [];
    const prevOf = new Int32Array(anchors.length).fill(-1);
    for (let i = 0; i < anchors.length; i++) {
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (anchors[tails[mid]!]!.p < anchors[i]!.p) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0) prevOf[i] = tails[lo - 1]!;
      tails[lo] = i;
    }
    const chain: { p: number; c: number }[] = [];
    for (let i = tails[tails.length - 1]!; i >= 0; i = prevOf[i]!) chain.push(anchors[i]!);
    chain.reverse();
    let np = pl;
    let nc = cl;
    for (const a of chain) {
      out[a.c] = a.p;
      stack.push([np, a.p, nc, a.c]);
      np = a.p + 1;
      nc = a.c + 1;
    }
    stack.push([np, ph, nc, ch]);
  }
  return out;
}

function buildStates(source: PageHistory, target: PageHistory): State[] {
  interface Ev {
    side: Side;
    v: VersionInfo;
    time: number;
  }
  const events: Ev[] = [];
  for (const [side, h] of [
    ['source', source],
    ['target', target],
  ] as const) {
    for (const v of h.versions) {
      const time = Date.parse(v.createdAt);
      if (Number.isNaN(time)) throw unknown(`Version ${v.number} of the ${side} page has an unreadable date.`);
      events.push({ side, v, time });
    }
  }
  events.sort((a, b) => a.time - b.time || (a.side === b.side ? a.v.number - b.v.number : a.side === 'source' ? -1 : 1));
  const states: State[] = [];
  let sv: number | undefined;
  let tv: number | undefined;
  for (const e of events) {
    const from = e.side === 'source' ? sv : tv;
    if (e.side === 'source') sv = e.v.number;
    else tv = e.v.number;
    if (sv === undefined || tv === undefined) continue;
    if (states.length === 0) states.push({ sourceVersion: sv, targetVersion: tv });
    else if (from !== undefined) {
      states.push({
        sourceVersion: sv,
        targetVersion: tv,
        edit: { side: e.side, from, to: e.v.number, createdAt: e.v.createdAt },
      });
    }
  }
  return states;
}

function locate(facts: Fact[][], ref: FactRef): Loc | undefined {
  const list = facts[ref.blockIndex] ?? [];
  const index = list.findIndex((f) => sameFact(f, ref.fact));
  return index < 0 ? undefined : { block: ref.blockIndex, index };
}

function refMatches(ref: FactRef | undefined, facts: Fact[][], loc: Loc): boolean {
  if (!ref || ref.blockIndex !== loc.block) return false;
  const f = facts[loc.block]?.[loc.index];
  return f !== undefined && sameFact(f, ref.fact);
}

type Track = { kind: 'found'; loc: Loc } | { kind: 'added' } | { kind: 'lost'; reason: string };

type SideData = PreparedPage;

interface Tracker {
  /** Work in dynamic programming cells is charged here. */
  spend(cells: number): void;
}

/**
 * Pair the block of the later version with its block in the earlier one.
 * An identical block is paired without aligning. A changed block is aligned inside the stretch of
 * changed blocks around it (plus a little context), not against the whole page.
 */
function pairBlock(
  cur: SideData,
  prev: SideData,
  eq: Int32Array,
  block: number,
  tr: Tracker,
): { source?: number; weak: boolean } {
  const same = eq[block]!;
  if (same >= 0) return { source: same, weak: false };
  let lowC = block - 1;
  while (lowC >= 0 && eq[lowC]! < 0) lowC--;
  let highC = block + 1;
  while (highC < eq.length && eq[highC]! < 0) highC++;
  const ps = lowC >= 0 ? eq[lowC]! + 1 : 0;
  const pe = highC < eq.length ? eq[highC]! : prev.flat.blocks.length;
  const cs = Math.max(0, lowC + 1 - HUNK_MARGIN);
  const ce = Math.min(cur.flat.blocks.length, highC + HUNK_MARGIN);
  const psx = Math.max(0, ps - HUNK_MARGIN);
  const pex = Math.min(prev.flat.blocks.length, pe + HUNK_MARGIN);
  const slice = (d: SideData, a: number, b: number): SideData => ({
    flat: { blocks: d.flat.blocks.slice(a, b).map((x, i) => ({ ...x, index: i })), notChecked: [] },
    facts: d.facts.slice(a, b),
  });
  const sc = slice(cur, cs, ce);
  const sp = slice(prev, psx, pex);
  tr.spend(alignCost(sp.flat.blocks.length, sc.flat.blocks.length) + sp.flat.blocks.length + sc.flat.blocks.length);
  const pairs = align(sp.flat, sc.flat, sp.facts, sc.facts);
  const pair = pairs.find((p) => p.target === block - cs);
  if (!pair || pair.source === undefined) return { weak: false };
  return { source: pair.source + psx, weak: pair.weak };
}

/** Follow a fact of the later version back into the earlier version of the same page. */
function trackBack(cur: SideData, prev: SideData, eq: Int32Array, loc: Loc, tr: Tracker): Track {
  const fact = cur.facts[loc.block]?.[loc.index];
  if (!fact) return { kind: 'lost', reason: 'the fact is not in the page version' };
  const pair = pairBlock(cur, prev, eq, loc.block, tr);
  const k = keyOf(fact);
  /** "added" holds only if the page gained a fact of this type and the fact is not elsewhere before. */
  const added = (): Track => {
    const grew = countType(cur, fact.type) > countType(prev, fact.type);
    const elsewhere = prev.facts.some((list, i) => i !== pair.source && list.some((f) => keyOf(f) === k));
    if (!grew || elsewhere) return { kind: 'lost', reason: 'the block moved or was rewritten' };
    return { kind: 'added' };
  };
  if (pair.source === undefined) return added();
  if (pair.weak) return { kind: 'lost', reason: 'the block changed too much to follow' };
  const pb = pair.source;
  const P = (prev.facts[pb] ?? []).map((f, index) => ({ f, index })).filter((x) => x.f.type === fact.type);
  const C = (cur.facts[loc.block] ?? []).map((f, index) => ({ f, index })).filter((x) => x.f.type === fact.type);
  const exact = P.filter((x) => keyOf(x.f) === k);
  if (exact.length > 0) {
    const sameKeyCur = C.filter((x) => keyOf(x.f) === k);
    const occ = sameKeyCur.findIndex((x) => x.index === loc.index);
    if (occ >= 0 && occ < exact.length) return { kind: 'found', loc: { block: pb, index: exact[occ]!.index } };
    if (occ >= exact.length && exact.length < sameKeyCur.length) return added();
    return { kind: 'lost', reason: 'the fact could not be matched' };
  }
  const ordinal = C.findIndex((x) => x.index === loc.index);
  if (P.length === C.length && ordinal >= 0) return { kind: 'found', loc: { block: pb, index: P[ordinal]!.index } };
  if (P.length === 0) return added();
  if (P.length === C.length - 1) {
    const rest = C.filter((x) => x.index !== loc.index).map((x) => keyOf(x.f)).sort();
    const before = P.map((x) => keyOf(x.f)).sort();
    if (rest.length === before.length && rest.every((x, i) => x === before[i])) return added();
  }
  return { kind: 'lost', reason: 'the fact could not be matched' };
}

export async function findCause(input: FindCauseInput): Promise<Cause> {
  const maxStates = Math.max(1, Math.floor(input.maxStates ?? DEFAULT_MAX_STATES));
  try {
    return await run(input, maxStates);
  } catch (e) {
    if (e instanceof Stop) return e.cause2;
    const msg = e instanceof Error ? e.message : String(e);
    return { kind: 'unknown', reason: `The history could not be read: ${msg}`, capped: false };
  }
}

async function run(input: FindCauseInput, maxStates: number): Promise<Cause> {
  const { source, target, finding, check, prepare } = input;
  const maxWork = Math.max(1, Math.floor(input.maxWork ?? DEFAULT_MAX_WORK));
  if (!check && !prepare) throw new Error('neither check nor prepare was given');
  let work = 0;
  const tracker: Tracker = { spend: (cells) => void (work += cells) };
  if (finding.verdict === 'AGREES') throw unknown('The finding is an agreement, there is no disagreement to trace.');
  if (finding.verdict === 'CANNOT TELL') throw unknown('The finding is CANNOT TELL, so a cause cannot be named.');
  const states = buildStates(source, target);
  if (states.length === 0) throw unknown('There is no state where both pages exist.');

  const cache = new Map<string, Promise<AdfNode>>();
  const load = async (side: Side, version: number): Promise<AdfNode> => {
    const key = `${side}:${version}`;
    let p = cache.get(key);
    if (!p) {
      const history = side === 'source' ? source : target;
      p = history.load(version);
      cache.set(key, p);
    }
    try {
      return await p;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw unknown(`Version ${version} of the ${side} page could not be loaded: ${msg}`);
    }
  };
  const prepared = new Map<string, Promise<PreparedPage>>();
  const prep = (side: Side, version: number): Promise<PreparedPage> => {
    const key = `${side}:${version}`;
    let p = prepared.get(key);
    if (!p) {
      p = (async () => await prepare!(side, await load(side, version)))();
      prepared.set(key, p);
    }
    return p;
  };
  const evaluate = async (s: State): Promise<CheckOutput> => {
    if (prepare) {
      const [a, b] = [await prep('source', s.sourceVersion), await prep('target', s.targetVersion)];
      const sourceFacts = asClockTimes(a.facts, a.flat.blocks, source.locale.lang, b.facts);
      const targetFacts = asClockTimes(b.facts, b.flat.blocks, target.locale.lang, a.facts);
      const pairs = align(a.flat, b.flat, sourceFacts, targetFacts);
      const findings = compare(pairs, a.flat, b.flat, sourceFacts, targetFacts, { source: source.locale.lang, target: target.locale.lang });
      work += alignCost(a.flat.blocks.length, b.flat.blocks.length) + a.flat.blocks.length + b.flat.blocks.length;
      return { source: a.flat, target: b.flat, sourceFacts, targetFacts, findings };
    }
    const [sa, ta] = [await load('source', s.sourceVersion), await load('target', s.targetVersion)];
    const out = await check!(sa, ta);
    work += alignCost(out.source.blocks.length, out.target.blocks.length) + out.source.blocks.length + out.target.blocks.length;
    return out;
  };

  const last = states.length - 1;
  let cur = await evaluate(states[last]!);
  let evaluated = 1;
  let sLoc: Loc | undefined;
  let tLoc: Loc | undefined;
  if (finding.source) {
    sLoc = locate(cur.sourceFacts, finding.source);
    if (!sLoc) throw unknown('The finding does not match the current source page.');
  }
  if (finding.target) {
    tLoc = locate(cur.targetFacts, finding.target);
    if (!tLoc) throw unknown('The finding does not match the current translation.');
  }
  if (!sLoc && !tLoc) throw unknown('The finding names no fact.');
  if (
    !cur.findings.some(
      (f) => f.verdict === finding.verdict && sameRef(f.source, finding.source) && sameRef(f.target, finding.target),
    )
  ) {
    throw unknown('The pages changed. Run the check again.');
  }

  for (let k = last; k >= 1; k--) {
    const edit = states[k]!.edit!;
    const x: Side = edit.side;
    if (evaluated >= maxStates) {
      throw unknown(`The history is longer than the limit of ${maxStates} states, so the start could not be found.`, true);
    }
    if (work >= maxWork) {
      throw unknown('The history needs more work than the limit allows, so the start could not be found.', true);
    }
    const prev = await evaluate(states[k - 1]!);
    evaluated++;

    const curX: SideData =
      x === 'source' ? { flat: cur.source, facts: cur.sourceFacts } : { flat: cur.target, facts: cur.targetFacts };
    const prevX: SideData =
      x === 'source' ? { flat: prev.source, facts: prev.sourceFacts } : { flat: prev.target, facts: prev.targetFacts };
    const xLoc = x === 'source' ? sLoc : tLoc;
    const oLoc = x === 'source' ? tLoc : sLoc;
    const quoteAfter = xLoc ? curX.facts[xLoc.block]?.[xLoc.index]?.quote : undefined;

    let xTracked: Loc | undefined;
    if (xLoc) {
      const eq = equalBlocks(prevX.flat.blocks, curX.flat.blocks);
      const tr = trackBack(curX, prevX, eq, xLoc, tracker);
      if (tr.kind === 'lost') {
        throw unknown(`The fact could not be followed across the edit to version ${edit.to} of the ${x} page: ${tr.reason}.`);
      }
      if (tr.kind === 'added') {
        return {
          kind: 'found',
          side: x,
          version: edit.to,
          createdAt: edit.createdAt,
          ...(quoteAfter !== undefined ? { after: quoteAfter } : {}),
        };
      }
      xTracked = tr.loc;
    }

    // The side that did not change gives an exact reference. Otherwise use the followed fact.
    const witnessLoc = oLoc ?? xTracked;
    const witnessSide: Side = oLoc ? (x === 'source' ? 'target' : 'source') : x;
    const w = prev.findings.find((f) =>
      witnessSide === 'source'
        ? refMatches(f.source, prev.sourceFacts, witnessLoc!)
        : refMatches(f.target, prev.targetFacts, witnessLoc!),
    );
    if (!w) throw unknown(`The fact has no finding in the state before version ${edit.to} of the ${x} page.`);
    const wx = x === 'source' ? w.source : w.target;
    if (xTracked && wx && !refMatches(wx, x === 'source' ? prev.sourceFacts : prev.targetFacts, xTracked)) {
      throw unknown('The followed fact and the alignment disagree, so the cause is not certain.');
    }
    if (w.verdict === 'CANNOT TELL') {
      throw unknown(`The state before version ${edit.to} of the ${x} page is CANNOT TELL${w.reason ? `: ${w.reason}` : '.'}`);
    }
    if (w.verdict === 'AGREES') {
      const before = wx?.fact.quote;
      return {
        kind: 'found',
        side: x,
        version: edit.to,
        createdAt: edit.createdAt,
        ...(before !== undefined ? { before } : {}),
        ...(quoteAfter !== undefined ? { after: quoteAfter } : {}),
      };
    }
    // Still in disagreement: rebase both locators on the finding of the earlier state.
    sLoc = w.source ? locate(prev.sourceFacts, w.source) : undefined;
    tLoc = w.target ? locate(prev.targetFacts, w.target) : undefined;
    if ((w.source && !sLoc) || (w.target && !tLoc)) throw unknown('The fact could not be located in an earlier state.');
    cur = prev;
  }
  for (const [side, h] of [
    ['source', source],
    ['target', target],
  ] as const) {
    const lowest = Math.min(...h.versions.map((v) => v.number));
    if (lowest > 1) {
      throw unknown(`The history of the ${side} page starts at version ${lowest}, so the start of the disagreement is not known.`);
    }
  }
  return { kind: 'always' };
}
