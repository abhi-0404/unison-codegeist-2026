/** Small text scanning helpers. Unicode aware: \b does not know accented letters. */

const LETTER = /[\p{L}\p{M}]/u;

export function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

export function isLetter(ch: string | undefined): boolean {
  return ch !== undefined && ch !== '' && LETTER.test(ch);
}

/** Space, no-break space, narrow no-break space, thin space. Never a line break. */
export function isGap(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\u00a0' || ch === '\u202f' || ch === '\u2009';
}

export function isWhite(ch: string | undefined): boolean {
  return ch === undefined || isGap(ch) || ch === '\n' || ch === '\t' || ch === '\r';
}

/** End of the run of letters starting at i. */
export function letterEnd(text: string, i: number): number {
  let j = i;
  while (j < text.length && isLetter(text[j])) j++;
  return j;
}

/** End of letters joined by single hyphens, such as 'business-day'. */
export function hyphenWordEnd(text: string, i: number): number {
  let j = letterEnd(text, i);
  while ((text[j] === '-' || text[j] === '\u2011') && isLetter(text[j + 1])) {
    j = letterEnd(text, j + 1);
  }
  return j;
}

/** The letters-only word that ends right before position i, skipping gaps. */
export function wordBefore(text: string, i: number): string {
  let j = i;
  while (j > 0 && isGap(text[j - 1])) j--;
  let s = j;
  while (s > 0 && isLetter(text[s - 1])) s--;
  return text.slice(s, j).toLowerCase();
}

/** Marks of the characters already claimed by a fact. */
export type Mask = Uint8Array;

export function newMask(len: number): Mask {
  return new Uint8Array(len);
}

export function isClaimed(mask: Mask, start: number, end: number): boolean {
  for (let i = start; i < end; i++) if (mask[i] === 1) return true;
  return false;
}

export function claim(mask: Mask, start: number, end: number): void {
  mask.fill(1, Math.max(0, start), Math.min(mask.length, end));
}

/** First letter of a word is upper case. */
export function startsUpper(s: string): boolean {
  const c = s.charAt(0);
  return c !== '' && c !== c.toLowerCase() && c === c.toUpperCase();
}

/** Copy the capitalisation style of `like` onto `word`. */
export function matchCase(word: string, like: string): string {
  if (like.length > 1 && like === like.toUpperCase() && like !== like.toLowerCase()) return word.toUpperCase();
  if (startsUpper(like)) return word.charAt(0).toUpperCase() + word.slice(1);
  return word;
}
