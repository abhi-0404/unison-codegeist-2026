/**
 * Align the blocks of two pages.
 *
 * 1. Split both pages into sections (a heading plus the blocks up to the next heading,
 *    plus a preamble before the first heading).
 * 2. Align sections as a weighted longest common subsequence, scored on heading level,
 *    size, block kinds, shared facts, language-neutral tokens and relative position.
 *    A section that moved out of order is matched afterwards by its facts. If the facts
 *    do not make the match clear, every pair inside it is forced weak.
 * 3. Inside each section pair, align blocks with the same kind of dynamic programming.
 * 3b. Source blocks without a partner that sit next to a paired block and together with it have
 *    the fact types of one target block are a merge: both are paired with that target block
 *    (AlignedPair.merged), unless a block looks moved to some other target block.
 * 4. Blocks left over after that are matched by shared facts across the whole page
 *    (a reordered list item), or weakly by shared fact types inside a section pair.
 * 5. Every block appears in exactly one entry of the result (a merged source block inside the
 *    entry of the block it was merged with).
 *
 * Scoring never lets one differing fact sink a pair. A pair that has the same kind of
 * facts (30 days against 14 Tage) scores well, shared exact facts raise it further.
 *
 * Cost control: a dynamic programming grid larger than FULL_DP_CELLS cells is banded to
 * BAND_MIN positions (plus the size difference) around the proportional diagonal. Blocks
 * that moved further than the band are not paired by the grid. The leftover passes can
 * still pair them by shared facts, and otherwise they stay unpaired.
 */
import { alphabetical, lineLabel, nameLevel, sortKey } from './labels';
import type { AlignedPair, BlockKind, Fact, FlatDoc } from './types';

/** A pair scoring below this is weak: its facts lead to CANNOT TELL. */
export const WEAK_THRESHOLD = 0.55;
/** A pair scoring below this is not made at all. */
export const PAIR_FLOOR = 0.4;
/** Sections scoring below this are not paired by the section grid. */
export const SECTION_FLOOR = 0.5;

/** Block score weights, summing to 1. */
export const BLOCK_WEIGHTS = { kind: 0.2, position: 0.15, length: 0.15, facts: 0.3, tokens: 0.2 };
/** Section score weights, summing to 1. */
export const SECTION_WEIGHTS = {
  level: 0.15,
  size: 0.15,
  kinds: 0.15,
  facts: 0.25,
  tokens: 0.15,
  position: 0.15,
};

/** Length ratio (target over source) that scores 1. Translations run up to about 1.4 times longer. */
export const LENGTH_RATIO_LOW = 0.6;
export const LENGTH_RATIO_HIGH = 1.7;
/** Grids bigger than this many cells are banded. */
export const FULL_DP_CELLS = 1_000_000;
/** Half width of the band, before adding the size difference of the two sides. */
export const BAND_MIN = 150;
/** Estimated dynamic programming cells of one align call, for work caps. Deterministic. */
export function alignCost(n: number, m: number): number {
  if (n === 0 || m === 0) return 0;
  return n * m > FULL_DP_CELLS ? n * (2 * (BAND_MIN + Math.abs(n - m)) + 1) : n * m;
}

/** The weak leftover pass is skipped when it would compare more pairs than this. */
export const LEFTOVER_PAIR_CAP = 250_000;

// ---------- features ----------

interface Feat {
  kind: BlockKind | 'section';
  level: number;
  len: number;
  keys: Map<string, number>;
  types: Map<string, number>;
  values: Map<string, number>;
  nFacts: number;
  tokens: Map<string, number>;
  nTokens: number;
  /** Language-neutral tokens that lie outside every fact: ids, codes. They show that a block moved. */
  res: string[];
  /** The four maps above as sorted id arrays, for fast intersection. */
  ck: Compact;
  ct: Compact;
  cv: Compact;
  ctok: Compact;
}

/** A multiset of interned strings: ids ascending, with their counts. */
interface Compact {
  id: Int32Array;
  n: Int32Array;
}

const EMPTY: Compact = { id: new Int32Array(0), n: new Int32Array(0) };

type Intern = Map<string, number>;

function compact(m: Map<string, number>, intern: Intern): Compact {
  const size = m.size;
  if (size === 0) return EMPTY;
  const id = new Int32Array(size);
  const n = new Int32Array(size);
  if (size > 32) {
    // Big map (a section): native sort of the ids, counts looked up by id.
    const count = new Map<number, number>();
    let i = 0;
    for (const [k, v] of m) {
      let x = intern.get(k);
      if (x === undefined) {
        x = intern.size;
        intern.set(k, x);
      }
      id[i++] = x;
      count.set(x, v);
    }
    id.sort();
    for (let j = 0; j < size; j++) n[j] = count.get(id[j]!)!;
    return { id, n };
  }
  let len = 0;
  for (const [k, v] of m) {
    let x = intern.get(k);
    if (x === undefined) {
      x = intern.size;
      intern.set(k, x);
    }
    // Insertion sort by id: blocks hold few distinct keys.
    let j = len++;
    while (j > 0 && id[j - 1]! > x) {
      id[j] = id[j - 1]!;
      n[j] = n[j - 1]!;
      j--;
    }
    id[j] = x;
    n[j] = v;
  }
  return { id, n };
}

function seal(f: Feat, intern: Intern): void {
  f.ck = compact(f.keys, intern);
  f.ct = compact(f.types, intern);
  f.cv = compact(f.values, intern);
  f.ctok = compact(f.tokens, intern);
}

function bump(m: Map<string, number>, k: string, by = 1): void {
  m.set(k, (m.get(k) ?? 0) + by);
}

function factKey(f: Fact): string {
  return `${f.type}|${f.value}|${f.unit ?? ''}`;
}

const TOKEN_RE = /[\p{L}\p{N}][\p{L}\p{N}._\-/:@#%+]*/gu;

/** Tokens that read the same in every language: anything with a digit, codes, ALL CAPS, urls, emails. */
export function neutralTokens(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(TOKEN_RE) ?? []) {
    const t = raw.replace(/[._\-/:]+$/, '');
    if (t.length === 0) continue;
    if (/\d/.test(t) || /[@]|:\/\//.test(t) || /^[A-Z][A-Z0-9]+$/.test(t) || /^[A-Z]{2,}[-_]/.test(t)) {
      out.push(t);
    }
  }
  return out;
}

/** Distinct neutral tokens of a block that no fact covers. */
function residualTokens(text: string, facts: Fact[]): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(TOKEN_RE)) {
    const t = m[0].replace(/[._\-/:]+$/, '');
    if (t.length === 0) continue;
    if (!(/\d/.test(t) || /[@]|:\/\//.test(t) || /^[A-Z][A-Z0-9]+$/.test(t) || /^[A-Z]{2,}[-_]/.test(t))) continue;
    const a = m.index ?? 0;
    const b = a + t.length;
    if (facts.some((f) => f.start < b && a < f.end)) continue;
    out.add(t);
  }
  return [...out];
}

/** Block features that do not depend on the interning of one align call. Cached per facts array. */
interface RawFeat {
  text: string;
  keys: Map<string, number>;
  types: Map<string, number>;
  values: Map<string, number>;
  tokens: Map<string, number>;
  nTokens: number;
  res: string[];
}

const RAW_CACHE = new WeakMap<Fact[], RawFeat>();

function rawFeat(text: string, facts: Fact[]): RawFeat {
  const hit = RAW_CACHE.get(facts);
  if (hit && hit.text === text) return hit;
  const keys = new Map<string, number>();
  const types = new Map<string, number>();
  const values = new Map<string, number>();
  for (const f of facts) {
    bump(keys, factKey(f));
    bump(types, f.type);
    bump(values, f.value);
  }
  const tokens = new Map<string, number>();
  let nTokens = 0;
  for (const t of neutralTokens(text)) {
    bump(tokens, t);
    nTokens++;
  }
  const raw: RawFeat = {
    text,
    keys,
    types,
    values,
    tokens,
    nTokens,
    res: nTokens === 0 ? [] : residualTokens(text, facts),
  };
  RAW_CACHE.set(facts, raw);
  return raw;
}

function featOf(kind: BlockKind, level: number, text: string, facts: Fact[], intern: Intern): Feat {
  const { keys, types, values, tokens, nTokens, res } = rawFeat(text, facts);
  const feat: Feat = {
    kind,
    level,
    len: text.length,
    keys,
    types,
    values,
    nFacts: facts.length,
    tokens,
    nTokens,
    res,
    ck: EMPTY,
    ct: EMPTY,
    cv: EMPTY,
    ctok: EMPTY,
  };
  seal(feat, intern);
  return feat;
}

function addInto(dst: Map<string, number>, src: Map<string, number>): void {
  for (const [k, v] of src) bump(dst, k, v);
}

/** Size of the multiset intersection of two compact multisets. */
function shared(a: Compact, b: Compact): number {
  const [x, y] = a.id.length <= b.id.length ? [a, b] : [b, a];
  const nx = x.id.length;
  const ny = y.id.length;
  if (nx === 0) return 0;
  let total = 0;
  if (nx * 8 < ny) {
    // Binary search each id of the small side in the big one.
    let lo = 0;
    for (let i = 0; i < nx; i++) {
      const want = x.id[i]!;
      let hi = ny;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (y.id[mid]! < want) lo = mid + 1;
        else hi = mid;
      }
      if (lo < ny && y.id[lo] === want) total += Math.min(x.n[i]!, y.n[lo]!);
    }
    return total;
  }
  let i = 0;
  let j = 0;
  while (i < nx && j < ny) {
    const p = x.id[i]!;
    const q = y.id[j]!;
    if (p === q) {
      total += Math.min(x.n[i]!, y.n[j]!);
      i++;
      j++;
    } else if (p < q) i++;
    else j++;
  }
  return total;
}

// ---------- similarity pieces, each in 0..1 ----------

function kindSim(a: Feat, b: Feat): number {
  if (a.kind === b.kind) {
    if (a.kind === 'heading') return a.level === b.level ? 1 : 0.5;
    return 1;
  }
  if ((a.kind === 'paragraph' && b.kind === 'listItem') || (a.kind === 'listItem' && b.kind === 'paragraph')) {
    return 0.5;
  }
  return 0;
}

function lengthSim(la: number, lb: number): number {
  const r = (lb + 8) / (la + 8);
  let d = 0;
  if (r < LENGTH_RATIO_LOW) d = Math.log(LENGTH_RATIO_LOW / r);
  else if (r > LENGTH_RATIO_HIGH) d = Math.log(r / LENGTH_RATIO_HIGH);
  return Math.max(0, 1 - d / Math.log(3));
}

/**
 * Facts: 0.25 base, up to +0.35 for the same kinds of facts, up to +0.4 for equal facts.
 * One differing value of the same kind therefore still scores 0.6 or more.
 */
function factSim(a: Feat, b: Feat): number {
  if (a.nFacts === 0 && b.nFacts === 0) return 0.5;
  if (a.nFacts === 0 || b.nFacts === 0) return 0.4;
  const denom = Math.max(a.nFacts, b.nFacts);
  const keyShared = shared(a.ck, b.ck);
  const typeShared = shared(a.ct, b.ct);
  const valueShared = Math.max(keyShared, shared(a.cv, b.cv));
  const full = (keyShared + 0.5 * (valueShared - keyShared)) / denom;
  return Math.min(1, 0.25 + 0.35 * (typeShared / denom) + 0.4 * full);
}

function tokenSim(a: Feat, b: Feat): number {
  if (a.nTokens === 0 && b.nTokens === 0) return 0.5;
  const inter = shared(a.ctok, b.ctok);
  const union = a.nTokens + b.nTokens - inter;
  const jac = union === 0 ? 0 : inter / union;
  return 0.2 + 0.8 * jac;
}

function blockScore(a: Feat, b: Feat, posSim: number): number {
  const k = kindSim(a, b);
  if (k === 0) return 0;
  const w = BLOCK_WEIGHTS;
  return (
    w.kind * k +
    w.position * posSim +
    w.length * lengthSim(a.len, b.len) +
    w.facts * factSim(a, b) +
    w.tokens * tokenSim(a, b)
  );
}

function ratio(a: number, b: number): number {
  const hi = Math.max(a, b);
  return hi === 0 ? 1 : Math.min(a, b) / hi;
}

function relPos(i: number, n: number): number {
  return n <= 1 ? 0.5 : i / (n - 1);
}

// ---------- weighted longest common subsequence ----------

/**
 * Order preserving matching that maximises the sum of gain(i, j) over matched pairs.
 * gain returns 0 or less for "do not match". Banded when the grid is large.
 */
function weightedLcs(n: number, m: number, gain: (i: number, j: number) => number): [number, number][] {
  if (n === 0 || m === 0) return [];
  const banded = n * m > FULL_DP_CELLS;
  const half = banded ? BAND_MIN + Math.abs(n - m) : m;
  const lo = new Int32Array(n + 1);
  const hi = new Int32Array(n + 1);
  const off = new Int32Array(n + 1);
  let total = 0;
  for (let i = 1; i <= n; i++) {
    if (banded) {
      const c = Math.round((i * m) / n);
      lo[i] = Math.max(1, c - half);
      hi[i] = Math.min(m, c + half);
    } else {
      lo[i] = 1;
      hi[i] = m;
    }
    off[i] = total;
    total += Math.max(0, hi[i]! - lo[i]! + 1);
  }
  const dp = new Float64Array(total);
  // Outside the band a cell counts as 0, which is a valid lower bound.
  const get = (i: number, j: number): number => {
    if (i <= 0 || j <= 0) return 0;
    if (j < lo[i]! || j > hi[i]!) return 0;
    return dp[off[i]! + j - lo[i]!]!;
  };
  for (let i = 1; i <= n; i++) {
    for (let j = lo[i]!; j <= hi[i]!; j++) {
      let best = Math.max(get(i - 1, j), get(i, j - 1));
      const g = gain(i - 1, j - 1);
      if (g > 0) {
        const d = get(i - 1, j - 1) + g;
        if (d > best) best = d;
      }
      dp[off[i]! + j - lo[i]!] = best;
    }
  }
  const pairs: [number, number][] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const v = get(i, j);
    if (v <= 0) break;
    if (v === get(i - 1, j)) i--;
    else if (v === get(i, j - 1)) j--;
    else {
      const g = gain(i - 1, j - 1);
      if (g > 0 && v === get(i - 1, j - 1) + g) {
        pairs.push([i - 1, j - 1]);
        i--;
        j--;
      } else break;
    }
  }
  return pairs.reverse();
}

// ---------- sections ----------

interface Section {
  /** First block index and one past the last. */
  start: number;
  end: number;
  feat: Feat;
  kinds: Map<string, number>;
}

function buildSections(doc: FlatDoc, feats: Feat[], intern: Intern): Section[] {
  const out: Section[] = [];
  let cur: Section | undefined;
  const open = (start: number, level: number): Section => {
    const s: Section = {
      start,
      end: start,
      kinds: new Map(),
      feat: {
        kind: 'section',
        level,
        len: 0,
        keys: new Map(),
        types: new Map(),
        values: new Map(),
        nFacts: 0,
        tokens: new Map(),
        nTokens: 0,
        res: [],
        ck: EMPTY,
        ct: EMPTY,
        cv: EMPTY,
        ctok: EMPTY,
      },
    };
    out.push(s);
    return s;
  };
  for (const b of doc.blocks) {
    const f = feats[b.index]!;
    if (b.kind === 'heading' || !cur) cur = open(b.index, b.kind === 'heading' ? (b.level ?? 1) : 0);
    cur.end = b.index + 1;
    cur.feat.len += f.len;
    cur.feat.nFacts += f.nFacts;
    cur.feat.nTokens += f.nTokens;
    addInto(cur.feat.keys, f.keys);
    addInto(cur.feat.types, f.types);
    addInto(cur.feat.values, f.values);
    addInto(cur.feat.tokens, f.tokens);
    bump(cur.kinds, b.kind);
  }
  for (const sec of out) seal(sec.feat, intern);
  return out;
}

function kindsSim(a: Map<string, number>, b: Map<string, number>): number {
  let inter = 0;
  let union = 0;
  const all = new Set([...a.keys(), ...b.keys()]);
  for (const k of all) {
    const x = a.get(k) ?? 0;
    const y = b.get(k) ?? 0;
    inter += Math.min(x, y);
    union += Math.max(x, y);
  }
  return union === 0 ? 1 : inter / union;
}

function sectionScore(a: Section, b: Section, ia: number, na: number, ib: number, nb: number): number {
  const la = a.feat.level;
  const lb = b.feat.level;
  const levelSim = la === lb ? 1 : la > 0 && lb > 0 && Math.abs(la - lb) === 1 ? 0.4 : 0;
  const sizeSim = 0.5 * ratio(a.end - a.start, b.end - b.start) + 0.5 * lengthSim(a.feat.len, b.feat.len);
  const w = SECTION_WEIGHTS;
  return (
    w.level * levelSim +
    w.size * sizeSim +
    w.kinds * kindsSim(a.kinds, b.kinds) +
    w.facts * factSim(a.feat, b.feat) +
    w.tokens * tokenSim(a.feat, b.feat) +
    w.position * (1 - Math.abs(relPos(ia, na) - relPos(ib, nb)))
  );
}

interface SectionPair {
  s: number;
  t: number;
  /** True when the match is a guess: every block pair inside is forced weak. */
  forcedWeak: boolean;
}

function alignSections(sSecs: Section[], tSecs: Section[]): SectionPair[] {
  const n = sSecs.length;
  const m = tSecs.length;
  const matched = weightedLcs(n, m, (i, j) => {
    const sc = sectionScore(sSecs[i]!, tSecs[j]!, i, n, j, m);
    return sc >= SECTION_FLOOR ? sc - SECTION_FLOOR + 1e-9 : 0;
  });
  const out: SectionPair[] = matched.map(([s, t]) => ({ s, t, forcedWeak: false }));
  // Moved sections: match the leftovers by their facts.
  const usedS = new Set(matched.map((p) => p[0]));
  const usedT = new Set(matched.map((p) => p[1]));
  const ls: number[] = [];
  const lt: number[] = [];
  for (let i = 0; i < n; i++) if (!usedS.has(i) && sSecs[i]!.feat.level > 0 && sSecs[i]!.feat.nFacts > 0) ls.push(i);
  for (let j = 0; j < m; j++) if (!usedT.has(j) && tSecs[j]!.feat.level > 0 && tSecs[j]!.feat.nFacts > 0) lt.push(j);
  if (ls.length * lt.length > FULL_DP_CELLS) return out;
  const cands: { s: number; t: number; keyShared: number; typeShared: number; dist: number; clear: boolean }[] = [];
  for (const s of ls) {
    for (const t of lt) {
      const a = sSecs[s]!.feat;
      const b = tSecs[t]!.feat;
      if (a.level !== b.level) continue;
      const typeShared = shared(a.ct, b.ct);
      if (typeShared === 0) continue;
      const keyShared = shared(a.ck, b.ck);
      const clear = keyShared >= 1 && keyShared / Math.max(a.nFacts, b.nFacts) >= 0.5;
      cands.push({ s, t, keyShared, typeShared, dist: Math.abs(relPos(s, n) - relPos(t, m)), clear });
    }
  }
  cands.sort((x, y) => y.keyShared - x.keyShared || y.typeShared - x.typeShared || x.dist - y.dist || x.s - y.s || x.t - y.t);
  for (const c of cands) {
    if (usedS.has(c.s) || usedT.has(c.t)) continue;
    usedS.add(c.s);
    usedT.add(c.t);
    out.push({ s: c.s, t: c.t, forcedWeak: !c.clear });
  }
  return out;
}

// ---------- blocks ----------

interface Result {
  tOf: Int32Array;
  sOf: Int32Array;
  score: Float64Array;
  forced: Uint8Array;
}

function setPair(r: Result, s: number, t: number, score: number, forced: boolean): void {
  r.tOf[s] = t;
  r.sOf[t] = s;
  r.score[s] = score;
  r.forced[s] = forced ? 1 : 0;
}

/** Same multiset of fact types in both blocks (both may be empty). */
function sameShape(a: Feat, b: Feat): boolean {
  const x = a.ct;
  const y = b.ct;
  if (x.id.length !== y.id.length) return false;
  for (let i = 0; i < x.id.length; i++) if (x.id[i] !== y.id[i] || x.n[i] !== y.n[i]) return false;
  return true;
}

/** Fact types whose values read the same in every language. */
function neutralKey(k: string): boolean {
  return k.startsWith('code|') || k.startsWith('url|') || k.startsWith('email|');
}

/**
 * True when some source block shares more with another target block than with its own diagonal
 * partner: a language-neutral id or code, or two or more equal facts. That is a real move.
 */
function movedBlocks(sFeats: Feat[], tFeats: Feat[], ss: Section, ts: Section): boolean {
  const MAX_LIST = 40;
  const index = new Map<string, number[]>();
  const add = (k: string, j: number): void => {
    const list = index.get(k);
    if (list) list.push(j);
    else index.set(k, [j]);
  };
  for (let j = 0; j < ts.end - ts.start; j++) {
    const f = tFeats[ts.start + j]!;
    for (const k of f.keys.keys()) {
      add(`k:${k}`, j);
      if (neutralKey(k)) add(`n:${k}`, j);
    }
    for (const t of f.res) add(`n:${t}`, j);
  }
  for (let i = 0; i < ss.end - ss.start; i++) {
    const f = sFeats[ss.start + i]!;
    const evid = new Map<number, number>();
    const multi = new Map<number, number>();
    const hit = (id: string, isKey: boolean): void => {
      const list = index.get(id);
      if (!list || list.length > MAX_LIST) return;
      for (const j of list) {
        if (id.startsWith('n:')) evid.set(j, (evid.get(j) ?? 0) + 1);
        if (isKey) multi.set(j, (multi.get(j) ?? 0) + 1);
      }
    };
    for (const k of f.keys.keys()) {
      hit(`k:${k}`, true);
      if (neutralKey(k)) hit(`n:${k}`, true);
    }
    for (const t of f.res) hit(`n:${t}`, false);
    for (const [j, e] of evid) if (j !== i && e > (evid.get(i) ?? 0)) return true;
    for (const [j, c] of multi) if (j !== i && c >= 2 && c > (multi.get(i) ?? 0)) return true;
  }
  return false;
}

/** Fewer lines than this are too often in alphabetical order by chance to say that they were sorted. */
const SORT_MIN_LINES = 5;
/** Fewer lines than this can have names that agree by chance, so names alone do not pair them here. */
const NAMED_MIN_LINES = 4;
/** And more than this cost too much to compare name by name. */
const SORT_MAX_LINES = 300;

/** A table row or list item as a set of facts. Currencies written with a shared sign count as one. */
function rowFacts(facts: Fact[]): string[] | undefined {
  if (facts.length === 0 || facts.some((f) => f.ambiguous)) return undefined;
  return facts.map((f) => `${f.type}|${f.value}|${f.type === 'money' && /^(?:\$|USD|CAD|AUD|NZD|MXN|HKD|SGD)$/.test(f.unit ?? '') ? '$' : (f.unit ?? '')}`).sort();
}

/** Both rows hold something the other does not, at least twice over: one wrong value cannot turn one into the other. */
function farApart(a: string[], b: string[]): boolean {
  const left = [...b];
  let only = 0;
  for (const k of a) {
    const i = left.indexOf(k);
    if (i < 0) only++;
    else left.splice(i, 1);
  }
  return Math.max(only, left.length) >= 2;
}

interface Pages {
  source: FlatDoc;
  target: FlatDoc;
  sourceFacts: Fact[][];
  targetFacts: Fact[][];
  /** How often each set of facts stands on a row or item, per page. */
  sourceSets: Map<string, number>;
  targetSets: Map<string, number>;
}

function countSets(facts: Fact[][], doc: FlatDoc): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of doc.blocks) {
    const set = b.kind === 'tableRow' || b.kind === 'listItem' ? rowFacts(facts[b.index] ?? []) : undefined;
    if (set) bump(out, set.join(' '));
  }
  return out;
}

/**
 * Rows or items of one section that are each other's only possible partner by their facts, so they can be paired
 * wherever they stand. Position alone would call a list that was sorted again weak. Every line of the list needs
 * its partner and equal facts must be unique on both pages. Beyond that every line of a list of four or more needs
 * its name to agree, or the whole list was plainly sorted again (below) and at most one line lacks its own evidence.
 * A name that points elsewhere forbids all of it.
 */
function sortedAgain(pages: Pages, ss: Section, ts: Section): [number, number][] {
  const out: [number, number][] = [];
  for (const kind of ['tableRow', 'listItem'] as const) {
    const lines = (doc: FlatDoc, facts: Fact[][], sec: Section) =>
      doc.blocks.slice(sec.start, sec.end).filter((b) => b.kind === kind && (facts[b.index]?.length ?? 0) > 0);
    const sLines = lines(pages.source, pages.sourceFacts, ss);
    const tLines = lines(pages.target, pages.targetFacts, ts);
    // Names are compared line with line, so a very long list keeps the ordinary alignment.
    if (sLines.length < 2 || tLines.length < 2 || sLines.length > SORT_MAX_LINES || tLines.length > SORT_MAX_LINES) continue;
    const bySet = new Map<string, number>();
    tLines.forEach((b, j) => {
      const set = rowFacts(pages.targetFacts[b.index]!);
      if (set) bySet.set(set.join(' '), j);
    });
    const found: [number, number][] = [];
    sLines.forEach((b, i) => {
      const set = rowFacts(pages.sourceFacts[b.index]!);
      if (!set) return;
      const key = set.join(' ');
      const j = bySet.get(key);
      if (j !== undefined && pages.sourceSets.get(key) === 1 && pages.targetSets.get(key) === 1) found.push([i, j]);
    });
    // Nothing moved: the ordinary alignment handles it.
    if (found.every(([i, j]) => i === j)) continue;
    const label = (b: FlatDoc['blocks'][number], facts: Fact[][]) => lineLabel(b, facts[b.index]!, facts[b.index]![0]!.type);
    const sNames = sLines.map((b) => label(b, pages.sourceFacts));
    const tNames = tLines.map((b) => label(b, pages.targetFacts));
    // Sorted again: both lists stand in alphabetical order, every line has its partner, and no two lines are so
    // alike that one wrong value could turn one into the other. Short lists are in order by chance.
    const ordered = (doc: FlatDoc, facts: Fact[][], list: FlatDoc['blocks']) => {
      const keys = list.map((b) => sortKey(b, facts[b.index]!));
      return new Set(keys).size === keys.length && alphabetical(keys);
    };
    const sSets = sLines.map((b) => rowFacts(pages.sourceFacts[b.index]!) ?? []);
    const whole =
      found.length >= SORT_MIN_LINES &&
      ordered(pages.source, pages.sourceFacts, sLines) &&
      ordered(pages.target, pages.targetFacts, tLines);
    // One name that points at another line than the facts do, and none of the matches is trusted.
    const contradicted = found.some(([i, j]) => {
      const own = nameLevel(sNames[i]!, tNames[j]!);
      return (
        tNames.some((n, x) => x !== j && nameLevel(sNames[i]!, n) >= 2 && nameLevel(sNames[i]!, n) > own) ||
        sNames.some((n, x) => x !== i && nameLevel(n, tNames[j]!) >= 2 && nameLevel(n, tNames[j]!) > own)
      );
    });
    if (contradicted) continue;
    // All lines or none: a line left over would be paired by position among lines that moved, and called weak.
    if (found.length !== sLines.length || found.length !== tLines.length) continue;
    const unsure = found.filter(([i, j]) => {
      const apart = whole && sSets.every((other, x) => x === i || farApart(sSets[i]!, other));
      return !apart && (found.length < NAMED_MIN_LINES || nameLevel(sNames[i]!, tNames[j]!) < 2);
    });
    // One line without its own evidence has only one place left. With a single fact that is too little: one name
    // on one line and a plain value on the other would settle a real swap.
    if (unsure.length === 0 || (whole && unsure.length === 1 && sSets[unsure[0]![0]]!.length >= 2)) for (const [i, j] of found) out.push([sLines[i]!.index, tLines[j]!.index]);
  }
  return out;
}

/**
 * Align the blocks of one section pair. Returns true when both sections have the same number of
 * blocks in the same kind order: then structure wins, an off-diagonal pair is never strong, and a
 * clearly right diagonal is used as it is.
 */
function alignBlocksIn(
  r: Result,
  sFeats: Feat[],
  tFeats: Feat[],
  ss: Section,
  ts: Section,
  forcedWeak: boolean,
  pages: Pages,
): boolean {
  const n = ss.end - ss.start;
  const m = ts.end - ts.start;
  const score = (i: number, j: number): number =>
    blockScore(sFeats[ss.start + i]!, tFeats[ts.start + j]!, 1 - Math.abs(relPos(i, n) - relPos(j, m)));
  let sameStructure = n === m;
  for (let i = 0; sameStructure && i < n; i++) sameStructure = sFeats[ss.start + i]!.kind === tFeats[ts.start + i]!.kind;
  const resorted = forcedWeak ? [] : sortedAgain(pages, ss, ts);
  const usedS = new Set(resorted.map(([s]) => s - ss.start));
  const usedT = new Set(resorted.map(([, t]) => t - ts.start));
  if (sameStructure && n > 0 && resorted.length === 0) {
    // Fast path and rule in one: the diagonal wins when every pair is plausible, has the same
    // kinds of facts and no block looks moved.
    let clear = true;
    const diag: number[] = [];
    for (let i = 0; clear && i < n; i++) {
      const sc = score(i, i);
      diag.push(sc);
      clear = sc >= PAIR_FLOOR && sameShape(sFeats[ss.start + i]!, tFeats[ts.start + i]!);
    }
    if (clear && !movedBlocks(sFeats, tFeats, ss, ts)) {
      for (let i = 0; i < n; i++) setPair(r, ss.start + i, ts.start + i, diag[i]!, forcedWeak);
      return true;
    }
  }
  const matched = weightedLcs(n, m, (i, j) => {
    if (usedS.has(i) || usedT.has(j)) return 0;
    const sc = score(i, j);
    return sc >= PAIR_FLOOR ? sc - PAIR_FLOOR + 1e-9 : 0;
  });
  for (const [s, t] of resorted) setPair(r, s, t, Math.max(WEAK_THRESHOLD, score(s - ss.start, t - ts.start)), false);
  for (const [i, j] of matched) setPair(r, ss.start + i, ts.start + j, score(i, j), forcedWeak || (sameStructure && i !== j));
  return sameStructure;
}

const MERGE_MAX = 4;

function sameTypes(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

/** Every block of the window that has facts shares at least one exact fact key with t. */
function everyBlockSharesKey(sFeats: Feat[], a: number, b: number, ft: Feat): boolean {
  for (let s = a; s <= b; s++) {
    const f = sFeats[s]!;
    if (f.nFacts === 0) continue;
    let shared = false;
    for (const k of f.keys.keys()) {
      if (ft.keys.has(k)) {
        shared = true;
        break;
      }
    }
    if (!shared) return false;
  }
  return true;
}

/**
 * Merge pass: one target block that holds the facts of several neighbouring source blocks. A
 * source block s0 is paired with t, the blocks next to it have no partner, and together they
 * carry exactly the fact types of t. The extra blocks are paired with t too. A block that shares
 * an exact fact with another unpaired target block is not taken: that is a move.
 */
function mergePass(r: Result, sFeats: Feat[], tFeats: Feat[], secPairs: SectionPair[], sSecs: Section[]): void {
  let movedIndex: Map<string, number[]> | undefined;
  const movedElsewhere = (s: number, t: number): boolean => {
    if (!movedIndex) {
      const idx = new Map<string, number[]>();
      for (let j = 0; j < tFeats.length; j++) {
        if (r.sOf[j]! >= 0) continue;
        for (const k of tFeats[j]!.keys.keys()) {
          const list = idx.get(k);
          if (list) list.push(j);
          else idx.set(k, [j]);
        }
      }
      movedIndex = idx;
    }
    for (const k of sFeats[s]!.keys.keys()) {
      const list = movedIndex.get(k);
      if (list?.some((j) => j !== t)) return true;
    }
    return false;
  };
  for (const sp of secPairs) {
    const ss = sSecs[sp.s]!;
    if (sp.forcedWeak) continue;
    let hasLoose = false;
    for (let s = ss.start; s < ss.end && !hasLoose; s++) hasLoose = r.tOf[s]! < 0 && sFeats[s]!.nFacts > 0;
    if (!hasLoose) continue;
    for (let s0 = ss.start; s0 < ss.end; s0++) {
      const t = r.tOf[s0]!;
      const f0 = sFeats[s0]!;
      if (t < 0 || r.sOf[t] !== s0 || r.forced[s0] === 1 || f0.kind === 'heading' || f0.kind === 'code') continue;
      const ft = tFeats[t]!;
      if (ft.nFacts <= f0.nFacts || sameTypes(f0.types, ft.types)) continue;
      let done = false;
      for (let size = 2; size <= MERGE_MAX && !done; size++) {
        for (let a = s0 - size + 1; a <= s0 && !done; a++) {
          const b = a + size - 1;
          if (a < ss.start || b >= ss.end) continue;
          const types = new Map<string, number>();
          let ok = true;
          let loose = 0;
          for (let s = a; s <= b && ok; s++) {
            const f = sFeats[s]!;
            if (s !== s0) {
              ok = r.tOf[s]! < 0 && f.kind === f0.kind;
              if (ok && f.nFacts > 0) loose++;
              if (ok && f.nFacts > 0 && movedElsewhere(s, t)) ok = false;
            }
            addInto(types, f.types);
          }
          if (!ok || loose === 0 || !sameTypes(types, ft.types)) continue;
          if (!everyBlockSharesKey(sFeats, a, b, ft)) continue;
          for (let s = a; s <= b; s++) if (s !== s0) r.tOf[s] = t;
          done = true;
        }
      }
    }
  }
}

/** Leftover pass over the whole page: pair blocks that share an exact fact (a reordered item). */
function matchBySharedFacts(
  r: Result,
  sFeats: Feat[],
  tFeats: Feat[],
  trusted: (s: number, t: number) => boolean,
): void {
  const index = new Map<string, number[]>();
  for (let t = 0; t < tFeats.length; t++) {
    if (r.sOf[t]! >= 0 || tFeats[t]!.nFacts === 0) continue;
    for (const k of tFeats[t]!.keys.keys()) {
      const list = index.get(k);
      if (list) list.push(t);
      else index.set(k, [t]);
    }
  }
  const cands = new Map<number, { s: number; t: number; score: number }>();
  const nT = tFeats.length;
  for (let s = 0; s < sFeats.length; s++) {
    if (r.tOf[s]! >= 0 || sFeats[s]!.nFacts === 0) continue;
    for (const k of sFeats[s]!.keys.keys()) {
      const list = index.get(k);
      if (!list || list.length > 200) continue;
      for (const t of list) {
        const id = s * nT + t;
        if (cands.has(id)) continue;
        const sc = blockScore(sFeats[s]!, tFeats[t]!, 0.5);
        if (sc >= PAIR_FLOOR) cands.set(id, { s, t, score: sc });
      }
    }
  }
  const list = [...cands.values()].sort((a, b) => b.score - a.score || a.s - b.s || a.t - b.t);
  // Two best scores per block, to tell a clear match from an ambiguous one.
  const best1S = new Map<number, number>();
  const best2S = new Map<number, number>();
  const best1T = new Map<number, number>();
  const best2T = new Map<number, number>();
  const note = (b1: Map<number, number>, b2: Map<number, number>, id: number, sc: number): void => {
    const x = b1.get(id);
    if (x === undefined || sc > x) {
      if (x !== undefined) b2.set(id, x);
      b1.set(id, sc);
    } else if (!b2.has(id) || sc > b2.get(id)!) b2.set(id, sc);
  };
  for (const c of list) {
    note(best1S, best2S, c.s, c.score);
    note(best1T, best2T, c.t, c.score);
  }
  for (const c of list) {
    if (r.tOf[c.s]! >= 0 || r.sOf[c.t]! >= 0) continue;
    const second = Math.max(best2S.get(c.s) ?? 0, best2T.get(c.t) ?? 0);
    const ambiguous = second >= c.score - 0.05;
    setPair(r, c.s, c.t, c.score, ambiguous || !trusted(c.s, c.t));
  }
}

/** Weak leftover pass inside a section pair: same kinds of facts, forced weak. */
function matchWeakInSection(r: Result, sFeats: Feat[], tFeats: Feat[], ss: Section, ts: Section): void {
  const ls: number[] = [];
  const lt: number[] = [];
  for (let s = ss.start; s < ss.end; s++) if (r.tOf[s]! < 0 && sFeats[s]!.nFacts > 0) ls.push(s);
  for (let t = ts.start; t < ts.end; t++) if (r.sOf[t]! < 0 && tFeats[t]!.nFacts > 0) lt.push(t);
  if (ls.length === 0 || lt.length === 0 || ls.length * lt.length > LEFTOVER_PAIR_CAP) return;
  const cands: { s: number; t: number; score: number }[] = [];
  for (const s of ls) {
    for (const t of lt) {
      if (shared(sFeats[s]!.ct, tFeats[t]!.ct) === 0) continue;
      const sc = blockScore(sFeats[s]!, tFeats[t]!, 0.5);
      if (sc >= PAIR_FLOOR) cands.push({ s, t, score: sc });
    }
  }
  cands.sort((a, b) => b.score - a.score || a.s - b.s || a.t - b.t);
  for (const c of cands) {
    if (r.tOf[c.s]! >= 0 || r.sOf[c.t]! >= 0) continue;
    setPair(r, c.s, c.t, c.score, true);
  }
}

export function align(
  source: FlatDoc,
  target: FlatDoc,
  sourceFacts: Fact[][],
  targetFacts: Fact[][],
): AlignedPair[] {
  const nS = source.blocks.length;
  const nT = target.blocks.length;
  const intern: Intern = new Map();
  const sFeats = source.blocks.map((b) => featOf(b.kind, b.level ?? 0, b.text, sourceFacts[b.index] ?? [], intern));
  const tFeats = target.blocks.map((b) => featOf(b.kind, b.level ?? 0, b.text, targetFacts[b.index] ?? [], intern));
  const r: Result = {
    tOf: new Int32Array(nS).fill(-1),
    sOf: new Int32Array(nT).fill(-1),
    score: new Float64Array(nS),
    forced: new Uint8Array(nS),
  };
  const sSecs = buildSections(source, sFeats, intern);
  const tSecs = buildSections(target, tFeats, intern);
  const secPairs = alignSections(sSecs, tSecs);
  const pages: Pages = {
    source,
    target,
    sourceFacts,
    targetFacts,
    sourceSets: countSets(sourceFacts, source),
    targetSets: countSets(targetFacts, target),
  };
  const sameStructure = secPairs.map((sp) =>
    alignBlocksIn(r, sFeats, tFeats, sSecs[sp.s]!, tSecs[sp.t]!, sp.forcedWeak, pages),
  );
  mergePass(r, sFeats, tFeats, secPairs, sSecs);
  // A leftover pair is strong only inside one section pair that is not a same-shape section
  // (there, structure decides) and was not a guess. Across sections it is always weak.
  const secOfS = new Int32Array(nS);
  const secOfT = new Int32Array(nT);
  sSecs.forEach((sec, k) => secOfS.fill(k, sec.start, sec.end));
  tSecs.forEach((sec, k) => secOfT.fill(k, sec.start, sec.end));
  const pairOfS = new Int32Array(sSecs.length).fill(-1);
  secPairs.forEach((sp, k) => {
    pairOfS[sp.s] = k;
  });
  matchBySharedFacts(r, sFeats, tFeats, (s, t) => {
    const k = pairOfS[secOfS[s]!]!;
    return k >= 0 && secPairs[k]!.t === secOfT[t] && !sameStructure[k] && !secPairs[k]!.forcedWeak;
  });
  for (const sp of secPairs) matchWeakInSection(r, sFeats, tFeats, sSecs[sp.s]!, tSecs[sp.t]!);

  // Assemble: every block once. Order by source position; target-only entries follow
  // the nearest earlier target block that has a source partner.
  const entries: { key: number; tie: number; pair: AlignedPair }[] = [];
  const mergedInto = new Map<number, number[]>();
  for (let s = 0; s < nS; s++) {
    const t = r.tOf[s]!;
    if (t >= 0 && r.sOf[t] !== s) {
      const list = mergedInto.get(r.sOf[t]!);
      if (list) list.push(s);
      else mergedInto.set(r.sOf[t]!, [s]);
    }
  }
  for (let s = 0; s < nS; s++) {
    const t = r.tOf[s]!;
    if (t >= 0 && r.sOf[t] !== s) continue;
    if (t >= 0) {
      const forced = r.forced[s] === 1;
      const score = forced ? Math.min(r.score[s]!, WEAK_THRESHOLD - 0.01) : r.score[s]!;
      const pair: AlignedPair = { source: s, target: t, score, weak: score < WEAK_THRESHOLD };
      const extra = mergedInto.get(s);
      if (extra) pair.merged = extra;
      entries.push({ key: s, tie: t, pair });
    } else {
      entries.push({ key: s, tie: -1, pair: { source: s, score: 0, weak: false } });
    }
  }
  let anchor = -1;
  for (let t = 0; t < nT; t++) {
    const s = r.sOf[t]!;
    if (s >= 0) anchor = s;
    else entries.push({ key: anchor + 0.5, tie: t, pair: { target: t, score: 0, weak: false } });
  }
  entries.sort((a, b) => a.key - b.key || a.tie - b.tie);
  return entries.map((e) => e.pair);
}
