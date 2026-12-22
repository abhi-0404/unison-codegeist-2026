/**
 * Equivalences that the fact extractor cannot see inside one block: a number that stands next to its unit
 * only in the other language, and spelled-out ordinals. They are used by the comparison of two aligned blocks
 * and only ever turn a leftover pair into AGREES when both sides provably say the same thing. Anything else
 * stays as it was.
 */
import { deCompoundUnit, unitTable, UNIT_BASE, type UnitKey } from './facts/lexicon';
import { foldWord } from './facts/numwords';
import { toDuration } from './facts/quantity';
import { isDigit, isGap, isLetter, letterEnd, wordBefore } from './facts/scan';
import type { Fact, Lang } from './types';

// ---------- a unit word a few words after a number ----------

/** The unit of a word of this language, or undefined. Abbreviations never count. */
function unitOfWord(word: string, lang: Lang): UnitKey | undefined {
  const w = word.toLowerCase();
  const form = unitTable(lang).get(w);
  if (form !== undefined) return form.abbr === true || form.adj === true ? undefined : form.key;
  if (lang === 'de') {
    const c = deCompoundUnit(word);
    if (c !== undefined && c.abbr !== true) return c.key;
  }
  return undefined;
}

/**
 * Words that may stand between a number and its unit without changing what the number counts: '5 unused days',
 * '30 bezahlte Urlaubstage', '8 premières semaines'. Any other word (per, pro, par, por, each, of, a) ends the search.
 */
const MODIFIERS = new Set([
  'unused', 'paid', 'unpaid', 'first', 'last', 'next', 'working', 'business', 'calendar', 'consecutive', 'additional', 'extra', 'free', 'full', 'remaining',
  'bezahlte', 'bezahlten', 'unbezahlte', 'unbezahlten', 'erste', 'ersten', 'letzte', 'letzten', 'nächste', 'nächsten', 'aufeinanderfolgende', 'aufeinanderfolgenden',
  'zusätzliche', 'zusätzlichen', 'weitere', 'weiteren', 'freie', 'freien', 'volle', 'vollen', 'restliche', 'restlichen', 'ungenutzte', 'ungenutzten', 'verbleibende', 'verbleibenden',
  'premières', 'premiers', 'dernières', 'derniers', 'prochains', 'prochaines', 'consécutifs', 'consécutives', 'supplémentaires', 'ouvrés', 'ouvrables', 'payés', 'payées',
  'restants', 'restantes', 'gratuits', 'gratuites', 'inutilisés', 'inutilisées',
  'primeras', 'primeros', 'últimas', 'últimos', 'próximas', 'próximos', 'consecutivas', 'consecutivos', 'adicionales', 'laborables', 'hábiles', 'pagadas', 'pagados', 'gratuitas', 'gratuitos',
]);

/**
 * The unit named after `pos` when only up to two modifier words from a small list stand between:
 * '5 unused days' and '30 bezahlte Urlaubstage' name days, '8 premières semaines' names weeks.
 */
export function unitWordAfter(text: string, pos: number, lang: Lang): UnitKey | undefined {
  let p = pos;
  for (let k = 0; k < 3; k++) {
    if (!isGap(text[p]) || isGap(text[p + 1]) || !isLetter(text[p + 1])) return undefined;
    p++;
    const e = letterEnd(text, p);
    const word = text.slice(p, e);
    const key = unitOfWord(word, lang);
    if (key !== undefined) return k === 0 ? undefined : key;
    if (!MODIFIERS.has(word.toLowerCase())) return undefined;
    p = e;
  }
  return undefined;
}

/** The plain number written as this length of time, for example 5 and day give 5 days. */
export function asDuration(plain: Fact, key: UnitKey): { value: string; unit: string } | undefined {
  if (plain.type !== 'number' || plain.unit !== undefined || plain.ambiguous !== undefined) return undefined;
  return toDuration(plain.value, key);
}

// ---------- ages ----------

/** Words that speak of an age by themselves, per language: English 'alter' is a verb, so each language has its own list. */
const AGE_WORDS: Record<Lang, Set<string>> = {
  en: new Set(['aged', 'age', 'ages', 'older', 'younger']),
  de: new Set(['alter']),
  fr: new Set(['âgés', 'âgées', 'agés', 'âge']),
  es: new Set(['menores', 'mayores', 'edad', 'edades']),
};

/** Words that bound a number (under 25, unter 25, moins de 12). They speak of an age only right after a word for people. */
const BOUND_WORDS: Record<Lang, Set<string>> = {
  en: new Set(['under', 'over', 'below', 'above', 'from']),
  de: new Set(['unter', 'über', 'ueber', 'von', 'ab']),
  fr: new Set(['moins', 'plus']),
  es: new Set(['menos', 'más', 'mas']),
};

/** Starts of words for people, in the four languages. */
const PEOPLE = [
  'child', 'kid', 'adult', 'driver', 'rider', 'passenger', 'teen', 'minor', 'infant', 'toddler', 'student', 'person', 'people', 'guest',
  'senior', 'youth', 'junior', 'member', 'applicant', 'participant', 'travell', 'traveler', 'visitor', 'player',
  'kind', 'erwachsen', 'fahrer', 'jugend', 'personen', 'gäste', 'gast', 'studierend', 'teilnehm', 'besucher', 'mitglied', 'reisende',
  'enfant', 'adulte', 'conduct', 'jeune', 'voyageur', 'étudiant', 'etudiant', 'visiteur', 'membre',
  'niñ', 'nino', 'adulto', 'joven', 'jóvenes', 'persona', 'estudiante', 'pasajero', 'huésped', 'participante', 'visitante', 'miembro',
];

const isPeopleWord = (w: string): boolean => w !== '' && PEOPLE.some((p) => w.startsWith(p));

/** The word before `pos`, skipping gaps and an opening bracket, with the position where it starts. */
function prevWord(text: string, pos: number): { w: string; start: number } {
  let p = pos;
  while (p > 0 && (isGap(text[p - 1]) || text[p - 1] === '(')) p--;
  const w = wordBefore(text, p);
  return { w, start: p - w.length };
}

const RANGE_BEFORE = /(\d+)[ \u00a0\u202f]*(?:-|\u2013|to|bis|à|a|au|al|and|und|et|y)[ \u00a0\u202f]*$/i;

/**
 * A word that speaks of an age right before the number: aged 6 to 12, menores de 6, or a bound word that stands
 * directly after a word for people: Drivers under 25, Kinder (unter 6), enfants de moins de 12.
 */
export function ageCueBefore(text: string, start: number, lang: Lang): boolean {
  let pos = start;
  for (let hop = 0; hop < 3; hop++) {
    let a = prevWord(text, pos);
    if (AGE_WORDS[lang].has(a.w)) return true;
    if (a.w === 'de' || a.w === 'd' || a.w === 'than') a = prevWord(text, a.start);
    if (AGE_WORDS[lang].has(a.w)) return true;
    if (BOUND_WORDS[lang].has(a.w)) {
      let c = prevWord(text, a.start);
      if (c.w === 'de' || c.w === 'd') c = prevWord(text, c.start);
      if (isPeopleWord(c.w)) return true;
    }
    const m = RANGE_BEFORE.exec(text.slice(0, pos));
    if (m === null) return false;
    pos = m.index;
  }
  return false;
}

/** An amount of years written with digits: 25 Jahren, 12 ans. The digits as written, or undefined. */
export function yearsWritten(f: Fact): string | undefined {
  if (f.type !== 'duration' || f.unit !== 'month' || f.ambiguous !== undefined) return undefined;
  const m = /^(\d{1,3})(?![\d.,])/.exec(f.quote);
  if (m === null) return undefined;
  const digits = m[1] as string;
  return Number(f.value) === Number(digits) * 12 && Number(digits) > 0 ? digits : undefined;
}

// ---------- ordinals ----------

const SUFFIX = /^\d{1,3}(?:st|nd|rd|th|er|re|\u00e8re|ere|e|\u00e8me|eme|\.?\u00ba|\.?\u00aa)$/i;

/** A number written with digits as an ordinal: 2nd, 13th, 2e, 3.º. Its value is the digits. */
export function isDigitOrdinal(f: Fact): boolean {
  return f.type === 'number' && f.unit === undefined && f.ambiguous === undefined && SUFFIX.test(f.quote) && /^\d+$/.test(f.value);
}

const EN: [string, number][] = [
  ['first', 1], ['second', 2], ['third', 3], ['fourth', 4], ['fifth', 5], ['sixth', 6], ['seventh', 7], ['eighth', 8], ['ninth', 9],
  ['tenth', 10], ['eleventh', 11], ['twelfth', 12], ['thirteenth', 13], ['fourteenth', 14], ['fifteenth', 15], ['sixteenth', 16],
  ['seventeenth', 17], ['eighteenth', 18], ['nineteenth', 19], ['twentieth', 20],
];
const DE_STEM: [string, number][] = [
  ['erst', 1], ['zweit', 2], ['dritt', 3], ['viert', 4], ['fünft', 5], ['sechst', 6], ['siebt', 7], ['neunt', 9], ['zehnt', 10],
  ['elft', 11], ['zwölft', 12], ['dreizehnt', 13], ['vierzehnt', 14], ['fünfzehnt', 15], ['sechzehnt', 16], ['siebzehnt', 17],
  ['achtzehnt', 18], ['neunzehnt', 19], ['zwanzigst', 20],
];
const FR_STEM: [string, number][] = [
  ['deuxi\u00e8me', 2], ['troisi\u00e8me', 3], ['quatri\u00e8me', 4], ['cinqui\u00e8me', 5], ['sixi\u00e8me', 6], ['septi\u00e8me', 7], ['huiti\u00e8me', 8],
  ['neuvi\u00e8me', 9], ['dixi\u00e8me', 10], ['onzi\u00e8me', 11], ['douzi\u00e8me', 12], ['treizi\u00e8me', 13], ['quatorzi\u00e8me', 14], ['quinzi\u00e8me', 15],
  ['seizi\u00e8me', 16], ['dix-septi\u00e8me', 17], ['dix-huiti\u00e8me', 18], ['dix-neuvi\u00e8me', 19], ['vingti\u00e8me', 20],
];
const ES_STEM: [string, number][] = [
  ['primer', 1], ['segund', 2], ['tercer', 3], ['cuart', 4], ['quint', 5], ['sext', 6], ['s\u00e9ptim', 7], ['octav', 8], ['noven', 9], ['d\u00e9cim', 10],
  ['und\u00e9cim', 11], ['duod\u00e9cim', 12], ['decimotercer', 13], ['decimocuart', 14], ['decimoquint', 15], ['decimosext', 16],
  ['decimos\u00e9ptim', 17], ['decimoctav', 18], ['decimonoven', 19], ['vig\u00e9sim', 20],
];

function buildOrdinals(lang: Lang): Map<string, number> {
  const m = new Map<string, number>();
  const put = (w: string, v: number): void => {
    m.set(w, v);
    m.set(foldWord(w), v);
  };
  if (lang === 'en') for (const [w, v] of EN) put(w, v);
  if (lang === 'de') for (const [s, v] of DE_STEM) for (const e of ['e', 'en', 'er', 'es', 'em']) put(s + e, v);
  if (lang === 'fr') {
    for (const [s, v] of FR_STEM) for (const e of ['', 's']) put(s + e, v);
    for (const w of ['premier', 'premiers', 'premi\u00e8re', 'premi\u00e8res']) put(w, 1);
  }
  if (lang === 'es') {
    for (const [s, v] of ES_STEM) {
      if (s === 'primer' || s === 'tercer' || s === 'decimotercer') {
        put(s, v);
        put(s === 'primer' ? 'primero' : s + 'o', v);
        put(s === 'primer' ? 'primera' : s + 'a', v);
        put(s === 'primer' ? 'primeros' : s + 'os', v);
        put(s === 'primer' ? 'primeras' : s + 'as', v);
        if (s === 'tercer') put('terceras', v);
        continue;
      }
      for (const e of s === 'segund' ? ['o', 'a'] : ['o', 'a', 'os', 'as']) put(s + e, v);
    }
  }
  return m;
}

/** Ordinal words that are also ordinary words: second (a unit), cuarto (a room), quinta (a villa), achten (to heed, dropped). */
function needsNoun(word: string, lang: Lang): boolean {
  const w = foldWord(word.toLowerCase());
  if (lang === 'en') return w === 'second';
  if (lang === 'es') return /^(?:cuart|quint|segund|decim)/.test(w);
  return false;
}

const NOT_A_NOUN = new Set([
  'de', 'del', 'en', 'a', 'al', 'y', 'o', 'e', 'u', 'con', 'para', 'por', 'que', 'la', 'el', 'los', 'las', 'un', 'una', 'junto', 'sin', 'of', 'and', 'or', 'to', 'in', 'on', 'at', 'for', 'the', 'a', 'an',
]);

/** A word that can be the thing counted follows after one gap: 'quinta planta', 'second approver', not 'cuarto de baño'. */
function nounFollows(text: string, end: number): boolean {
  if (!isGap(text[end]) || !isLetter(text[end + 1])) return false;
  const e = letterEnd(text, end + 1);
  return !NOT_A_NOUN.has(text.slice(end + 1, e).toLowerCase());
}

const ordinalCache: Partial<Record<Lang, Map<string, number>>> = {};

export interface OrdinalWord {
  value: number;
  start: number;
  end: number;
  quote: string;
  /** The unit named by the word right after, such as week in 'zweiten Woche'. */
  nextUnit?: UnitKey;
}

/** Spelled-out ordinals of one to twenty in a text. A word that is also another kind of word (second, cuarto) is only read next to what it counts. */
export function ordinalWords(text: string, lang: Lang): OrdinalWord[] {
  const table = (ordinalCache[lang] ??= buildOrdinals(lang));
  const out: OrdinalWord[] = [];
  let i = 0;
  while (i < text.length) {
    if (!isLetter(text[i]) || isLetter(text[i - 1]) || isDigit(text[i - 1])) {
      i++;
      continue;
    }
    let e = letterEnd(text, i);
    while ((text[e] === '-' || text[e] === '\u2011') && isLetter(text[e + 1])) e = letterEnd(text, e + 1);
    const word = text.slice(i, e);
    const value = table.get(word.toLowerCase()) ?? table.get(foldWord(word.toLowerCase()));
    // German adjectives are written small: a capital ordinal is a noun (Dritte, Zweite) unless a noun follows it.
    const capitalNoun = lang === 'de' && word.charAt(0) !== word.charAt(0).toLowerCase() && !nounFollows(text, e);
    if (value !== undefined && !isDigit(text[e]) && !capitalNoun && (!needsNoun(word, lang) || nounFollows(text, e))) {
      const w: OrdinalWord = { value, start: i, end: e, quote: word };
      if (isGap(text[e]) && isLetter(text[e + 1])) {
        const ne = letterEnd(text, e + 1);
        const key = unitOfWord(text.slice(e + 1, ne), lang);
        if (key !== undefined) w.nextUnit = key;
      }
      out.push(w);
    }
    i = e;
  }
  return out;
}

/**
 * Ordinals that name a position in a unit of time are spelled as a plain number before the unit in some pages:
 * 'week 1' is 'die erste Woche'. The unit word right before a plain number, or undefined.
 */
export function unitWordBefore(text: string, pos: number, lang: Lang): UnitKey | undefined {
  const w = wordBefore(text, pos);
  return w === '' ? undefined : unitOfWord(w, lang);
}

export function sameUnitFamily(a: UnitKey, b: UnitKey): boolean {
  return a === b || (UNIT_BASE[a].unit === UNIT_BASE[b].unit && UNIT_BASE[a].num === UNIT_BASE[b].num && UNIT_BASE[a].den === UNIT_BASE[b].den);
}

// ---------- the number one ----------

const ARTICLES: Record<Lang, Set<string>> = {
  en: new Set(),
  de: new Set(['ein', 'eine', 'einen', 'einem', 'einer', 'eines']),
  fr: new Set(['un', 'une']),
  es: new Set(['un', 'una', 'uno']),
};

export interface ArticleWord {
  start: number;
  end: number;
  quote: string;
}

/** Articles that also say one, each followed by a word: 'eine Ziffer', 'un chiffre'. */
export function articleWords(text: string, lang: Lang): ArticleWord[] {
  const set = ARTICLES[lang];
  const out: ArticleWord[] = [];
  if (set.size === 0) return out;
  let i = 0;
  while (i < text.length) {
    if (!isLetter(text[i]) || isLetter(text[i - 1]) || isDigit(text[i - 1])) {
      i++;
      continue;
    }
    const e = letterEnd(text, i);
    const word = text.slice(i, e);
    if (set.has(word.toLowerCase()) && isGap(text[e]) && isLetter(text[e + 1])) out.push({ start: i, end: e, quote: word });
    i = e;
  }
  return out;
}

// ---------- words that argue against a pairing ----------

const NEGATIONS_AND_QUANTIFIERS = new Set([
  'no', 'not', 'none', 'without', 'never', 'few', 'several', 'some', 'many', 'couple',
  'kein', 'keine', 'keinen', 'keinem', 'keiner', 'keines', 'ohne', 'nicht', 'nie', 'niemals', 'paar', 'einige', 'einigen', 'mehrere', 'mehreren', 'viele', 'wenige', 'zahlreiche', 'diverse',
  'aucun', 'aucune', 'sans', 'ne', 'pas', 'jamais', 'quelques', 'plusieurs', 'beaucoup',
  'ningún', 'ningun', 'ninguna', 'ninguno', 'sin', 'nunca', 'nada', 'unos', 'unas', 'varios', 'varias', 'algunos', 'algunas', 'pocos', 'pocas', 'muchos', 'muchas',
]);

/** The text holds a negation or a vague quantity, so an article in it may not stand for one. */
export function negatesOrCounts(text: string, _lang: Lang): boolean {
  return (text.toLowerCase().match(/[\p{L}]+/gu) ?? []).some((w) => NEGATIONS_AND_QUANTIFIERS.has(w));
}

const REFERENCE_WORDS = new Set([
  'section', 'sections', 'step', 'steps', 'chapter', 'chapters', 'article', 'articles', 'item', 'items', 'point', 'page', 'pages', 'figure', 'table', 'level', 'tier', 'plan', 'type', 'version', 'option', 'phase', 'part', 'no', 'nr', 'number', 'day', 'week', 'month', 'line', 'row', 'question', 'rule', 'rule', 'law', 'clause', 'appendix', 'annex', 'tab', 'channel', 'gate', 'room', 'floor', 'ticket', 'case', 'issue',
  'schritt', 'abschnitt', 'kapitel', 'artikel', 'absatz', 'ziffer', 'punkt', 'seite', 'abbildung', 'tabelle', 'stufe', 'typ', 'option', 'phase', 'teil', 'nummer', 'tag', 'woche', 'monat', 'zeile', 'frage', 'regel', 'klausel', 'anhang', 'raum', 'etage', 'fall',
  'étape', 'etape', 'section', 'chapitre', 'article', 'alinéa', 'paragraphe', 'point', 'page', 'figure', 'tableau', 'niveau', 'palier', 'type', 'option', 'phase', 'partie', 'numéro', 'numero', 'jour', 'semaine', 'mois', 'ligne', 'question', 'règle', 'clause', 'annexe', 'salle', 'étage', 'cas',
  'paso', 'sección', 'seccion', 'capítulo', 'capitulo', 'artículo', 'articulo', 'apartado', 'párrafo', 'punto', 'página', 'pagina', 'figura', 'tabla', 'nivel', 'tipo', 'opción', 'fase', 'parte', 'número', 'numero', 'día', 'dia', 'semana', 'mes', 'línea', 'pregunta', 'regla', 'cláusula', 'anexo', 'sala', 'piso', 'caso',
]);

/** The number follows a word that names a place in a document or a series: section 1, Schritt 1, step 1. */
export function afterReferenceWord(text: string, pos: number): boolean {
  if (/(?:#|\bno\.?|\bnr\.?|nº|n°)[ \u00a0]*$/i.test(text.slice(Math.max(0, pos - 6), pos))) return true;
  return REFERENCE_WORDS.has(wordBefore(text, pos));
}
