import type { Lang } from '../types';
import { foldWord, matchMulti, numberWords } from './numwords';
import { hyphenWordEnd, isGap, isLetter } from './scan';

/**
 * Number words above 99 that use hundred or thousand words: two hundred, tres mil quinientos,
 * deux cent quatre-vingts, zweitausendfuenfhundert. Only phrases with such a word are returned,
 * so the plain words zero to one hundred stay with numwords.ts.
 */
export interface BigNumber {
  value: number;
  end: number;
  /** The phrase starts with the hundred or thousand word itself: mil euros, mille euros. */
  bare: boolean;
}

const ES_HUNDREDS: Record<string, number> = {
  doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400,
  quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
  ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};

const HUNDRED: Record<Lang, string[]> = { en: ['hundred'], de: [], fr: ['cent', 'cents'], es: ['cien', 'ciento'] };
const THOUSAND: Record<Lang, string[]> = { en: ['thousand'], de: [], fr: ['mille'], es: ['mil'] };

function smallValue(lang: Lang, word: string): number | undefined {
  const map = numberWords(lang);
  const nw = map.get(word) ?? map.get(foldWord(word));
  if (nw === undefined || nw.value < 1 || nw.value > 99) return undefined;
  return nw.value;
}

const DE_ONES = '(ein|zwei|drei|vier|f\u00fcnf|fuenf|sechs|sieben|acht|neun)';
const DE_HUNDRED = new RegExp(`^(?:${DE_ONES}?hundert)(?:und)?([a-z\u00e4\u00f6\u00fc\u00df]*)$`);

function deBelowThousand(w: string): number | undefined {
  const m = DE_HUNDRED.exec(w);
  if (m !== null) {
    const ones = m[1] === undefined ? 1 : smallValue('de', m[1]);
    if (ones === undefined) return undefined;
    const rest = m[2] ?? '';
    if (rest === '') return ones * 100;
    const r = smallValue('de', rest);
    return r === undefined ? undefined : ones * 100 + r;
  }
  return smallValue('de', w);
}

/** One German word: zweihundert, dreihundertf\u00fcnfzig, zweitausend, tausendeinhundert. */
function composeDe(text: string, i: number): BigNumber | undefined {
  const end = hyphenWordEnd(text, i);
  if (end - i > 40) return undefined;
  const w = text.slice(i, end).toLowerCase();
  if (!w.includes('hundert') && !w.includes('tausend')) return undefined;
  if (w === 'hundert' || w === 'einhundert') return undefined;
  const t = w.indexOf('tausend');
  if (t < 0) {
    const v = deBelowThousand(w);
    return v === undefined ? undefined : { value: v, end, bare: false };
  }
  const left = w.slice(0, t);
  const right = w.slice(t + 'tausend'.length);
  const l = left === '' ? 1 : deBelowThousand(left);
  const r = right === '' ? 0 : deBelowThousand(right.startsWith('und') ? right.slice(3) : right);
  if (l === undefined || r === undefined || l < 1) return undefined;
  // A lower case 'tausend' in running text is a count ('a thousand'); a capital letter is handled by the caller.
  return { value: l * 1000 + r, end, bare: false };
}

interface Word {
  w: string;
  start: number;
  end: number;
}

function readWords(text: string, i: number, max: number): Word[] {
  const out: Word[] = [];
  let p = i;
  while (out.length < max && isLetter(text[p])) {
    const e = hyphenWordEnd(text, p);
    out.push({ w: text.slice(p, e).toLowerCase(), start: p, end: e });
    if (isGap(text[e]) && isLetter(text[e + 1])) p = e + 1;
    else break;
  }
  return out;
}

export function composeBig(text: string, lang: Lang, i: number): BigNumber | undefined {
  if (lang === 'de') return composeDe(text, i);
  const words = readWords(text, i, 9);
  const first = words[0];
  if (first === undefined) return undefined;
  const hundreds = HUNDRED[lang];
  const thousands = THOUSAND[lang];
  let total = 0;
  let cur = 0;
  let sawBig = false;
  let thousandDone = false;
  let k = 0;
  let end = -1;
  let bare = false;
  let sawSmall = false;
  const isBigWord = (w: string | undefined): boolean =>
    w !== undefined && (hundreds.includes(w) || thousands.includes(w) || ES_HUNDREDS[w] !== undefined);
  while (k < words.length) {
    const cw = words[k] as Word;
    const w = cw.w;
    if (lang === 'en' && (w === 'a' || w === 'an') && k === 0 && isBigWord(words[1]?.w)) {
      cur = 1;
      sawSmall = true;
      k++;
      continue;
    }
    const mm = matchMulti(lang, words.slice(k, k + 3).map((x) => x.w));
    const m = mm !== undefined && mm.value < 100 ? mm : undefined;
    const small = m !== undefined ? m.value : smallValue(lang, w);
    if (small !== undefined && !(lang === 'es' && (w === 'cien' || w === 'ciento'))) {
      if (cur % 100 !== 0) break;
      cur += small;
      sawSmall = true;
      k += m !== undefined ? m.count : 1;
      if (sawBig) end = (words[k - 1] as Word).end;
      continue;
    }
    if (lang === 'es' && ES_HUNDREDS[w] !== undefined) {
      if (cur !== 0) break;
      cur = ES_HUNDREDS[w] as number;
      sawBig = true;
      end = cw.end;
      k++;
      continue;
    }
    if (hundreds.includes(w)) {
      if (lang === 'es') {
        if (cur !== 0) break;
        cur = 100;
      } else if (cur === 0) {
        if (lang === 'en') break;
        cur = 100;
        if (!sawSmall) bare = total === 0;
      } else if (cur >= 2 && cur <= 9) cur *= 100;
      else if (cur === 1 && lang === 'en') cur = 100;
      else break;
      sawBig = true;
      end = cw.end;
      k++;
      continue;
    }
    if (thousands.includes(w)) {
      if (thousandDone || cur > 999) break;
      if (cur === 0) {
        if (!sawSmall && total === 0) bare = true;
        total += 1000;
      } else total += cur * 1000;
      cur = 0;
      thousandDone = true;
      sawBig = true;
      end = cw.end;
      k++;
      continue;
    }
    if (lang === 'en' && w === 'and' && sawBig && (cur >= 100 || total > 0)) {
      const next = words[k + 1];
      if (next !== undefined && smallValue('en', next.w) !== undefined) {
        k++;
        continue;
      }
    }
    break;
  }
  if (!sawBig || end < 0) return undefined;
  const value = total + cur;
  if (value < 100 || (value === 100 && k === 1)) return undefined;
  return { value, end, bare };
}
