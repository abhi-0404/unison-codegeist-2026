import type { Fact } from '../types';
import type { UnitKey } from './lexicon';

/** A range of the quote, end exclusive. */
export interface Span {
  start: number;
  end: number;
  text: string;
}

/** How a number was written, so that another value can be written the same way. */
export interface NumStyle extends Span {
  kind: 'digits' | 'word';
  neg: boolean;
  groupSep?: string;
  decimalSep?: string;
  decimals: number;
  /** The minus sign is outside the number span, in front of a currency sign. */
  signOutside?: boolean;
  /** A number word repeated in digits and brackets, 'thirty (30)': the gap before the bracket. */
  parenGap?: string;
}

export interface MultSpan extends Span {
  exp: number;
  /** Id of a multiplier word, absent for an attached abbreviation such as k. */
  id?: string;
}

export interface CurSpan extends Span {
  unit: string;
  type: 'sym' | 'code' | 'word';
  where: 'prefix' | 'suffix';
  wordId?: string;
}

export interface UnitSpan extends Span {
  key: UnitKey;
  variant?: string;
  abbr: boolean;
  adj: boolean;
  /** The unit follows the number after a hyphen: 30-day. */
  hyphen: boolean;
  /** A compound noun that ends in a unit (Urlaubstage): it is read, but a fix never rewrites it. */
  fixed?: boolean;
}

export interface DatePart extends Span {
  kind: 'day' | 'month' | 'year';
  /** Month written as a name, abbreviation or digits. */
  style?: 'name' | 'abbr' | 'digits';
  /** Day or month written with a leading zero, two digit year. */
  padded?: boolean;
  /** Abbreviation written with a dot. */
  dot?: boolean;
}

export type Detail =
  | { t: 'number'; num: NumStyle; ord?: Span; mult?: MultSpan }
  | { t: 'percent'; num: NumStyle }
  | { t: 'money'; num: NumStyle; cur: CurSpan; mult?: MultSpan }
  | { t: 'duration'; num: NumStyle; unit: UnitSpan; compound: boolean }
  | { t: 'time'; hour: Span; minute?: Span; seconds?: Span; marker?: Span; ampm: boolean; word: boolean }
  | { t: 'date'; parts: DatePart[] }
  | { t: 'url' | 'email' }
  | { t: 'code'; kind: 'whole' | 'prefixed' | 'phone' | 'section'; id?: Span };

export interface Cand {
  fact: Fact;
  d: Detail;
  /** The fact comes from a link mark: it may share its range with other facts. */
  href?: boolean;
}

export function mkFact(
  type: Fact['type'],
  value: string,
  quote: string,
  start: number,
  unit?: string,
  ambiguous?: Fact['ambiguous'],
): Fact {
  const f: Fact = { type, value, quote, start, end: start + quote.length };
  if (unit !== undefined) f.unit = unit;
  if (ambiguous !== undefined) f.ambiguous = ambiguous;
  return f;
}
