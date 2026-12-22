/**
 * Facts that are still unpaired in two aligned blocks but say the same thing in different words:
 *  - a plain number and a version code with the same digits ('upgrade to 5.3' and 'la version 5.3'),
 *  - a number written as an ordinal ('2nd', '13th') and the spelled-out ordinal ('zweiten', 'treizième'),
 *  - 'week 1' and 'die erste Woche',
 *  - a plain 1 and the article that says one ('1 digit' and 'eine Ziffer').
 * Only the version bridge may say AGREES (the digits are identical). The word bridges are guesses about words, so
 * they turn a missing and an extra fact into one CANNOT TELL and never AGREES. Anything else is left for the usual
 * leftover rules, so a changed ordinal ('2nd' against 'dritten') still ends as a missing or extra fact.
 */
import {
  afterReferenceWord,
  articleWords,
  isDigitOrdinal,
  negatesOrCounts,
  ordinalWords,
  sameUnitFamily,
  unitWordBefore,
} from './equiv';
import type { Block, Fact, FactRef, Finding, Lang, Verdict } from './types';

interface Side {
  ref: FactRef;
  used: boolean;
}

/** A range of one block, end exclusive. */
export interface Window {
  block: number;
  start: number;
  end: number;
}

export interface BridgeContext {
  sourceLang?: Lang;
  targetLang?: Lang;
  /** Where each side's words may be looked up: the blocks of the pair, or one cell of a table row. */
  source: Window[];
  target: Window[];
}

type MakeFinding = (
  verdict: Verdict,
  type: Fact['type'],
  source: FactRef | undefined,
  target: FactRef | undefined,
  reason?: string,
) => Finding;

interface Word {
  ref: FactRef;
  value: number;
  nextUnit?: Parameters<typeof sameUnitFamily>[0];
  used: boolean;
}

function numberRef(block: number, value: number, quote: string, start: number): FactRef {
  return { blockIndex: block, fact: { type: 'number', value: String(value), quote, start, end: start + quote.length } };
}

const overlaps = (sides: Side[], block: number, start: number, end: number): boolean =>
  sides.some((x) => x.ref.blockIndex === block && x.ref.fact.start < end && start < x.ref.fact.end);

function wordsOf(windows: Window[], blocks: Block[], lang: Lang, taken: Side[]): Word[] {
  const out: Word[] = [];
  for (const w of windows) {
    const text = blocks[w.block]?.text ?? '';
    for (const o of ordinalWords(text, lang)) {
      if (o.start < w.start || o.end > w.end || overlaps(taken, w.block, o.start, o.end)) continue;
      const word: Word = { ref: numberRef(w.block, o.value, o.quote, o.start), value: o.value, used: false };
      if (o.nextUnit !== undefined) word.nextUnit = o.nextUnit;
      out.push(word);
    }
  }
  return out;
}

function isPlainDigits(f: Fact): boolean {
  return f.type === 'number' && f.unit === undefined && f.ambiguous === undefined && /^\d{1,3}$/.test(f.quote) && f.value === f.quote;
}

/** True when the side still has a fact of this type that nothing has paired. The usual leftover rules decide those first. */
const hasLeftover = (side: Side[], type: Fact['type']): boolean => side.some((o) => !o.used && o.ref.fact.type === type);

export function bridgeWords(S: Side[], T: Side[], sBlocks: Block[], tBlocks: Block[], ctx: BridgeContext, finding: MakeFinding): Finding[] {
  const out: Finding[] = [];

  // A plain number against a version code with the same digits.
  const versions = (a: Side[], b: Side[], aIsSource: boolean): void => {
    for (const x of a) {
      const f = x.ref.fact;
      if (x.used || f.type !== 'number' || f.unit !== undefined || f.ambiguous !== undefined || !/^\d+(?:\.\d+)+$/.test(f.quote) || f.quote !== f.value) continue;
      if (hasLeftover(b, 'number')) continue;
      const y = b.find((o) => !o.used && o.ref.fact.type === 'code' && o.ref.fact.ambiguous === undefined && o.ref.fact.value === `v${f.quote}`);
      if (y === undefined) continue;
      x.used = true;
      y.used = true;
      out.push(aIsSource ? finding('AGREES', 'code', x.ref, y.ref) : finding('AGREES', 'code', y.ref, x.ref));
    }
  };
  versions(S, T, true);
  versions(T, S, false);

  if (ctx.sourceLang === undefined || ctx.targetLang === undefined) return out;

  // Ordinals and numbers that stand for an ordinal, against spelled-out ordinals of the other side.
  const ordinals = (a: Side[], aBlocks: Block[], aLang: Lang, b: Side[], wordsB: Word[], aIsSource: boolean): void => {
    for (const x of a) {
      if (x.used) continue;
      const f = x.ref.fact;
      let hit: Word | undefined;
      if (isDigitOrdinal(f)) {
        hit = wordsB.find((w) => !w.used && w.value === Number(f.value));
      } else if (isPlainDigits(f)) {
        // 'week 1' against 'die erste Woche': the number stands right after a unit word that the ordinal also counts.
        const unit = unitWordBefore(aBlocks[x.ref.blockIndex]?.text ?? '', f.start, aLang);
        if (unit === undefined) continue;
        hit = wordsB.find((w) => !w.used && w.value === Number(f.value) && w.nextUnit !== undefined && sameUnitFamily(w.nextUnit, unit));
      }
      if (hit === undefined || hasLeftover(b, 'number')) continue;
      hit.used = true;
      x.used = true;
      const reason = 'A number and a spelled-out ordinal may name the same position, but a word can also mean something else.';
      out.push(aIsSource ? finding('CANNOT TELL', 'number', x.ref, hit.ref, reason) : finding('CANNOT TELL', 'number', hit.ref, x.ref, reason));
    }
  };
  ordinals(S, sBlocks, ctx.sourceLang, T, wordsOf(ctx.target, tBlocks, ctx.targetLang, T), true);
  ordinals(T, tBlocks, ctx.targetLang, S, wordsOf(ctx.source, sBlocks, ctx.sourceLang, S), false);

  // A plain 1 against an article that can say one. An article is an article most of the time, so this is only
  // ever CANNOT TELL, and only when nothing else on the line argues against it.
  const articles = (a: Side[], aBlocks: Block[], b: Side[], bWin: Window[], bBlocks: Block[], bLang: Lang, aIsSource: boolean): void => {
    const words: { ref: FactRef; used: boolean }[] = [];
    let shaky = false;
    for (const w of bWin) {
      const text = bBlocks[w.block]?.text ?? '';
      if (negatesOrCounts(text.slice(w.start, w.end), bLang)) shaky = true;
      for (const o of articleWords(text, bLang)) {
        if (o.start >= w.start && o.end <= w.end && !overlaps(b, w.block, o.start, o.end)) words.push({ ref: numberRef(w.block, 1, o.quote, o.start), used: false });
      }
    }
    if (shaky || hasLeftover(b, 'number')) return;
    for (const x of a) {
      const f = x.ref.fact;
      if (x.used || !isPlainDigits(f) || f.value !== '1') continue;
      const text = aBlocks[x.ref.blockIndex]?.text ?? '';
      if (!/^[ \u00a0][\p{L}]/u.test(text.slice(f.end, f.end + 2)) || afterReferenceWord(text, f.start)) continue;
      const w = words.find((o) => !o.used);
      if (w === undefined) continue;
      w.used = true;
      x.used = true;
      const reason = 'A plain 1 on one side and an article on the other, which may or may not mean one.';
      out.push(aIsSource ? finding('CANNOT TELL', 'number', x.ref, w.ref, reason) : finding('CANNOT TELL', 'number', w.ref, x.ref, reason));
    }
  };
  articles(S, sBlocks, T, ctx.target, tBlocks, ctx.targetLang, true);
  articles(T, tBlocks, S, ctx.source, sBlocks, ctx.sourceLang, false);
  return out;
}
