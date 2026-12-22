/**
 * Exact decimal arithmetic on plain decimal strings such as '-1000.5'.
 * Backed by BigInt, so no float rounding can change a fact value.
 */

interface Dec {
  neg: boolean;
  /** Absolute value times 10^scale. */
  int: bigint;
  scale: number;
}

function parseDec(s: string): Dec {
  let t = s;
  let neg = false;
  if (t.startsWith('-')) {
    neg = true;
    t = t.slice(1);
  }
  const dot = t.indexOf('.');
  const intPart = dot < 0 ? t : t.slice(0, dot);
  const frac = dot < 0 ? '' : t.slice(dot + 1);
  return { neg, int: BigInt((intPart === '' ? '0' : intPart) + frac), scale: frac.length };
}

function formatDec(d: Dec): string {
  let { int, scale } = d;
  if (int === 0n) return '0';
  while (scale > 0 && int % 10n === 0n) {
    int /= 10n;
    scale--;
  }
  const digits = int.toString().padStart(scale + 1, '0');
  const intPart = scale === 0 ? digits : digits.slice(0, digits.length - scale);
  const frac = scale === 0 ? '' : digits.slice(digits.length - scale);
  return (d.neg ? '-' : '') + intPart + (frac === '' ? '' : '.' + frac);
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

/** Normal form: no leading or trailing zeros, no '-0'. */
export function normDec(s: string): string {
  return formatDec(parseDec(s));
}

/** value * num / den as an exact finite decimal, or undefined when it has no finite expansion. */
export function scaleDec(s: string, num: bigint, den: bigint): string | undefined {
  const d = parseDec(s);
  let p = d.int * num;
  let q = den * 10n ** BigInt(d.scale);
  if (p === 0n) return '0';
  const g = gcd(p, q);
  p /= g;
  q /= g;
  let r = q;
  let twos = 0;
  let fives = 0;
  while (r % 2n === 0n) {
    r /= 2n;
    twos++;
  }
  while (r % 5n === 0n) {
    r /= 5n;
    fives++;
  }
  if (r !== 1n) return undefined;
  const k = Math.max(twos, fives);
  const mult = 10n ** BigInt(k) / q;
  return formatDec({ neg: d.neg, int: p * mult, scale: k });
}

/** value * 10^k, k may be negative. */
export function shiftDec(s: string, k: number): string {
  const out = k >= 0 ? scaleDec(s, 10n ** BigInt(k), 1n) : scaleDec(s, 1n, 10n ** BigInt(-k));
  return out ?? s;
}

export function addDec(a: string, b: string): string {
  const x = parseDec(a);
  const y = parseDec(b);
  const scale = Math.max(x.scale, y.scale);
  const xi = (x.neg ? -1n : 1n) * x.int * 10n ** BigInt(scale - x.scale);
  const yi = (y.neg ? -1n : 1n) * y.int * 10n ** BigInt(scale - y.scale);
  const sum = xi + yi;
  return formatDec({ neg: sum < 0n, int: sum < 0n ? -sum : sum, scale });
}

export function negDec(s: string): string {
  return s.startsWith('-') ? s.slice(1) : s === '0' ? s : '-' + s;
}

export function isIntegerDec(s: string): boolean {
  return !s.includes('.');
}

/** Number of digits after the point in a normalised value. */
export function fracLen(s: string): number {
  const dot = s.indexOf('.');
  return dot < 0 ? 0 : s.length - dot - 1;
}

export function cmpDec(a: string, b: string): number {
  const d = addDec(a, negDec(b));
  if (d === '0') return 0;
  return d.startsWith('-') ? -1 : 1;
}
