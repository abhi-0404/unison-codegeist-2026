/**
 * Compare the facts of aligned blocks and produce findings.
 *
 * Inside a pair: equal facts (type, value, unit) as multisets are AGREES. Ambiguous
 * facts only lead to CANNOT TELL. Leftovers of one type are paired in order as DIFFERS,
 * the rest are MISSING or EXTRA. When unsure the answer is CANNOT TELL, never AGREES.
 */
import { bridgeRanges } from './bridge';
import { bridgeWords, type Window } from './bridgewords';
import { dayPartAfter, hoursInPart } from './facts/times';
import { alphabetical, lineLabel, matchLines, nameLevel, sortKey } from './labels';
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

function pairLeftover(s: FactRef, t: FactRef, texts: PairTexts): Finding {
  const a = s.fact;
  const b = t.fact;
  // 5 km against 5000 m may be a conversion and 23 kg against 23 Pfund a mistake: a person decides, and no fix is offered.
  if (measureClash(s, t, texts)) {
    // No fix: the number is the same, so the mistake is in the unit, which a fix does not rewrite.
    if (sameNumberOtherSize(s, t, texts)) return { ...finding('DIFFERS', a.type, s, t), noFix: true, reason: 'The same number stands with another unit.' };
    return cannotTell(s, t, 'The units after these numbers differ, so the values cannot be compared exactly.');
  }
  if (twelveHoursApart(a, b)) return cannotTell(s, t, "A time with o'clock does not say morning or evening.");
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
 * Kind of a plain number: a reference to a part of the document, a year, its measurement unit, or an ordinary number (''). A natural
 * reordering of different kinds ('Section 3 ... since 2019' against 'Abschnitt 3 ... seit 2019 ... 12') is not a swap.
 */
function numberKind(ref: FactRef, blocks: Block[], lang: Lang | undefined): string {
  const f = ref.fact;
  if (f.type !== 'number' || f.unit !== undefined || f.ambiguous) return '';
  // '5 kg for 5 km' against 'sur 5 km, portez 5 kg' is no swap.
  const measure = lang === undefined ? undefined : measureAfter(ref, blocks, lang);
  if (measure !== undefined) return measure;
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
    const src = numberKind(f.source, texts.source, texts.sourceLang);
    const tgt = numberKind(f.target, texts.target, texts.targetLang);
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

/** Measurement units written after a plain number. Words that mean the same unit share a name. */
const MEASURES: [string, RegExp][] = [
  ['kg', /^(?:kg|[Kk]ilos?|[Kk]ilogramm?e?s?|[Kk]ilogramos?)$/],
  ['g', /^(?:g|[Gg]rams?|[Gg]ramm|[Gg]rammes?|[Gg]ramos?)$/],
  ['lb', /^(?:lbs?|pounds?|livres?|libras?)$/],
  // A German Pfund is 500 g and not a pound of 454 g.
  ['pfund', /^Pfund$/],
  ['km', /^(?:km|[Kk]ilomet(?:er|re)n?s?|[Kk]ilom\u00e8tres?|[Kk]il\u00f3metros?)$/],
  ['mile', /^(?:mph|[Mm]iles?|Meilen?|[Mm]illas?)$/],
  ['m', /^(?:m|[Mm]et(?:er|re)n?s?|m\u00e8tres?|[Mm]etros?)$/],
  ['cm', /^cm$/],
  ['mm', /^mm$/],
  ['kB', /^(?:kB|KB|kb)$/],
  ['MB', /^(?:MB|mb)$/],
  ['GB', /^(?:GB|gb)$/],
  ['TB', /^TB$/],
];
/** French bytes are octets. Only French, and only with a capital: 'to', 'go' and 'mo' are words elsewhere. */
const FRENCH_MEASURES: [string, RegExp][] = [
  ['kB', /^Ko$/],
  ['MB', /^Mo$/],
  ['GB', /^Go$/],
  ['TB', /^To$/],
];
/** Spanish 'miles' are thousands, not miles. */
const NOT_A_MEASURE: Partial<Record<Lang, RegExp>> = { es: /^miles$/i };

/** The measurement unit right after a plain number, or undefined. */
function measureAfter(ref: FactRef, blocks: Block[], lang: Lang): string | undefined {
  if (ref.fact.type !== 'number' || ref.fact.unit !== undefined) return undefined;
  const m = /^[ \u00a0\u202f]?(\p{L}+)([\u00b2\u00b3]|[23](?!\d)|[ \u00a0](?:carr\u00e9e?s?|cuadrad[oa]s?|cubes?|c\u00fabic[oa]s?)(?!\p{L}))?/u.exec((blocks[ref.blockIndex]?.text ?? '').slice(ref.fact.end, ref.fact.end + 36));
  if (m === null) return undefined;
  const word = m[1] as string;
  if (NOT_A_MEASURE[lang]?.test(word)) return undefined;
  const hit = MEASURES.find(([, re]) => re.test(word)) ?? (lang === 'fr' ? FRENCH_MEASURES.find(([, re]) => re.test(word)) : undefined);
  // A square or cube unit is another unit: 40 m\u00b2 is not 40 m.
  if (hit === undefined) return undefined;
  const power = m[2] ?? '';
  return hit[0] + (power === '' ? '' : /[\u00b33]|c[u\u00fa]b/.test(power) ? '3' : '2');
}

/** The size of each measurement unit in the smallest unit of its kind, to tell a slip from a possible conversion. */
const UNIT_SIZES: Record<string, [kind: string, size: number]> = {
  g: ['mass', 1], lb: ['mass', 453.59237], pfund: ['mass', 500], kg: ['mass', 1000],
  mm: ['length', 0.001], cm: ['length', 0.01], m: ['length', 1], km: ['length', 1000], mile: ['length', 1609.344],
  kB: ['data', 1e3], MB: ['data', 1e6], GB: ['data', 1e9], TB: ['data', 1e12],
};

/**
 * The same number in two units of one kind that are far apart ('250 MB' and '250 GB', '90 km' and '90 miles') cannot
 * be a conversion, so the quantities differ. A pound against a German Pfund is too close to say.
 */
function sameNumberOtherSize(a: FactRef, b: FactRef, texts: PairTexts): boolean {
  if (a.fact.value !== b.fact.value || Number(a.fact.value) === 0) return false;
  const x = UNIT_SIZES[measureAfter(a, texts.source, texts.sourceLang!) ?? ''];
  const y = UNIT_SIZES[measureAfter(b, texts.target, texts.targetLang!) ?? ''];
  return x !== undefined && y !== undefined && x[0] === y[0] && Math.max(x[1], y[1]) / Math.min(x[1], y[1]) >= 1.5;
}

/** Both numbers name a measurement unit and the units differ. */
function measureClash(a: FactRef, b: FactRef, texts: PairTexts): boolean {
  const { sourceLang, targetLang } = texts;
  if (sourceLang === undefined || targetLang === undefined) return false;
  const x = measureAfter(a, texts.source, sourceLang);
  const y = measureAfter(b, texts.target, targetLang);
  return x !== undefined && y !== undefined && x !== y;
}

const OCLOCK = /o['\u2019]clock$/i;
const OCLOCK_AFTER = /^[ \u00a0]o['\u2019]clock(?![\p{L}])/iu;
/** Words that put an o'clock in the second half of the day, wherever they stand in the block. */
const LATE_WORDS = /(?<!\p{L})(?:afternoons?|evenings?|(?:over|to)?nights?|nightly)(?!\p{L})/iu;

/** 10 o'clock against 22:00 may be the same hour of the evening. */
function twelveHoursApart(a: Fact, b: Fact): boolean {
  if (a.type !== 'time' || b.type !== 'time' || !(OCLOCK.test(a.quote) || OCLOCK.test(b.quote))) return false;
  return a.value.slice(3) === b.value.slice(3) && Math.abs(Number(a.value.slice(0, 2)) - Number(b.value.slice(0, 2))) === 12;
}

/** The hours of the day that 'N o'clock' and the words after it can name. Empty when no words narrow it down. */
function oclockHours(hour: number, rest: string): number[] {
  const word = /^[ \u00a0](?:(noon|midday)|(midnight)|([ap])\.?m\b)/i.exec(rest);
  if (word !== null) {
    if (word[3] === undefined) return [word[1] !== undefined ? 12 : 0];
    return [(hour % 12) + (word[3].toLowerCase() === 'p' ? 12 : 0)];
  }
  const part = dayPartAfter(rest, 0, 'en');
  return part === undefined ? [] : hoursInPart(hour, part.part);
}

/** English writes '10 o'clock' where the other languages write a clock time: 10 Uhr, 10 heures, las 10 horas. */
function bridgeOclock(a: Side[], b: Side[], aBlocks: Block[], aIsSource: boolean): Finding[] {
  const out: Finding[] = [];
  for (const x of a) {
    const f = x.ref.fact;
    if (x.used || f.type !== 'number' || f.unit !== undefined || f.ambiguous) continue;
    const after = (aBlocks[x.ref.blockIndex]?.text ?? '').slice(f.end);
    const oclock = OCLOCK_AFTER.exec(after);
    if (oclock === null) continue;
    const hour = Number(f.value);
    if (!Number.isInteger(hour) || hour < 1 || hour > 12) continue;
    const at = (h: number) => (o: Side): boolean => !o.used && o.ref.fact.type === 'time' && !o.ref.fact.ambiguous && o.ref.fact.value === `${String(h % 24).padStart(2, '0')}:00`;
    // Words such as 'in the evening' settle the hour. Without them the plain hour agrees and 12 hours later is unsure.
    const named = oclockHours(hour, after.slice(oclock[0].length));
    let same = named.length > 1 ? undefined : b.find(at(named[0] ?? hour));
    let y = same ?? (named.length === 0 ? b.find(at(hour + 12)) : named.length > 1 ? (b.find(at(named[0]!)) ?? b.find(at(named[1]!))) : undefined);
    // 'In the evening we open at 9 o'clock' against 9 Uhr: unless the words next to it say morning, the plain hour is unsure.
    if (LATE_WORDS.test(aBlocks[x.ref.blockIndex]?.text ?? '') && !(named.length === 1 && named[0] === hour)) {
      if (same?.ref.fact.value === `${String(hour).padStart(2, '0')}:00`) same = undefined;
      y ??= b.find(at(hour));
    }
    if (y === undefined) continue;
    x.used = true;
    y.used = true;
    const [s, t] = aIsSource ? [x.ref, y.ref] : [y.ref, x.ref];
    out.push(same ? finding('AGREES', 'time', s, t) : cannotTell(s, t, "A time with o'clock does not say morning or evening."));
  }
  return out;
}

function comparePair(sRefs: FactRef[], tRefs: FactRef[], texts: PairTexts, win?: PairWindows): PairResult {
  const res: PairResult = { done: [], missing: [], extra: [] };
  if (sRefs.length === 0 && tRefs.length === 0) return res;
  if (sRefs.length === 1 && tRefs.length === 1) {
    // Fast path for the common case of one fact on each side.
    const x = sRefs[0]!;
    const y = tRefs[0]!;
    if (!x.fact.ambiguous && !y.fact.ambiguous && keyOf(x.fact) === keyOf(y.fact) && !unitClash(x, y, texts) && !measureClash(x, y, texts)) {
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
    const t = list?.find((x) => !x.used && !unitClash(s.ref, x.ref, texts) && !measureClash(s.ref, x.ref, texts));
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

  res.done.push(...bridgeOclock(S, T, texts.source, true), ...bridgeOclock(T, S, texts.target, false));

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
        res.done.push(pairLeftover(x.ref, y.ref, texts));
      });
    }
    ls = ls.filter((x) => !x.used);
    lt = lt.filter((x) => !x.used);
    if (ls.length === 0) {
      for (const y of lt) res.extra.push(finding('EXTRA', type, undefined, y.ref));
    } else if (lt.length === 0) {
      for (const x of ls) res.missing.push(finding('MISSING', type, x.ref, undefined));
    } else if (ls.length === lt.length) {
      ls.forEach((x, i) => res.done.push(pairLeftover(x.ref, lt[i]!.ref, texts)));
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

/** The findings whose values only trade places among each other: each value is as often on the source side as on the target side. */
function tradedPlaces(findings: Finding[]): Finding[] {
  const from = (f: Finding): string => f.source!.fact.value;
  const to = (f: Finding): string => f.target!.fact.value;
  // First drop every value that the other side does not have at all, so one changed value does not spoil the rest.
  let g = findings;
  for (let before = -1; before !== g.length; ) {
    before = g.length;
    const sources = new Set(g.map(from));
    const targets = new Set(g.map(to));
    g = g.filter((f) => targets.has(from(f)) && sources.has(to(f)));
  }
  for (let before = -1; before !== g.length; ) {
    before = g.length;
    const balance = new Map<string, number>();
    for (const f of g) {
      balance.set(from(f), (balance.get(from(f)) ?? 0) + 1);
      balance.set(to(f), (balance.get(to(f)) ?? 0) - 1);
    }
    g = g.filter((f) => balance.get(from(f)) === 0 && balance.get(to(f)) === 0);
  }
  return g;
}

const SORTED_REASON = 'The same values stand in a different order, so the list or table may only be sorted differently.';
const MOVED_REASON = 'This value also stands on another line, so the lines may have moved. No fix is offered.';
const MATCHED_REASON = 'The lines stand in another order, so they were matched by their names.';

/** One line of the source with the line of the translation that the alignment paired with it, for one kind of fact. */
interface Line {
  source: number;
  target: number;
  findings: Finding[];
  /** False when the facts of the line cannot all be moved to another line: a fact without a partner, a weak pair. */
  whole: boolean;
}

/** What flagPermuted needs to read the lines of both pages. */
interface Pages {
  source: FlatDoc;
  target: FlatDoc;
  sourceFacts: Fact[][];
  targetFacts: Fact[][];
  texts: PairTexts;
}

/** The findings of one section, block kind and type, line by line. Lines with a partner on both sides only. */
function linesOf(findings: Finding[], extra: Set<string>): Line[] {
  const lines = new Map<number, Line>();
  const partial = new Set<number>();
  for (const f of findings) {
    if (!f.source || !f.target) {
      if (f.source) partial.add(f.source.blockIndex);
      continue;
    }
    const at = f.source.blockIndex;
    let line = lines.get(at);
    if (!line) lines.set(at, (line = { source: at, target: f.target.blockIndex, findings: [], whole: true }));
    line.findings.push(f);
    // A CANNOT TELL between equal units has a reason of its own (a weak pair, a changed order, another measure) that stays.
    const open = f.verdict === 'CANNOT TELL' && f.source.fact.unit === f.target.fact.unit;
    if (line.target !== f.target.blockIndex || open || f.source.fact.ambiguous || f.target.fact.ambiguous) line.whole = false;
  }
  // Two source lines translated as one line cannot be told apart.
  const uses = new Map<number, number>();
  for (const line of lines.values()) uses.set(line.target, (uses.get(line.target) ?? 0) + 1);
  for (const line of lines.values()) {
    if (partial.has(line.source) || uses.get(line.target) !== 1 || extra.has(`${line.target}|${line.findings[0]!.type}`)) line.whole = false;
  }
  return [...lines.values()];
}

/** The findings of source line `from` against the facts of the target line that carries its name. */
function rematch(from: Line, to: Line, texts: PairTexts): Finding[] | undefined {
  if (from.findings.length !== to.findings.length) return undefined;
  const sources = from.findings.map((f) => f.source!).sort((a, b) => a.fact.start - b.fact.start);
  const targets = to.findings.map((f) => f.target!).sort((a, b) => a.fact.start - b.fact.start);
  const out = sources.map((s, i) => {
    const t = targets[i]!;
    if (keyOf(s.fact) === keyOf(t.fact) && !unitClash(s, t, texts) && !measureClash(s, t, texts)) return finding('AGREES', s.fact.type, s, t);
    const left = pairLeftover(s, t, texts);
    return left.verdict === 'DIFFERS' ? { ...left, reason: MATCHED_REASON } : left;
  });
  // Two values that also changed places inside the line are no safer for being on another line.
  return flagReordered(out, texts);
}

/**
 * Lines whose values traded places are read by their names ('Taxi', 'Hôtel'). A line whose name clearly stands where
 * it was keeps its DIFFERS and its fix: the values really are wrong there. Lines whose names clearly moved are compared
 * with the line that now carries the name. Everything else stays as the values alone say. Changes `permuted` and
 * `moved` and returns the findings that replace the old ones of a moved line (empty for all but the first).
 */
function readByName(done: Finding[], permuted: Set<Finding>, moved: Set<Finding>, pages: Pages): Map<Finding, Finding[]> {
  const places = new Map<string, Finding[]>();
  const flagged = new Set<string>();
  /** Target lines that hold a value of a type with no partner in the source. */
  const extra = new Set<string>();
  for (const f of done) {
    if (!f.source) {
      extra.add(`${f.target!.blockIndex}|${f.type}`);
      continue;
    }
    const b = pages.source.blocks[f.source.blockIndex];
    const k = [b?.kind, b?.section.at(-1) ?? '', f.type].join('|');
    const list = places.get(k);
    if (list) list.push(f);
    else places.set(k, [f]);
    if (permuted.has(f) || moved.has(f)) flagged.add(k);
  }
  const replaced = new Map<Finding, Finding[]>();
  for (const k of flagged) {
    const lines = linesOf(places.get(k)!, extra);
    const type = places.get(k)![0]!.type;
    // Comparing every name with every other is slow on very long tables: there the answer stays CANNOT TELL.
    if (lines.length > 500) continue;
    const involved = lines.flatMap((l, i) => (l.findings.some((f) => permuted.has(f) || moved.has(f)) ? [i] : []));
    const match = matchLines(
      lines.map((l) => (l.whole ? lineLabel(pages.source.blocks[l.source]!, pages.sourceFacts[l.source] ?? [], type) : [])),
      lines.map((l) => (l.whole ? lineLabel(pages.target.blocks[l.target]!, pages.targetFacts[l.target] ?? [], type) : [])),
      involved,
    );
    const handled = new Set<number>();
    for (const start of match.keys()) {
      if (handled.has(start)) continue;
      const cycle = [start];
      for (let i = match.get(start)!; i !== start; i = match.get(i)!) cycle.push(i);
      for (const i of cycle) handled.add(i);
      // Only the lines whose values traded places are read again, with the lines they moved among.
      if (!cycle.some((i) => involved.includes(i)) || cycle.some((i) => !lines[i]!.whole)) continue;
      if (cycle.length === 1) {
        for (const f of lines[start]!.findings) {
          permuted.delete(f);
          moved.delete(f);
        }
        continue;
      }
      const next = cycle.map((i) => rematch(lines[i]!, lines[match.get(i)!]!, pages.texts));
      if (next.some((x) => x === undefined)) continue;
      cycle.forEach((i, n) => {
        lines[i]!.findings.forEach((f, m) => {
          permuted.delete(f);
          moved.delete(f);
          replaced.set(f, m === 0 ? next[n]! : []);
        });
      });
    }
  }
  return replaced;
}

const UNSORTED_REASON = 'The values stand on other lines and nothing shows that the list was sorted again. No fix is offered.';

/** A code, or a number that follows a word ('Severity 2'), names its line. A bare number may only count the rows. */
function namesItsLine(ref: FactRef, blocks: Block[]): boolean {
  if (ref.fact.type === 'code') return true;
  const before = (blocks[ref.blockIndex]?.text ?? '').slice(0, ref.fact.start).split(' | ').at(-1)!;
  return ref.fact.type === 'number' && /\p{L}[ \u00a0]$/u.test(before);
}

const NUMBERED_REASON = 'The line keeps its own number, so it did not move and its value differs. No fix is offered.';

/**
 * A line that holds its own code or number in the same place on both pages did not move. Returns that fact's type:
 * a code is a sure sign, a number may have been counted again after a re-sort.
 */
function stayed(f: Finding, done: Finding[], texts: PairTexts): FactType | undefined {
  return done.find(
    (o) =>
      o.verdict === 'AGREES' &&
      o.type !== f.type &&
      o.source!.blockIndex === f.source!.blockIndex &&
      o.target!.blockIndex === f.target!.blockIndex &&
      namesItsLine(o.source!, texts.source) &&
      namesItsLine(o.target!, texts.target) &&
      // The same value on a second line would not tell the two lines apart.
      !done.some((x) => x.source && x.source.blockIndex !== o.source!.blockIndex && x.type === o.type && x.source.fact.value === o.source!.fact.value),
  )?.type;
}

/** The lines with facts that stand in one list or table with this block. */
function peers(doc: FlatDoc, facts: Fact[][], at: number): Block[] {
  const own = doc.blocks[at]!;
  return doc.blocks.filter((b) => b.kind === own.kind && b.section.at(-1) === own.section.at(-1) && (facts[b.index]?.length ?? 0) > 0);
}

/** True when the lines go up, or down, by the values of this type at one place in the line. */
function sortedByValue(lines: Block[], facts: Fact[][], type: FactType, column: number): boolean {
  const values = lines.map((b) => facts[b.index]!.filter((x) => x.type === type)[column]?.value);
  const numbers = values.map((v) => (v === undefined ? NaN : Number(v.replace(/(?<=\d)[-:](?=\d)/g, ''))));
  if (numbers.some((v) => Number.isNaN(v))) return false;
  return numbers.every((v, i) => i === 0 || numbers[i - 1]! <= v) || numbers.every((v, i) => i === 0 || numbers[i - 1]! >= v);
}

/**
 * A translator sorts a list again to have it in order in the other language. 'none' when the translation is plainly
 * in no order (by name or by any column of this type), so there was no reason to move a line. Short lists are in
 * order or out of it by chance, so they are never judged.
 */
function reasonToSort(f: Finding, done: Finding[], pages: Pages): 'possible' | 'none' {
  // Paragraphs are not a list: a translator may well order them another way.
  const kind = pages.target.blocks[f.target!.blockIndex]!.kind;
  if (kind !== 'tableRow' && kind !== 'listItem') return 'possible';
  const target = peers(pages.target, pages.targetFacts, f.target!.blockIndex);
  if (target.length < 3) return 'possible';
  const keys = target.map((b) => sortKey(b, pages.targetFacts[b.index]!));
  if (keys.some((k) => k === '') || new Set(keys).size < 2 || alphabetical(keys)) return 'possible';
  const source = peers(pages.source, pages.sourceFacts, f.source!.blockIndex);
  // A name that stands on another line shows that lines did move, in whatever order.
  const label = (doc: FlatDoc, facts: Fact[][], at: number): string[] => lineLabel(doc.blocks[at]!, facts[at] ?? [], f.type);
  const here = new Set(source.map((b) => b.index));
  const names = target.map((b) => ({ at: b.index, name: label(pages.target, pages.targetFacts, b.index) }));
  const byIndex = new Map(names.map((n) => [n.at, n.name]));
  const seen = new Set<number>();
  const moved = done.some((o) => {
    if (!o.source || !o.target || !here.has(o.source.blockIndex) || seen.has(o.source.blockIndex)) return false;
    seen.add(o.source.blockIndex);
    const own = label(pages.source, pages.sourceFacts, o.source.blockIndex);
    if (own.length === 0) return false;
    const level = Math.max(1, nameLevel(own, byIndex.get(o.target.blockIndex) ?? []));
    return names.some((n) => n.at !== o.target!.blockIndex && nameLevel(own, n.name) > level);
  });
  if (moved) return 'possible';
  const columns = pages.targetFacts[f.target!.blockIndex]!.filter((x) => x.type === f.type).length;
  for (let c = 0; c < columns; c++) {
    if (sortedByValue(target, pages.targetFacts, f.type, c) && !sortedByValue(source, pages.sourceFacts, f.type, c)) return 'possible';
  }
  return 'none';
}

/**
 * A list or table that the translator sorted again pairs the wrong lines, and a fix would then break a correct page.
 * Looks at the DIFFERS findings of one section, block kind, type and unit:
 * - values that only trade places across lines become CANNOT TELL (values swapped inside one line stay DIFFERS),
 * - a DIFFERS that is left whose value belongs to another line keeps its verdict but gets no fix.
 * Where the names of the lines say clearly whether they moved, readByName then settles the finding instead.
 */
function flagPermuted(done: Finding[], pages: Pages): Finding[] {
  const source = pages.source;
  const groups = new Map<string, Finding[]>();
  for (const f of done) {
    if (f.verdict !== 'DIFFERS' || !f.source || !f.target) continue;
    // Equal values that differ in their unit are not a changed order.
    if (f.source.fact.unit !== f.target.fact.unit || f.source.fact.value === f.target.fact.value) continue;
    const b = source.blocks[f.source.blockIndex];
    const k = [b?.kind, b?.section.at(-1) ?? '', f.type, f.source.fact.unit ?? ''].join('|');
    const g = groups.get(k);
    if (g) g.push(f);
    else groups.set(k, [f]);
  }
  const permuted = new Set<Finding>();
  const moved = new Set<Finding>();
  for (const all of groups.values()) {
    const lines = new Map<number, Finding[]>();
    const bySource = new Map<string, Finding[]>();
    for (const f of all) {
      const line = f.source!.blockIndex;
      lines.set(line, [...(lines.get(line) ?? []), f]);
      const value = f.source!.fact.value;
      const list = bySource.get(value);
      if (list) list.push(f);
      else bySource.set(value, [f]);
    }
    const inOneLine = new Set([...lines.values()].flatMap(tradedPlaces));
    for (const f of tradedPlaces(all.filter((x) => !inOneLine.has(x)))) permuted.add(f);
    const linked = new Set<string>();
    for (const f of all) {
      const others = bySource.get(f.target!.fact.value);
      if (others?.some((o) => o.source!.blockIndex !== f.source!.blockIndex)) {
        moved.add(f);
        linked.add(f.target!.fact.value);
      }
    }
    for (const value of linked) for (const f of bySource.get(value) ?? []) moved.add(f);
  }
  // A line that holds another unit or currency still tells where a value went: 30 days and 12 months, €90 and $150.
  const place = (f: Finding): string => {
    const b = source.blocks[f.source!.blockIndex];
    return [b?.kind, b?.section.at(-1) ?? '', f.type].join('|');
  };
  const valueKey = (x: Fact): string => `${x.unit ?? ''}|${x.value}`;
  const open = done.filter((f) => f.verdict !== 'AGREES' && f.source !== undefined);
  const sourceLines = new Map<string, Set<number>>();
  const targetLines = new Map<string, Set<number>>();
  const add = (m: Map<string, Set<number>>, k: string, line: number): void => {
    const set = m.get(k);
    if (set) set.add(line);
    else m.set(k, new Set([line]));
  };
  for (const f of open) {
    add(sourceLines, `${place(f)}|${valueKey(f.source!.fact)}`, f.source!.blockIndex);
    if (f.target) add(targetLines, `${place(f)}|${valueKey(f.target.fact)}`, f.source!.blockIndex);
  }
  const elsewhere = (lines: Set<number> | undefined, own: number): boolean => lines !== undefined && (lines.size > 1 || !lines.has(own));
  for (const f of open) {
    if (f.verdict !== 'DIFFERS' || !f.target) continue;
    const own = f.source!.blockIndex;
    if (elsewhere(sourceLines.get(`${place(f)}|${valueKey(f.target.fact)}`), own) || elsewhere(targetLines.get(`${place(f)}|${valueKey(f.source!.fact)}`), own)) moved.add(f);
  }
  if (permuted.size === 0 && moved.size === 0) return done;
  const replaced = readByName(done, permuted, moved, pages);
  // Traded values that no name settles: a line that kept its own number did not move, and a translation that is in
  // no order was not sorted again. The second is reported, without a fix.
  const unsorted = new Map<Finding, string>();
  const judged = new Map<string, 'possible' | 'none'>();
  const judge = (f: Finding): 'possible' | 'none' => {
    const b = pages.target.blocks[f.target!.blockIndex]!;
    const k = [b.kind, b.section.at(-1) ?? '', f.type].join('|');
    let known = judged.get(k);
    if (known === undefined) judged.set(k, (known = reasonToSort(f, done, pages)));
    return known;
  };
  for (const f of [...permuted]) {
    if (replaced.has(f)) continue;
    const own = stayed(f, done, pages.texts);
    if (own === 'code') {
      permuted.delete(f);
      moved.delete(f);
    } else if (own !== undefined) {
      permuted.delete(f);
      unsorted.set(f, NUMBERED_REASON);
    } else if (judge(f) === 'none') {
      permuted.delete(f);
      unsorted.set(f, UNSORTED_REASON);
    }
  }
  return done.flatMap((f) => {
    const next = replaced.get(f);
    if (next !== undefined) return next;
    if (permuted.has(f)) return [cannotTell(f.source, f.target, SORTED_REASON)];
    const why = unsorted.get(f);
    if (why !== undefined) return [{ ...f, noFix: true, reason: why }];
    return [moved.has(f) ? { ...f, noFix: true, reason: MOVED_REASON } : f];
  });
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

  const texts: PairTexts = { source: source.blocks, target: target.blocks, ...(langs ? { sourceLang: langs.source, targetLang: langs.target } : {}) };
  const checked = flagPermuted(done, { source, target, sourceFacts, targetFacts, texts });

  // Order by source position, then target. A target-only finding sits after the source block that
  // precedes it in the aligned pairs.
  let lastSource = -1;
  for (const p of pairs) {
    if (p.source !== undefined) lastSource = p.source;
    if (p.target !== undefined) targetAnchor[p.target] = p.source !== undefined ? p.source : lastSource + 0.5;
  }
  const keyed = checked.map((f, i) => {
    const k1 = f.source ? f.source.blockIndex : (targetAnchor[f.target!.blockIndex] ?? Number.MAX_SAFE_INTEGER);
    const k2 = f.source ? f.source.fact.start : f.target!.fact.start;
    const k3 = f.target ? f.target.blockIndex : -1;
    const k4 = f.target ? f.target.fact.start : -1;
    return { f, i, k1, k2, k3, k4 };
  });
  keyed.sort((a, b) => a.k1 - b.k1 || a.k2 - b.k2 || a.k3 - b.k3 || a.k4 - b.k4 || a.i - b.i);
  return keyed.map((x) => x.f);
}
