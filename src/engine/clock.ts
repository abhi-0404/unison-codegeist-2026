/**
 * French writes a clock time as '16 h 42', which on its own reads as a length of 16 hours 42 minutes. The other
 * page settles it: there the same moment is a time.
 */
import type { Block, Fact, Lang } from './types';

/** '16 h', '16 h 42', '16h42': at most 24 hours, and two digits of minutes if any. */
const CLOCK = /^([01]?\d|2[0-4])[ \u00a0\u202f]?h(?:[ \u00a0\u202f]?([0-5]\d))?$/;
/** Words before 'N h' that make it a length of time whatever the other page says. */
const LENGTH_WORDS = /(?<!\p{L})(?:pendant|durant|dur\u00e9e(?: (?:du|de|des|de la) \p{L}+)?|dure|durent|durer|en|sous|environ|moins de|plus de)\s*(?:de\s+)?:?[ \u00a0]*$/iu;
/** Words after 'N h' that make it a length: 9 h par jour, 8 h de travail, 2 h d'affilée, 35 h/semaine. */
const TRAIL = /^[ \u00a0]*(?:\/|(?:par|de travail|d['\u2019]affil\u00e9e)(?!\p{L}))/iu;

function clockOf(f: Fact): string | undefined {
  if (f.type !== 'duration' || f.unit !== 'minute' || f.ambiguous) return undefined;
  const m = CLOCK.exec(f.quote);
  if (m === null || (m[1] === '24' && (m[2] ?? '00') !== '00')) return undefined;
  return `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}`;
}

/**
 * The facts of a French page with 'H h MM' read as a time of day where the other page shows that it is one: the
 * other page has the same time and no length of time of that size, or it has times and no hours or minutes at all.
 * A page that states real lengths of time keeps every other 'H h' as a length, and an hour alone ('7 h') needs the
 * same time on the other page.
 */
export function asClockTimes(facts: Fact[][], blocks: Block[], lang: Lang, other: Fact[][]): Fact[][] {
  if (lang !== 'fr') return facts;
  const times = new Set<string>();
  const lengths = new Set<string>();
  for (const list of other) {
    for (const f of list) {
      if (f.type === 'time') times.add(f.value);
      if (f.type === 'duration' && f.unit === 'minute') lengths.add(f.value);
    }
  }
  if (times.size === 0) return facts;
  return facts.map((list, b) => {
    let changed = false;
    const out = list.map((f) => {
      const value = clockOf(f);
      if (value === undefined || lengths.has(f.value) || (!times.has(value) && (lengths.size > 0 || /h$/.test(f.quote)))) return f;
      if (TRAIL.test((blocks[b]?.text ?? '').slice(f.end, f.end + 24))) return f;
      if (LENGTH_WORDS.test((blocks[b]?.text ?? '').slice(Math.max(0, f.start - 24), f.start))) return f;
      changed = true;
      const time: Fact = { type: 'time', value, quote: f.quote, start: f.start, end: f.end };
      return time;
    });
    return changed ? out : list;
  });
}
