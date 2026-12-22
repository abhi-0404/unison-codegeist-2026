/**
 * Compare the facts of aligned blocks and produce findings.
 *
 * Inside a pair: equal facts (type, value, unit) as multisets are AGREES. Ambiguous
 * facts only lead to CANNOT TELL. Leftovers of one type are paired in order as DIFFERS,
 * the rest are MISSING or EXTRA. When unsure the answer is CANNOT TELL, never AGREES.
 */
import { bridgeRanges } from './bridge';
import { bridgeWords, type Window } from './bridgewords';
import { ageCueBefore, asDuration, sameUnitFamily, unitWordAfter, yearsWritten } from './equiv';
import type { AlignedPair, Block, Fact, FactRef, FactType, Finding, FlatDoc, Lang, Verdict } from './types';

const TYPED_WITH_UNIT: FactType[] = ['money', 'percent', 'duration'];

const LANG = '(?:en|de|fr|es)(?:[-_][a-z]{2})?';
const LANG_HOST = new RegExp(`^(https?://)${LANG}\\.`, 'i');
const LANG_SEGMENT = new RegExp(`/${LANG}(?=/|$|\\?|#)`, 'gi');
const LANG_QUERY = /([?&](?:lang|locale|language|hl)=)[a-z]{2}(?:[-_][a-z]{2})?/gi;

function stripLanguage(u: string): string {
  return u.replace(LANG_HOST, '$1*.').replace(LANG_SEGMENT, '/*').replace(LANG_QUERY, '$1*');
}

/** Two urls that differ only in a language segment, a language host or a lang query value. */
export function differOnlyByLanguage(a: string, b: string): boolean {
  return a !== b && stripLanguage(a) === stripLanguage(b);
}

const PAGE_ID = /\/pages\/(\d+)(?:[/?#]|$)|[?&]pageId=(\d+)/i;
const HOST_LANG = new RegExp(`^${LANG}\\.`, 'i');

function pageId(u: string): string | undefined {
  const m = PAGE_ID.exec(u);
  return m ? (m[1] ?? m[2]) : undefined;
}

function hostOf(u: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(u)?.[1]?.toLowerCase() ?? '';
}

/** The language segment of the path, such as 'de' in /de/docs, or undefined. */
function pathLanguage(u: string): string | undefined {
  const path = u.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '').split(/[?#]/)[0] ?? '';
  return new RegExp(`(?:^|/)(${LANG})(?=/|$)`, 'i').exec(path)?.[1]?.toLowerCase();
}

/**
 * Two links that may be the same target in two languages: they differ only in the language part,
 * both are Confluence pages (a translated page has its own id and slug), only one has a language
 * segment or the segments differ, or the hosts differ only by a language prefix.
 */
export function maybeTranslatedLink(a: string, b: string): boolean {
  if (differOnlyByLanguage(a, b)) return true;
  const ia = pageId(a);
  const ib = pageId(b);
  if (ia !== undefined && ib !== undefined) return true;
  if (pathLanguage(a) !== pathLanguage(b)) return true;
  const ha = hostOf(a);
  const hb = hostOf(b);
  return ha !== hb && ha.replace(HOST_LANG, '') === hb.replace(HOST_LANG, '');
}

function datePrecision(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'day';
  if (/^\d{4}-\d{2}$/.test(v)) return 'month';
  if (v.startsWith('--')) return 'no year';
  return 'other';
}

function keyOf(f: Fact): string {
  return `${f.type}|${f.value}|${f.unit ?? ''}`;
}

function candidates(f: Fact): Set<string> {
  return new Set([f.value, ...(f.ambiguous?.candidates ?? [])]);
}

function related(a: Fact, b: Fact): boolean {
  const ca = candidates(a);
  for (const v of candidates(b)) if (ca.has(v)) return true;
  return false;
}

function unitName(f: Fact): string {
  return f.unit ?? 'none';
}

interface Side {
  ref: FactRef;
  used: boolean;
}

function finding(
  verdict: Verdict,
  type: FactType,
  source: FactRef | undefined,
  target: FactRef | undefined,
  reason?: string,
): Finding {
  const f: Finding = { verdict, type };
  if (source) f.source = source;
  if (target) f.target = target;
  if (reason !== undefined) f.reason = reason;
  return f;
}

function cannotTell(source: FactRef | undefined, target: FactRef | undefined, reason: string): Finding {
  return finding('CANNOT TELL', (source ?? target)!.fact.type, source, target, reason);
}

/** The blocks that the fact references point into, to read the text between two facts. */
interface PairTexts {
  source: Block[];
  target: Block[];
  /** Languages of the two pages. Without them the checks that read words next to a fact are skipped. */
  sourceLang?: Lang;
  targetLang?: Lang;
}

/** Where the words of one pair sit: the blocks of the pair, or one cell of a table row. */
interface PairWindows {
  source: Window[];
  target: Window[];
}

/** Result of comparing one aligned pair. missing and extra wait for the page-wide check. */
interface PairResult {
  done: Finding[];
  missing: Finding[];
  extra: Finding[];
}

/** Days a length of time can cover: a month is 28 to 31 days, so 6 weeks can never be 6 months. */
function dayBounds(f: Fact): [number, number] | undefined {
  const v = Number(f.value);
  if (!Number.isFinite(v)) return undefined;
  if (f.unit === 'day') return [v, v];
  if (f.unit === 'month') return [v * 28, v * 31];
  return undefined;
}

/** True when two lengths in different units (days against months) cannot be the same length of time. */
function durationsCannotMatch(a: Fact, b: Fact): boolean {
  if (a.type !== 'duration' || b.type !== 'duration' || a.ambiguous || b.ambiguous) return false;
  const x = dayBounds(a);
  const y = dayBounds(b);
  return x !== undefined && y !== undefined && (x[1] < y[0] || y[1] < x[0]);
}

/** Symbols that name more than one currency, with the codes each may stand for. */
const SHARED_SYMBOLS: Record<string, string[]> = {
  $: ['USD', 'CAD', 'AUD', 'NZD', 'MXN', 'HKD', 'SGD'],
  '\u00a5': ['JPY', 'CNY'],
  kr: ['SEK', 'NOK', 'DKK', 'ISK'],
};

/** True when a shared symbol ($, \u00a5, kr) may be the named currency on the other side. Any other unit pair is a real currency change. */
function maybeSameCurrency(x: string | undefined, y: string | undefined): boolean {
  if (x === undefined || y === undefined) return true;
  return (SHARED_SYMBOLS[x]?.includes(y) ?? false) || (SHARED_SYMBOLS[y]?.includes(x) ?? false);
}

function pairLeftover(s: FactRef, t: FactRef): Finding {
  const a = s.fact;
  const b = t.fact;
  if (a.unit !== b.unit && durationsCannotMatch(a, b)) return finding('DIFFERS', a.type, s, t);
  // Two different currencies are never the same amount; only '$' against one named dollar is unknown.
  if (a.unit !== b.unit && a.type === 'money' && b.type === 'money' && !maybeSameCurrency(a.unit, b.unit)) return finding('DIFFERS', a.type, s, t);
  if (a.unit !== b.unit) {
    return cannotTell(s, t, `Units differ (${unitName(a)} against ${unitName(b)}), so the values cannot be compared exactly.`);
  }
  if (a.type === 'url' && maybeTranslatedLink(a.value, b.value)) {
    return cannotTell(s, t, 'The links may be translated versions of one target, which may be intended.');
  }
  if (a.type === 'date' && datePrecision(a.value) !== datePrecision(b.value)) {
    return cannotTell(s, t, 'The dates have different precision (for example with and without a year).');
  }
  return finding('DIFFERS', a.type, s, t);
}

/** Words that introduce a reference to a part of a document: Section 3, Abschnitt 3, article 5, § 5. */
const REF_WORDS = new Set([
  'section', 'sections', 'article', 'articles', 'art', 'clause', 'clauses', 'chapter', 'chapters', 'chap', 'paragraph', 'para', 'point', 'item', '§',
  'abschnitt', 'artikel', 'absatz', 'kapitel', 'klausel', 'ziffer', 'paragraf',
  'chapitre', 'alinéa', 'alinea', 'paragraphe', 'point', 'rubrique',
  'capítulo', 'capitulo', 'apartado', 'artículo', 'articulo', 'cláusula', 'clausula', 'sección', 'seccion', 'párrafo', 'parrafo',
]);

/** Words before a four digit number that make it a year: since 2019, seit 2019, depuis 2019, desde 2019. */
const YEAR_CUES = new Set([
  'since', 'in', 'by', 'until', 'till', 'from', 'during', 'year', 'fy', 'of', 'before', 'after',
  'seit', 'im', 'bis', 'ab', 'von', 'jahr', 'jahres', 'ende', 'vor', 'nach', 'jahr',
  'depuis', 'en', 'dès', 'des', 'jusqu', 'année', 'annee', 'an', 'fin', 'avant', 'après', 'apres',
  'desde', 'hasta', 'año', 'ano', 'antes', 'después', 'despues',
]);

/**
 * Kind of a plain number: a reference to a part of the document, a year, or an ordinary number (''). A natural
 * reordering of different kinds ('Section 3 ... since 2019' against 'Abschnitt 3 ... seit 2019 ... 12') is not a swap.
 */
function numberKind(ref: FactRef, blocks: Block[]): string {
  const f = ref.fact;
  if (f.type !== 'number' || f.unit !== undefined || f.ambiguous) return '';
  const text = blocks[ref.blockIndex]?.text ?? '';
  const m = /([\p{L}\u00a7]+)\.?[ \u00a0]*$/u.exec(text.slice(Math.max(0, f.start - 24), f.start));
  const word = m?.[1]?.toLowerCase() ?? '';
  if (REF_WORDS.has(word)) return 'ref';
  if (/^(?:19|20)\d{2}$/.test(f.quote) && f.value === f.quote && YEAR_CUES.has(word)) return 'year';
  return '';
}

/**
 * Findings of one type and unit that sit in a different order in the translation are not
 * trusted: 'trial 14 days, refunds 30 days' against '30 Tage ... 14 Tage' may be a swap, and a
 * leftover pair next to a crossed agreeing pair would point a fix at the wrong place. Runs after
 * every pairing step, over AGREES and DIFFERS findings that have both a source and a target.
 *
 * Plain numbers are split by kind (reference, year, ordinary) only when the source and the target agree on the
 * kind of every pair of the group. If one pair changes kind (a section number on one side, an ordinary number on
 * the other) the whole group is checked as one. If a reference became an ordinary number and an ordinary number
 * became a reference, the values may have changed roles, and those pairs are CANNOT TELL.
 */
function flagReordered(done: Finding[], texts: PairTexts): Finding[] {
  const byType = new Map<string, { f: Finding; src: string; tgt: string }[]>();
  const reasons = new Map<Finding, string>();
  for (const f of done) {
    if ((f.verdict !== 'AGREES' && f.verdict !== 'DIFFERS') || !f.source || !f.target) continue;
    const src = numberKind(f.source, texts.source);
    const tgt = numberKind(f.target, texts.target);
    const k = `${f.type}|${f.source.fact.unit ?? ''}`;
    const list = byType.get(k);
    if (list) list.push({ f, src, tgt });
    else byType.set(k, [{ f, src, tgt }]);
  }
  const groups: Finding[][] = [];
  for (const list of byType.values()) {
    // A reference that became an ordinary number while an ordinary number became a reference: the values changed roles.
    if (list.some((x) => x.src === 'ref' && x.tgt !== 'ref') && list.some((x) => x.src !== 'ref' && x.tgt === 'ref')) {
      for (const x of list) {
        if ((x.src === 'ref') !== (x.tgt === 'ref')) reasons.set(x.f, 'A section reference on one side is an ordinary number on the other, so the values may have changed roles');
      }
    }
    if (list.every((x) => x.src === x.tgt)) {
      const byKind = new Map<string, Finding[]>();
      for (const x of list) {
        const g = byKind.get(x.src);
        if (g) g.push(x.f);
        else byKind.set(x.src, [x.f]);
      }
      groups.push(...byKind.values());
    } else groups.push(list.map((x) => x.f));
  }
  for (const list of groups) {
    const bySource = list
      .slice()
      .sort((x, y) => x.source!.blockIndex - y.source!.blockIndex || x.source!.fact.start - y.source!.fact.start);
    for (let i = 1; i < bySource.length; i++) {
      if (bySource[i]!.target!.fact.start < bySource[i - 1]!.target!.fact.start) {
        for (const f of list) reasons.set(f, 'Same values, different order');
        break;
      }
    }
  }
  if (reasons.size === 0) return done;
  return done.map((f) => {
    const r = reasons.get(f);
    return r === undefined ? f : cannotTell(f.source, f.target, r);
  });
}

/**
 * Two plain numbers with the same value that name different units a few words later ('5 unused days' and
 * '5 ungenutzte Wochen'). They must not agree.
 */
function unitClash(a: FactRef, b: FactRef, texts: PairTexts): boolean {
  const { sourceLang, targetLang } = texts;
  if (sourceLang === undefined || targetLang === undefined) return false;
  const plain = (f: Fact): boolean => f.type === 'number' && f.unit === undefined && !f.ambiguous;
  if (!plain(a.fact) || !plain(b.fact)) return false;
  const ka = unitWordAfter(texts.source[a.blockIndex]?.text ?? '', a.fact.end, sourceLang);
  const kb = unitWordAfter(texts.target[b.blockIndex]?.text ?? '', b.fact.end, targetLang);
  return ka !== undefined && kb !== undefined && !sameUnitFamily(ka, kb);
}

/**
 * A plain number on one side and a length of time on the other. These are guesses about words, so the answer is never
 * AGREES. 'cannot' when the plain number is the same length with its unit named a few words away ('5 unused days' and
 * '5 días'), an age that the other side gives in years ('under 25' and 'unter 25 Jahren') or only the digits match,
 * and undefined when they are unrelated.
 */
function plainAgainstDuration(plain: FactRef, plainSide: 'source' | 'target', typed: Fact, texts: PairTexts): 'cannot' | undefined {
  const x = plain.fact;
  const lang = plainSide === 'source' ? texts.sourceLang : texts.targetLang;
  const text = (plainSide === 'source' ? texts.source : texts.target)[plain.blockIndex]?.text ?? '';
  if (lang !== undefined && x.unit === undefined && !x.ambiguous && !typed.ambiguous) {
    const key = unitWordAfter(text, x.end, lang);
    if (key !== undefined) {
      const d = asDuration(x, key);
      if (d !== undefined && d.value === typed.value && d.unit === typed.unit) return 'cannot';
    }
    const years = yearsWritten(typed);
    if (years !== undefined && years === x.value && /^\d{1,3}$/.test(x.quote) && ageCueBefore(text, x.start, lang)) return 'cannot';
  }
  return x.value === typed.value ? 'cannot' : undefined;
}

function comparePair(sRefs: FactRef[], tRefs: FactRef[], texts: PairTexts, win?: PairWindows): PairResult {
  const res: PairResult = { done: [], missing: [], extra: [] };
  if (sRefs.length === 0 && tRefs.length === 0) return res;
  if (sRefs.length === 1 && tRefs.length === 1) {
    // Fast path for the common case of one fact on each side.
    const x = sRefs[0]!;
    const y = tRefs[0]!;
    if (!x.fact.ambiguous && !y.fact.ambiguous && keyOf(x.fact) === keyOf(y.fact) && !unitClash(x, y, texts)) {
      res.done.push(finding('AGREES', x.fact.type, x, y));
      return res;
    }
  }
  const S: Side[] = sRefs.map((ref) => ({ ref, used: false }));
  const T: Side[] = tRefs.map((ref) => ({ ref, used: false }));

  // 1. Equal unambiguous facts.
  const byKey = new Map<string, Side[]>();
  for (const t of T) {
    if (t.ref.fact.ambiguous) continue;
    const k = keyOf(t.ref.fact);
    const list = byKey.get(k);
    if (list) list.push(t);
    else byKey.set(k, [t]);
  }
  for (const s of S) {
    if (s.ref.fact.ambiguous) continue;
    const list = byKey.get(keyOf(s.ref.fact));
    const t = list?.find((x) => !x.used && !unitClash(s.ref, x.ref, texts));
    if (t) {
      s.used = true;
      t.used = true;
      res.done.push(finding('AGREES', s.ref.fact.type, s.ref, t.ref));
    }
  }

  // 2. Ambiguous facts: they consume a counterpart and only ever give CANNOT TELL.
  const takeFor = (a: Side, others: Side[]): Side | undefined => {
    const same = others.filter((o) => !o.used && o.ref.fact.type === a.ref.fact.type);
    return same.find((o) => related(a.ref.fact, o.ref.fact)) ?? same[0];
  };
  const ambiguousReason = (f: Fact): string =>
    `Ambiguous format: ${f.ambiguous?.reason ?? 'more than one reading'}. A person must decide.`;
  for (const s of S) {
    if (s.used || !s.ref.fact.ambiguous) continue;
    const t = takeFor(s, T);
    s.used = true;
    if (t) t.used = true;
    res.done.push(cannotTell(s.ref, t?.ref, ambiguousReason(s.ref.fact)));
  }
  for (const t of T) {
    if (t.used || !t.ref.fact.ambiguous) continue;
    const s = takeFor(t, S);
    t.used = true;
    if (s) s.used = true;
    res.done.push(cannotTell(s?.ref, t.ref, ambiguousReason(t.ref.fact)));
  }

  // 2a. 8 days against acht Tage: usually a week, but it can also mean eight days.
  const literalMatch = (a: Fact, b: Fact): boolean =>
    a.type === 'duration' && b.type === 'duration' && a.unit === b.unit && a.literal !== undefined && a.literal === b.value;
  for (const s of S) {
    if (s.used) continue;
    const t = T.find((x) => !x.used && (literalMatch(s.ref.fact, x.ref.fact) || literalMatch(x.ref.fact, s.ref.fact)));
    if (!t) continue;
    s.used = true;
    t.used = true;
    const phrase = (s.ref.fact.literal !== undefined ? s : t).ref.fact;
    res.done.push(cannotTell(s.ref, t.ref, `"${phrase.quote}" can mean ${phrase.value} or ${phrase.literal} days. A person must decide.`));
  }

  // 2b. Ranges of plain numbers against ranges of times or dates: 9-17 against 9 bis 17 Uhr.
  res.done.push(...bridgeRanges(S, T, texts.source, texts.target, finding));

  // 3. A plain number against a value with a unit, such as 30 against 30 days.
  const plainVsTyped = (a: Side[], b: Side[], aIsSource: boolean): void => {
    for (const x of a) {
      if (x.used || x.ref.fact.type !== 'number') continue;
      let kind: 'cannot' | undefined;
      const y = b.find((o) => {
        if (o.used || !TYPED_WITH_UNIT.includes(o.ref.fact.type)) return false;
        kind = o.ref.fact.type === 'duration' ? plainAgainstDuration(x.ref, aIsSource ? 'source' : 'target', o.ref.fact, texts) : o.ref.fact.value === x.ref.fact.value ? 'cannot' : undefined;
        return kind !== undefined;
      });
      if (!y) continue;
      x.used = true;
      y.used = true;
      const [sr, tr] = aIsSource ? [x.ref, y.ref] : [y.ref, x.ref];
      res.done.push(
        cannotTell(sr, tr, 'A plain number on one side matches a value with a unit on the other.'),
      );
    }
  };
  plainVsTyped(S, T, true);
  plainVsTyped(T, S, false);

  // 3b. Facts that say the same in other words: version codes, ordinals, the article for one.
  if (win !== undefined) {
    res.done.push(
      ...bridgeWords(
        S,
        T,
        texts.source,
        texts.target,
        { ...(texts.sourceLang !== undefined ? { sourceLang: texts.sourceLang } : {}), ...(texts.targetLang !== undefined ? { targetLang: texts.targetLang } : {}), ...win },
        finding,
      ),
    );
  }

  // 4. Leftovers of one type.
  const order: FactType[] = [];
  for (const x of [...S, ...T]) if (!x.used && !order.includes(x.ref.fact.type)) order.push(x.ref.fact.type);
  for (const type of order) {
    let ls = S.filter((x) => !x.used && x.ref.fact.type === type);
    let lt = T.filter((x) => !x.used && x.ref.fact.type === type);
    // Same unit with equal counts: pair in order.
    const units = new Set<string | undefined>([...ls, ...lt].map((x) => x.ref.fact.unit));
    for (const u of units) {
      const su = ls.filter((x) => x.ref.fact.unit === u);
      const tu = lt.filter((x) => x.ref.fact.unit === u);
      if (su.length === 0 || su.length !== tu.length) continue;
      su.forEach((x, i) => {
        const y = tu[i]!;
        x.used = true;
        y.used = true;
        res.done.push(pairLeftover(x.ref, y.ref));
      });
    }
    ls = ls.filter((x) => !x.used);
    lt = lt.filter((x) => !x.used);
    if (ls.length === 0) {
      for (const y of lt) res.extra.push(finding('EXTRA', type, undefined, y.ref));
    } else if (lt.length === 0) {
      for (const x of ls) res.missing.push(finding('MISSING', type, x.ref, undefined));
    } else if (ls.length === lt.length) {
      ls.forEach((x, i) => res.done.push(pairLeftover(x.ref, lt[i]!.ref)));
    } else {
      const reason = `${ls.length} value(s) in the source and ${lt.length} in the translation of this kind differ, and which belongs to which is a guess.`;
      const n = Math.min(ls.length, lt.length);
      for (let i = 0; i < n; i++) res.done.push(cannotTell(ls[i]!.ref, lt[i]!.ref, reason));
      for (let i = n; i < ls.length; i++) res.done.push(cannotTell(ls[i]!.ref, undefined, reason));
      for (let i = n; i < lt.length; i++) res.done.push(cannotTell(undefined, lt[i]!.ref, reason));
    }
  }
  res.done = flagReordered(res.done, texts);
  return res;
}

/** Index of the cell that holds each position, for a table row whose cells are joined with ' | '. */
function cellStarts(text: string): number[] {
  const starts: number[] = [];
  for (let i = text.indexOf(' | '); i >= 0; i = text.indexOf(' | ', i + 3)) starts.push(i + 3);
  return starts;
}

function cellOf(starts: number[], pos: number): number {
  let c = 0;
  while (c < starts.length && starts[c]! <= pos) c++;
  return c;
}

/**
 * Compare a pair of blocks. Table rows with the same number of cells are compared cell by cell.
 * `sBlocks` are the source blocks of the pair (more than one for a merge), `tBlock` the target block.
 */
function comparePairOf(
  sb: Block | undefined,
  tb: Block | undefined,
  sRefs: FactRef[],
  tRefs: FactRef[],
  texts: PairTexts,
  sBlocks: number[],
  tBlock: number,
): PairResult {
  const whole = (b: Block): Window => ({ block: b.index, start: 0, end: b.text.length });
  const winFull: PairWindows = {
    source: sBlocks.map((i) => whole(texts.source[i] as Block)),
    target: [whole(texts.target[tBlock] as Block)],
  };
  if (sb?.kind === 'tableRow' && tb?.kind === 'tableRow') {
    const ss = cellStarts(sb.text);
    const ts = cellStarts(tb.text);
    if (ss.length > 0 && ss.length === ts.length) {
      const out: PairResult = { done: [], missing: [], extra: [] };
      const sCells: FactRef[][] = Array.from({ length: ss.length + 1 }, () => []);
      const tCells: FactRef[][] = Array.from({ length: ts.length + 1 }, () => []);
      for (const x of sRefs) sCells[cellOf(ss, x.fact.start)]!.push(x);
      for (const x of tRefs) tCells[cellOf(ts, x.fact.start)]!.push(x);
      const bounds = (starts: number[], c: number, len: number): [number, number] => [c === 0 ? 0 : starts[c - 1]!, c < starts.length ? starts[c]! - 3 : len];
      for (let c = 0; c <= ss.length; c++) {
        const [s0, s1] = bounds(ss, c, sb.text.length);
        const [t0, t1] = bounds(ts, c, tb.text.length);
        const r = comparePair(sCells[c]!, tCells[c]!, texts, {
          source: [{ block: sb.index, start: s0, end: s1 }],
          target: [{ block: tb.index, start: t0, end: t1 }],
        });
        out.done.push(...r.done);
        out.missing.push(...r.missing);
        out.extra.push(...r.extra);
      }
      return out;
    }
  }
  return comparePair(sRefs, tRefs, texts, winFull);
}

const WEAK_REASON = 'The alignment of these blocks is weak, so they may not belong together.';

function refsOf(blockIndex: number, facts: Fact[][]): FactRef[] {
  return (facts[blockIndex] ?? []).map((fact) => ({ blockIndex, fact }));
}

export function countVerdicts(findings: Finding[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { AGREES: 0, DIFFERS: 0, MISSING: 0, EXTRA: 0, 'CANNOT TELL': 0 };
  for (const f of findings) counts[f.verdict]++;
  return counts;
}

export function compare(
  pairs: AlignedPair[],
  source: FlatDoc,
  target: FlatDoc,
  sourceFacts: Fact[][],
  targetFacts: Fact[][],
  langs?: { source: Lang; target: Lang },
): Finding[] {
  const done: Finding[] = [];
  let missing: Finding[] = [];
  let extra: Finding[] = [];
  const targetAnchor: number[] = [];
  /** The block on the other side that a missing or extra fact was compared against. */
  const partner = new Map<Finding, number>();

  for (const p of pairs) {
    if (p.source !== undefined && p.target !== undefined) {
      // A merge: several source blocks were translated as one target block, so their facts are
      // compared together (and never cell by cell).
      const sRefs = [p.source, ...(p.merged ?? [])].flatMap((b) => refsOf(b, sourceFacts));
      const res = comparePairOf(
        p.merged ? undefined : source.blocks[p.source],
        target.blocks[p.target],
        sRefs,
        refsOf(p.target, targetFacts),
        { source: source.blocks, target: target.blocks, ...(langs ? { sourceLang: langs.source, targetLang: langs.target } : {}) },
        [p.source, ...(p.merged ?? [])],
        p.target,
      );
      for (const f of res.missing) partner.set(f, p.target);
      for (const f of res.extra) partner.set(f, p.source);
      if (p.weak) {
        for (const f of [...res.done, ...res.missing, ...res.extra]) {
          done.push(cannotTell(f.source, f.target, WEAK_REASON));
        }
      } else {
        done.push(...res.done);
        missing.push(...res.missing);
        extra.push(...res.extra);
      }
    } else if (p.source !== undefined) {
      for (const ref of refsOf(p.source, sourceFacts)) {
        if (ref.fact.ambiguous) {
          done.push(cannotTell(ref, undefined, `Ambiguous format: ${ref.fact.ambiguous.reason}. A person must decide.`));
        } else missing.push(finding('MISSING', ref.fact.type, ref, undefined));
      }
    } else if (p.target !== undefined) {
      for (const ref of refsOf(p.target, targetFacts)) {
        if (ref.fact.ambiguous) {
          done.push(cannotTell(undefined, ref, `Ambiguous format: ${ref.fact.ambiguous.reason}. A person must decide.`));
        } else extra.push(finding('EXTRA', ref.fact.type, undefined, ref));
      }
    }
  }

  // A code that one side repeats in a line and the other keeps only in a heading or another line of the same
  // section (a product code in the heading and in the first sentence) is not a lost fact: the code is still there.
  const keptNearby = (doc: FlatDoc, facts: Fact[][], block: number | undefined, key: string): boolean => {
    const b = block === undefined ? undefined : doc.blocks[block];
    if (b === undefined) return false;
    // Only the nearest heading of the block, and never a phone number: a sibling line, a table row or a higher
    // heading that holds the same code does not say that this line still holds it.
    if (/^code\|\+?\d{6,}\|/.test(key)) return false;
    const heading = b.section.at(-1);
    const o = heading === undefined ? undefined : doc.blocks[heading];
    return o !== undefined && o.kind === 'heading' && o.index !== b.index && (facts[o.index] ?? []).some((x) => x.type === 'code' && !x.ambiguous && keyOf(x) === key);
  };
  missing = missing.filter((m) => m.source!.fact.type !== 'code' || m.source!.fact.ambiguous || !keptNearby(target, targetFacts, partner.get(m), keyOf(m.source!.fact)));
  extra = extra.filter((e) => e.target!.fact.type !== 'code' || e.target!.fact.ambiguous || !keptNearby(source, sourceFacts, partner.get(e), keyOf(e.target!.fact)));

  // Page-wide check: a missing fact that shows up as an extra one elsewhere is a move, not two errors.
  const usedExtra = new Set<Finding>();
  const usedMissing = new Set<Finding>();
  const moved = (m: Finding, e: Finding, reason: string): void => {
    usedMissing.add(m);
    usedExtra.add(e);
    done.push(cannotTell(m.source, e.target, reason));
  };
  const extraByKey = new Map<string, Finding[]>();
  for (const e of extra) {
    const k = keyOf(e.target!.fact);
    const list = extraByKey.get(k);
    if (list) list.push(e);
    else extraByKey.set(k, [e]);
  }
  for (const m of missing) {
    const e = extraByKey.get(keyOf(m.source!.fact))?.find((x) => !usedExtra.has(x));
    if (e) moved(m, e, 'Found in a different place: the same fact is missing here and extra elsewhere, so the blocks may have moved.');
  }
  const plainReason = 'A plain number on one side matches a value with a unit elsewhere on the other, so the text may have moved or changed shape.';
  for (const m of missing) {
    if (usedMissing.has(m)) continue;
    const mf = m.source!.fact;
    const e = extra.find((x) => {
      if (usedExtra.has(x)) return false;
      const ef = x.target!.fact;
      if (ef.value !== mf.value) return false;
      return (mf.type === 'number' && TYPED_WITH_UNIT.includes(ef.type)) || (ef.type === 'number' && TYPED_WITH_UNIT.includes(mf.type));
    });
    if (e) moved(m, e, plainReason);
  }
  for (const m of missing) if (!usedMissing.has(m)) done.push(m);
  for (const e of extra) if (!usedExtra.has(e)) done.push(e);

  // Order by source position, then target. A target-only finding sits after the source block that
  // precedes it in the aligned pairs.
  let lastSource = -1;
  for (const p of pairs) {
    if (p.source !== undefined) lastSource = p.source;
    if (p.target !== undefined) targetAnchor[p.target] = p.source !== undefined ? p.source : lastSource + 0.5;
  }
  const keyed = done.map((f, i) => {
    const k1 = f.source ? f.source.blockIndex : (targetAnchor[f.target!.blockIndex] ?? Number.MAX_SAFE_INTEGER);
    const k2 = f.source ? f.source.fact.start : f.target!.fact.start;
    const k3 = f.target ? f.target.blockIndex : -1;
    const k4 = f.target ? f.target.fact.start : -1;
    return { f, i, k1, k2, k3, k4 };
  });
  keyed.sort((a, b) => a.k1 - b.k1 || a.k2 - b.k2 || a.k3 - b.k3 || a.k4 - b.k4 || a.i - b.i);
  return keyed.map((x) => x.f);
}
