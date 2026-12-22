/**
 * Ranges that are written as bare numbers on one side and as clock times or dates on the other.
 *
 * '9-17' in English is two plain numbers. '9 bis 17 Uhr' and 'de 9 h a 17 h' are two clock times,
 * and 'del 10 al 21' of a month named elsewhere is two plain numbers where the English says
 * '10 to 21 August'. The values are the same, only the type differs. This step runs on the facts
 * that are still unpaired and only on two numbers that sit next to each other as a range, so one
 * stray number never matches a time. A range against a range pairs the end points: equal hours (or
 * days) agree, the rest differ. The month must stand next to the range and be the only month of the block, else there is no date bridge.
 */
import { monthTable } from './facts/lexicon';
import type { Block, Fact, FactRef, Finding, Lang } from './types';

export interface BridgeSide {
  ref: FactRef;
  used: boolean;
}

const SEP = /^[ \t\u00a0\u202f]*(?:-|\u2013|\u2014|to|through|bis|auf|\u00e0|au|a|al|hasta)[ \t\u00a0\u202f]*$/i;

type Kind = 'hour' | 'day';

interface Range {
  a: BridgeSide;
  b: BridgeSide;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function isPlainNumber(f: Fact, max: number, min: number): boolean {
  return f.type === 'number' && f.ambiguous === undefined && f.unit === undefined && /^\d{1,2}$/.test(f.value) && f.quote === f.value && Number(f.value) >= min && Number(f.value) <= max;
}

function endpointOk(kind: Kind, f: Fact, numeric: boolean): boolean {
  if (f.ambiguous !== undefined) return false;
  if (kind === 'hour') return numeric ? isPlainNumber(f, 24, 0) : f.type === 'time';
  return numeric ? isPlainNumber(f, 31, 1) : f.type === 'date' && /^(?:\d{4})?-{1,2}\d{2}-\d{2}$/.test(f.value);
}

function rangesOf(sides: BridgeSide[], texts: Block[], kind: Kind, numeric: boolean): Range[] {
  const list = sides
    .filter((s) => !s.used && endpointOk(kind, s.ref.fact, numeric))
    .sort((x, y) => x.ref.blockIndex - y.ref.blockIndex || x.ref.fact.start - y.ref.fact.start);
  const out: Range[] = [];
  for (let i = 0; i + 1 < list.length; i++) {
    const a = list[i] as BridgeSide;
    const b = list[i + 1] as BridgeSide;
    if (a.ref.blockIndex !== b.ref.blockIndex) continue;
    const gap = texts[a.ref.blockIndex]?.text.slice(a.ref.fact.end, b.ref.fact.start);
    if (gap === undefined || !SEP.test(gap)) continue;
    out.push({ a, b });
    i++;
  }
  return out;
}

function endpointEqual(kind: Kind, num: Fact, other: Fact): boolean {
  if (kind === 'hour') return other.value === `${pad2(Number(num.value))}:00`;
  return Number(other.value.slice(-2)) === Number(num.value);
}

const LANGS: Lang[] = ['en', 'de', 'fr', 'es'];

/** Words that turn a month into a denial: nicht im August, no de agosto, not in August. */
const NEGATION = new Set(['no', 'not', 'nicht', 'kein', 'keine', 'pas', 'non', 'ne', 'sondern', 'but', 'sino', 'mais']);

interface MonthMention {
  month: number;
  start: number;
  end: number;
}

function monthMentions(text: string): MonthMention[] {
  const out: MonthMention[] = [];
  for (const m of text.matchAll(/\p{L}+/gu)) {
    const w = m[0].toLowerCase();
    for (const l of LANGS) {
      const hit = monthTable(l).get(w);
      if (hit !== undefined && !hit.abbr) {
        out.push({ month: hit.month, start: m.index ?? 0, end: (m.index ?? 0) + w.length });
        break;
      }
    }
  }
  return out;
}

const wordCount = (s: string): number => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;

/**
 * The block names exactly one month, it is the month of the dates, it stands close to the range (up to four
 * words before it or three words after it, as in 'En agosto cerramos del 10 al 21' or 'del 10 al 21 de agosto')
 * and no denial stands in front of it. Any other month in the block, or a month further away, stops the bridge.
 */
function namesMonth(text: string, month: number, from: number, to: number): boolean {
  const all = monthMentions(text);
  if (all.length === 0 || all.some((m) => m.month !== month)) return false;
  return all.some((m) => {
    if (m.end <= from) {
      if (wordCount(text.slice(m.end, from)) > 4) return false;
    } else if (m.start >= to) {
      if (wordCount(text.slice(to, m.start)) > 3) return false;
    } else return false;
    const lead = text.slice(Math.max(0, m.start - 20), m.start).toLowerCase().match(/\p{L}+/gu) ?? [];
    return !lead.slice(-3).some((w) => NEGATION.has(w));
  });
}

/**
 * Pairs number ranges with time ranges or date ranges. `numbersAreSource` tells which side holds the
 * plain numbers. Returns the findings and marks the used facts.
 */
export function bridgeRanges(
  S: BridgeSide[],
  T: BridgeSide[],
  sText: Block[],
  tText: Block[],
  finding: (verdict: Finding['verdict'], type: Fact['type'], s: FactRef | undefined, t: FactRef | undefined, reason?: string) => Finding,
): Finding[] {
  const done: Finding[] = [];
  for (const kind of ['hour', 'day'] as const) {
    for (const numbersAreSource of [true, false]) {
      const numSide = numbersAreSource ? S : T;
      const otherSide = numbersAreSource ? T : S;
      const numTexts = numbersAreSource ? sText : tText;
      const otherTexts = numbersAreSource ? tText : sText;
      const nums = rangesOf(numSide, numTexts, kind, true);
      const others = rangesOf(otherSide, otherTexts, kind, false);
      if (nums.length === 0 || others.length === 0) continue;
      const free = new Set(others);
      const pairs: [Range, Range][] = [];
      const equal = (n: Range, o: Range): boolean =>
        endpointEqual(kind, n.a.ref.fact, o.a.ref.fact) && endpointEqual(kind, n.b.ref.fact, o.b.ref.fact);
      const leftoverNums: Range[] = [];
      for (const n of nums) {
        const o = [...free].find((x) => equal(n, x));
        if (o === undefined) {
          leftoverNums.push(n);
          continue;
        }
        free.delete(o);
        pairs.push([n, o]);
      }
      const leftoverOthers = [...free];
      if (leftoverNums.length === leftoverOthers.length) {
        leftoverNums.forEach((n, i) => pairs.push([n, leftoverOthers[i] as Range]));
      }
      for (const [n, o] of pairs) {
        if (kind === 'day') {
          // The date ranges name a month; the plain numbers need the same month in their block.
          const text = numTexts[n.a.ref.blockIndex]?.text ?? '';
          const month = Number(o.a.ref.fact.value.slice(-5, -3));
          if (Number(o.b.ref.fact.value.slice(-5, -3)) !== month) continue;
          if (!namesMonth(text, month, n.a.ref.fact.start, n.b.ref.fact.end)) continue;
        }
        for (const [x, y] of [[n.a, o.a], [n.b, o.b]] as const) {
          const same = endpointEqual(kind, x.ref.fact, y.ref.fact);
          x.used = true;
          y.used = true;
          const s = numbersAreSource ? x : y;
          const t = numbersAreSource ? y : x;
          if (same) done.push(finding('AGREES', kind === 'hour' ? 'time' : 'date', s.ref, t.ref));
          else done.push(finding('DIFFERS', kind === 'hour' ? 'time' : 'date', s.ref, t.ref));
        }
      }
    }
  }
  return done;
}
