/**
 * Which line of the translation belongs to which line of the source, judged by the words that name the line
 * ('Taxi', 'Hôtel', 'France', 'Plan B'). Used only when values trade places between lines, where the values
 * alone cannot say whether the lines were sorted again or the values were swapped.
 *
 * Words are compared without any dictionary: the same word once case and accents are folded, or a cognate
 * (long shared start or nearly the same letter pairs). The evidence has three strengths:
 *   3  the same word
 *   2  a strong cognate: France and Francia, Europe and Europa, Canada and Kanada
 *   1  a weak likeness: Travel and Travail, Contact and Contract. It can only speak against a match, never for one.
 * A name is written with a capital or holds a digit. Two words in small letters on both pages are at most weak:
 * ordinary words are translated, so an ordinary word that is the same on both pages is chance.
 * When in doubt a line stays undecided, and an undecided line is CANNOT TELL for the caller.
 */
import type { Block, Fact, FactType } from './types';

/** A line must beat every other candidate by this much, seen from both pages. */
const MARGIN = 2;
/** A line needs at least one word of this strength for its match. */
const NEEDED = 2;
/** Evidence for only one line must be the same word, not a cognate. */
const EXACT = 3;
/** Longer than this and a line is a sentence, not a name: its words may mention other lines. */
const MAX_HEAD_WORDS = 6;
const MAX_LINE_WORDS = 4;

/** Small words of the four languages, and words that look alike in two of them and mean something else. */
const SKIPPED = new Set(
  (
    'the an and or of for to in on at is are be per by with from as it its no not all any our your this that ' +
    'der die das den dem des ein eine einen einem einer und oder von fur zu zum zur im am ist sind pro mit bei auf aus ' +
    'le la les un une de du et ou au aux en dans sur pour par est sont avec ce ' +
    'el los las una unos unas del al con por para es son se su ' +
    'also war hat man tag rat gift bad kind art fast mist chef brief wand hut rock boot stern bald links ' +
    'car pain main coin fin pays sale store bras chair four dire mode sort prune comment location rate ' +
    'once sin come red pie mayor'
  ).split(' '),
);

/** Put before a word written in small letters. Two such words are never more than a weak likeness. */
const SMALL = '~';

/** Facts that never name a line. A code does (HR-7), unless codes are what is compared. */
const VALUE_TYPES: FactType[] = ['number', 'percent', 'money', 'date', 'time', 'duration', 'url', 'email'];

function fold(word: string): string {
  return word.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\u00df/g, 'ss');
}

/** The text of a range with the values cut out. */
function without(text: string, from: number, to: number, facts: Fact[]): string {
  let out = '';
  let at = from;
  for (const f of facts) {
    if (f.end <= at || f.start >= to) continue;
    out += text.slice(at, Math.max(at, f.start)) + ' ';
    at = f.end;
  }
  return out + text.slice(at, Math.max(at, to));
}

function words(text: string): string[] {
  const out: string[] = [];
  let first = true;
  // A code such as HR-7 stays whole; a hyphenated word such as Hotel-Kosten is two words.
  for (const [chunk] of text.matchAll(/[\p{L}\p{N}]+(?:[-_.][\p{L}\p{N}]+)*/gu)) {
    for (const raw of /\p{N}/u.test(chunk) ? [chunk] : chunk.split(/[-_.]/)) {
      // One letter counts only as a name: the B of 'Plan B', not the article at the start of a sentence.
      const name = raw.length > 1 || (!first && /^\p{Lu}$/u.test(raw));
      first = false;
      const word = fold(raw);
      if (name && !SKIPPED.has(word)) out.push(/^\p{Lu}|\p{N}/u.test(raw) ? word : SMALL + word);
    }
  }
  return out;
}

/** The part of a line that names it, values removed, and whether a colon or a column sets it apart. */
function headOf(block: Block, facts: Fact[], type: FactType | undefined): { text: string; apart: boolean } {
  const values = facts.filter((f) => f.type === type || VALUE_TYPES.includes(f.type)).sort((a, b) => a.start - b.start);
  const own = values.filter((f) => f.type === type);
  const text = block.text;
  if (block.kind === 'tableRow') {
    let from = 0;
    for (const cell of text.split(' | ')) {
      const to = from + cell.length;
      if (!own.some((f) => f.start >= from && f.start < to)) {
        const cut = without(text, from, to, values);
        if (/\p{L}/u.test(cut)) return { text: cut, apart: true };
      }
      from = to + 3;
    }
    return { text: '', apart: true };
  }
  const firstValue = own[0]?.start ?? text.length;
  // The colon of a time or an address is part of the value, so values are blanked before the separator is looked for.
  let shown = text.slice(0, firstValue);
  for (const f of values) if (f.start < firstValue) shown = shown.slice(0, f.start) + ' '.repeat(Math.min(f.end, firstValue) - f.start) + shown.slice(f.end);
  const head = /:|[ \u00a0][-\u2013\u2014][ \u00a0]/.exec(shown);
  return { text: without(text, 0, head === null ? text.length : head.index, values), apart: head !== null };
}

/**
 * The words that name a line, values removed. For a table row the first cell without a value of the compared type.
 * Otherwise the text before a colon or dash, or the whole line when it is short. A long sentence names nothing.
 */
export function lineLabel(block: Block, facts: Fact[], type: FactType): string[] {
  const head = headOf(block, facts, type);
  const found = words(head.text);
  return found.length <= (head.apart ? MAX_HEAD_WORDS : MAX_LINE_WORDS) ? found : [];
}

/** How a list or table would be sorted by this line: the letters and digits of its name, folded. */
export function sortKey(block: Block, facts: Fact[]): string {
  const head = block.kind === 'tableRow' ? (block.text.split(' | ')[0] ?? '') : headOf(block, facts, undefined).text;
  return fold(head).replace(/[^\p{L}\p{N} ]+/gu, '').trim();
}

/**
 * True when the names stand in alphabetical order, which is what a translator sorts a list for. A last line out of
 * place ('Other', 'Total') does not count against it.
 */
export function alphabetical(keys: string[]): boolean {
  const rising = (list: string[]): boolean => list.every((k, i) => i === 0 || list[i - 1]!.localeCompare(k, 'en', { numeric: true }) <= 0);
  return keys.every((k) => k !== '') && new Set(keys).size > 1 && (rising(keys) || (keys.length > 3 && rising(keys.slice(0, -1))));
}

/** The strength of the best likeness between the words of two line names. */
export function nameLevel(a: string[], b: string[]): number {
  let best = 0;
  for (const u of a) {
    for (const v of b) {
      const level = wordLevel(u.replace(SMALL, ''), v.replace(SMALL, ''));
      best = Math.max(best, u.startsWith(SMALL) && v.startsWith(SMALL) ? Math.min(level, 1) : level);
    }
  }
  return best;
}

function letterPairs(word: string): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < word.length; i++) out.push(word.slice(i, i + 2));
  return out;
}

function dice(a: string, b: string): number {
  const left = letterPairs(a);
  const right = letterPairs(b);
  const total = left.length + right.length;
  let shared = 0;
  for (const pair of left) {
    const i = right.indexOf(pair);
    if (i < 0) continue;
    right.splice(i, 1);
    shared++;
  }
  return total === 0 ? 0 : (2 * shared) / total;
}

/** How alike two folded words are: 3 the same, 2 a strong cognate, 1 a weak likeness, 0 unrelated. */
export function wordLevel(a: string, b: string): 0 | 1 | 2 | 3 {
  if (a === b) return 3;
  // Short words and codes are the same or nothing.
  if (a.length < 4 || b.length < 4 || /\p{N}/u.test(a) || /\p{N}/u.test(b)) return 0;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const long = Math.max(a.length, b.length);
  if (start >= 4 && start / long >= 0.7) return 2;
  // Counting letter pairs is the slow part, so only for words that start or end alike (Canada, Kanada).
  if (start === 0 && a.slice(-3) !== b.slice(-3)) return 0;
  const likeness = dice(a, b);
  if (likeness >= 0.8 && Math.min(a.length, b.length) >= 6) return 2;
  return (start >= 4 && start / long >= 0.5) || likeness >= 0.6 ? 1 : 0;
}

interface Score {
  total: number;
  /** Strength of the best single word behind the total. */
  best: number;
}

/**
 * score[i] maps a target line to the evidence that it is the translation of source line i. A word counts for another
 * word only when neither has a better partner anywhere: 'Niger' does not count for 'Nigeria' when 'Niger' is there too.
 */
function scores(source: string[][], target: string[][]): Map<number, Score>[] {
  const postings = new Map<string, number[]>();
  target.forEach((line, j) => {
    for (const v of new Set(line)) {
      const list = postings.get(v);
      if (list) list.push(j);
      else postings.set(v, [j]);
    }
  });
  const bestOfTarget = new Map<string, number>();
  const partners = new Map<string, [string, number][]>();
  for (const line of source) {
    for (const u of line) {
      if (partners.has(u)) continue;
      const found: [string, number][] = [];
      for (const v of postings.keys()) {
        const small = u.startsWith(SMALL) && v.startsWith(SMALL);
        const alike = wordLevel(u.replace(SMALL, ''), v.replace(SMALL, ''));
        const level = small && alike > 1 ? 1 : alike;
        if (level === 0) continue;
        found.push([v, level]);
        if (level > (bestOfTarget.get(v) ?? 0)) bestOfTarget.set(v, level);
      }
      partners.set(u, found);
    }
  }
  return source.map((line) => {
    const row = new Map<number, Score>();
    for (const u of new Set(line)) {
      const found = partners.get(u)!;
      const top = found.reduce((m, [, level]) => Math.max(m, level), 0);
      const perLine = new Map<number, number>();
      for (const [v, level] of found) {
        if (level !== top || level !== bestOfTarget.get(v)) continue;
        for (const j of postings.get(v)!) perLine.set(j, level);
      }
      for (const [j, level] of perLine) {
        const s = row.get(j);
        if (s) {
          s.total += level;
          s.best = Math.max(s.best, level);
        } else row.set(j, { total: level, best: level });
      }
    }
    return row;
  });
}

/** The two highest totals of a row or column, to read a margin from. */
interface Top {
  at: number;
  first: number;
  second: number;
}

function push(top: Top, at: number, total: number): void {
  if (total > top.first) {
    top.second = top.first;
    top.first = total;
    top.at = at;
  } else if (total > top.second) top.second = total;
}

/**
 * source[i] and target[i] are the words of the two lines that the alignment paired; `involved` are the lines whose
 * values traded places. Returns for each decided line the target line it belongs to (itself when it did not move).
 * A line is decided by clear evidence seen from both pages. One involved line without evidence takes the one target
 * that is left, if the rest is decided. A line that moved is returned only together with the whole cycle it moved in,
 * so no target line is used twice or left over, and only when at least two lines of the cycle have their own evidence.
 * One exact name is enough to say that a line did NOT move, because the layout of the page says the same.
 * An empty map means: nothing is certain.
 */
export function matchLines(source: string[][], target: string[][], involved: number[]): Map<number, number> {
  const table = scores(source, target);
  const rows: Top[] = table.map(() => ({ at: -1, first: 0, second: 0 }));
  const columns: Top[] = target.map(() => ({ at: -1, first: 0, second: 0 }));
  table.forEach((row, i) => {
    for (const [j, s] of row) {
      push(rows[i]!, j, s.total);
      push(columns[j]!, i, s.total);
    }
  });
  const match = new Map<number, number>();
  let exact = false;
  rows.forEach((row, i) => {
    const j = row.at;
    if (j < 0) return;
    const column = columns[j]!;
    const best = table[i]!.get(j)!.best;
    if (best < NEEDED || column.at !== i || row.first - row.second < MARGIN || column.first - column.second < MARGIN) return;
    match.set(i, j);
    if (best >= EXACT) exact = true;
  });
  // One line with evidence: a cognate alone is too little to move or to condemn a value.
  if (match.size === 1 && !exact) return new Map();
  /** The lines decided by their own words, before any is filled in by elimination. */
  const named = new Set(match.keys());

  const open = involved.filter((i) => !match.has(i));
  const known = involved.filter((i) => match.has(i));
  if (open.length === 1 && (known.length > 1 || known.some((i) => table[i]!.get(match.get(i)!)!.best >= EXACT))) {
    const taken = new Set(match.values());
    const free = involved.filter((j) => !taken.has(j));
    if (free.length === 1) {
      const i = open[0]!;
      const j = free[0]!;
      // The line that is left must not look more like a line that is already taken.
      if ((table[i]!.get(j)?.total ?? 0) < rows[i]!.first) return new Map();
      match.set(i, j);
    }
  }

  const decided = new Map<number, number>();
  const seen = new Set<number>();
  for (const start of match.keys()) {
    const path: number[] = [];
    let i: number | undefined = start;
    while (i !== undefined && !seen.has(i)) {
      seen.add(i);
      path.push(i);
      i = match.get(i);
    }
    // Closed only when the walk came back to where it began. A move goes against the layout of the page, so one
    // name is not enough for it: the translator may have used that word for another line.
    if (i === start && (path.length === 1 || path.filter((k) => named.has(k)).length >= 2)) for (const k of path) decided.set(k, match.get(k)!);
  }
  return decided;
}
