import type { Lang } from '../types';

/**
 * Word lists of the four languages: months, time units, currencies, multipliers.
 * All keys are lower case. Multi-word forms are joined by one space.
 */

// ---------- Months ----------

export interface MonthForm {
  month: number;
  abbr: boolean;
}

const MONTH_FULL: Record<Lang, string[][]> = {
  en: [['january'], ['february'], ['march'], ['april'], ['may'], ['june'], ['july'], ['august'], ['september'], ['october'], ['november'], ['december']],
  de: [['januar', 'jänner', 'jaenner'], ['februar'], ['märz', 'maerz'], ['april'], ['mai'], ['juni'], ['juli'], ['august'], ['september'], ['oktober'], ['november'], ['dezember']],
  fr: [['janvier'], ['février', 'fevrier'], ['mars'], ['avril'], ['mai'], ['juin'], ['juillet'], ['août', 'aout'], ['septembre'], ['octobre'], ['novembre'], ['décembre', 'decembre']],
  es: [['enero'], ['febrero'], ['marzo'], ['abril'], ['mayo'], ['junio'], ['julio'], ['agosto'], ['septiembre', 'setiembre'], ['octubre'], ['noviembre'], ['diciembre']],
};

const MONTH_ABBR: Record<Lang, (string[] | undefined)[]> = {
  en: [['jan'], ['feb'], ['mar'], ['apr'], undefined, ['jun'], ['jul'], ['aug'], ['sep', 'sept'], ['oct'], ['nov'], ['dec']],
  de: [['jan'], ['feb'], ['mär', 'mrz', 'mar'], ['apr'], undefined, ['jun'], ['jul'], ['aug'], ['sep', 'sept'], ['okt'], ['nov'], ['dez']],
  fr: [['janv', 'jan'], ['févr', 'fevr', 'fév', 'fev'], undefined, ['avr'], undefined, undefined, ['juil'], undefined, ['sept', 'sep'], ['oct'], ['nov'], ['déc', 'dec']],
  es: [['ene'], ['feb'], ['mar'], ['abr'], ['may'], ['jun'], ['jul'], ['ago'], ['sep', 'sept', 'set'], ['oct'], ['nov'], ['dic']],
};

/** Canonical output spelling: full name and abbreviation stem (without a dot). */
export const MONTH_OUT: Record<Lang, { full: string[]; abbr: string[] }> = {
  en: {
    full: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    abbr: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  },
  de: {
    full: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
    abbr: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Juni', 'Juli', 'Aug', 'Sept', 'Okt', 'Nov', 'Dez'],
  },
  fr: {
    full: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
    abbr: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'],
  },
  es: {
    full: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    abbr: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
  },
};

const monthCache: Partial<Record<Lang, Map<string, MonthForm>>> = {};

export function monthTable(lang: Lang): Map<string, MonthForm> {
  let m = monthCache[lang];
  if (m) return m;
  m = new Map<string, MonthForm>();
  MONTH_FULL[lang].forEach((names, i) => names.forEach((n) => m?.set(n, { month: i + 1, abbr: false })));
  MONTH_ABBR[lang].forEach((names, i) => names?.forEach((n) => m?.set(n, { month: i + 1, abbr: true })));
  monthCache[lang] = m;
  return m;
}

/** Words that are also ordinary words: a month needs a capital letter (English may, march, mar). */
export function monthNeedsCapital(lang: Lang, key: string): boolean {
  return lang === 'en' && (key === 'may' || key === 'march' || key === 'mar');
}

// ---------- Time units ----------

/**
 * Number words that mean a calendar week or two weeks when followed by days:
 * acht Tage, huit jours, ocho días (a week), quinze jours, quince días (two weeks).
 * Keys are folded (no accents). Digits such as '8 jours' keep their literal value.
 */
export const IDIOM_DAYS: Record<Lang, Record<string, number>> = {
  en: {},
  de: { acht: 7 },
  fr: { huit: 7, quinze: 14 },
  es: { ocho: 7, quince: 14 },
};

export type UnitKey =
  | 'second'
  | 'minute'
  | 'hour'
  | 'day'
  | 'week'
  | 'month'
  | 'quarter'
  | 'semester'
  | 'year'
  | 'business-day'
  | 'clear-day';

export interface UnitForm {
  key: UnitKey;
  /** Abbreviation such as min, h, Std. */
  abbr?: boolean;
  /** Adjective ending such as tägig (14-tägig). */
  adj?: boolean;
  /** Can be a time of day or a length of time depending on the words before it (fr h, heures). */
  timeAmb?: boolean;
  /** Spelling variant, used to keep the wording when a unit is written again. */
  variant?: string;
  /** Not used with 'a' or a word for ONE: 'a quarter' is a fraction. */
  noArticle?: boolean;
  /** A compound noun that ends in the unit (Urlaubstage, vacation days): read, but never rewritten by a fix. */
  fixed?: boolean;
}

/** Contract unit of a unit key, and the factor as num/den into that unit. */
export const UNIT_BASE: Record<UnitKey, { unit: string; num: bigint; den: bigint }> = {
  second: { unit: 'minute', num: 1n, den: 60n },
  minute: { unit: 'minute', num: 1n, den: 1n },
  hour: { unit: 'minute', num: 60n, den: 1n },
  day: { unit: 'day', num: 1n, den: 1n },
  week: { unit: 'day', num: 7n, den: 1n },
  month: { unit: 'month', num: 1n, den: 1n },
  quarter: { unit: 'month', num: 3n, den: 1n },
  semester: { unit: 'month', num: 6n, den: 1n },
  year: { unit: 'month', num: 12n, den: 1n },
  'business-day': { unit: 'business-day', num: 1n, den: 1n },
  'clear-day': { unit: 'clear-day', num: 1n, den: 1n },
};

type UnitTable = Map<string, UnitForm>;

/** German compounds that start with a number word and a unit stem: Zweijahresvertrag, Dreimonatsfrist. */
export const DE_COMPOUND_STEMS: [string, UnitKey][] = [
  ['jahres', 'year'],
  ['monats', 'month'],
  ['wochen', 'week'],
  ['tages', 'day'],
  ['stunden', 'hour'],
  ['minuten', 'minute'],
];

/** Endings of German compounds that name a length of time, longest and most specific first. */
const DE_COMPOUND_ENDINGS: [string, UnitForm][] = [
  ['geschäftstagen', { key: 'business-day', variant: 'geschaefts' }],
  ['geschäftstage', { key: 'business-day', variant: 'geschaefts' }],
  ['arbeitstagen', { key: 'business-day', variant: 'arbeits' }],
  ['arbeitstage', { key: 'business-day', variant: 'arbeits' }],
  ['werktagen', { key: 'business-day', variant: 'werk' }],
  ['werktage', { key: 'business-day', variant: 'werk' }],
  ['kalendertagen', { key: 'day', variant: 'calendar' }],
  ['kalendertage', { key: 'day', variant: 'calendar' }],
  ['tagen', { key: 'day' }],
  ['tage', { key: 'day' }],
  ['wochen', { key: 'week' }],
  ['monaten', { key: 'month' }],
  ['monate', { key: 'month' }],
  ['stunden', { key: 'hour' }],
  ['minuten', { key: 'minute' }],
];

/**
 * Stems that make a plain calendar length when put in front of Tage, Wochen, Monate, Stunden or Minuten:
 * Urlaubstage, Feiertage, Krankheitstage, Betriebsstunden. Only these are read. Stems that change the size of the
 * unit (Viertelstunden, Halbtage, Doppelstunden, Dreiviertelstunden) or name another measure (Kilowattstunden,
 * Amperestunden) are not in the list, so such words stay unread and their number stays a plain number.
 */
const DE_UNIT_STEMS = [
  'urlaubs', 'urlaub', 'feier', 'krankheits', 'kranken', 'krank', 'betriebs', 'betrieb', 'ruhe', 'frei', 'sonder', 'ferien',
  'schulungs', 'schul', 'bereitschafts', 'abwesenheits', 'probe', 'liefer', 'bearbeitungs', 'kündigungs', 'warte',
  'gültigkeits', 'zahlungs', 'ersatz', 'zusatz', 'resturlaubs', 'sonderurlaubs', 'schicht', 'einarbeitungs', 'fehl',
  'arbeits', 'werk', 'geschäfts', 'geschaefts', 'kalender', 'öffnungs', 'oeffnungs', 'service', 'support', 'projekt', 'seminar', 'trainings', 'wartungs',
].sort((a, b) => b.length - a.length);

/**
 * A German compound noun that ends in a unit: Urlaubstage (days), Feiertage, Krankheitstage, Betriebsstunden.
 * What stands in front of the ending must be one or two stems of DE_UNIT_STEMS. Compounds of Arbeitstage and
 * Werktage are business days, which stay apart from calendar days.
 */
export function deCompoundUnit(word: string): UnitForm | undefined {
  const w = word.toLowerCase();
  // Freitage are Fridays, Montage are Mondays (or an assembly), not lengths of time.
  if (/^(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)(?:e|en)$/.test(w)) return undefined;
  for (const [ending, form] of DE_COMPOUND_ENDINGS) {
    if (!w.endsWith(ending)) continue;
    let rest = w.slice(0, w.length - ending.length);
    if (rest === '') return undefined;
    let parts = 0;
    while (rest !== '' && parts < 3) {
      const stem = DE_UNIT_STEMS.find((x) => rest.startsWith(x));
      if (stem === undefined) return undefined;
      rest = rest.slice(stem.length);
      parts++;
    }
    if (rest !== '') return undefined;
    return { ...form, fixed: true };
  }
  return undefined;
}

function addForms(t: UnitTable, key: UnitKey, forms: string[], extra: Omit<UnitForm, 'key'> = {}): void {
  for (const f of forms) t.set(f, { key, ...extra });
}

const EN_DAY_NOUNS = ['vacation', 'holiday', 'sick', 'leave', 'personal', 'paid', 'unpaid', 'annual', 'training', 'bank', 'public holiday', 'rest', 'study', 'floating'];

function buildEn(): UnitTable {
  const t: UnitTable = new Map();
  addForms(t, 'second', ['second', 'seconds']);
  addForms(t, 'second', ['sec', 'secs'], { abbr: true });
  addForms(t, 'minute', ['minute', 'minutes']);
  addForms(t, 'minute', ['min', 'mins', 'mn'], { abbr: true });
  addForms(t, 'hour', ['hour', 'hours']);
  addForms(t, 'hour', ['h', 'hr', 'hrs'], { abbr: true });
  addForms(t, 'day', ['day', 'days']);
  addForms(t, 'week', ['week', 'weeks']);
  addForms(t, 'week', ['wk', 'wks'], { abbr: true });
  addForms(t, 'month', ['month', 'months']);
  addForms(t, 'quarter', ['quarter', 'quarters'], { noArticle: true });
  addForms(t, 'year', ['year', 'years']);
  addForms(t, 'year', ['yr', 'yrs'], { abbr: true });
  addForms(t, 'business-day', ['business day', 'business days', 'business-day', 'business-days'], { variant: 'business' });
  addForms(t, 'business-day', ['working day', 'working days', 'working-day', 'working-days'], { variant: 'working' });
  addForms(t, 'business-day', ['workday', 'workdays', 'work day', 'work days'], { variant: 'workday' });
  addForms(t, 'day', ['calendar day', 'calendar days', 'calendar-day', 'calendar-days'], { variant: 'calendar' });
  // 'vacation days', 'sick days': one noun in front of days is still a count of days.
  for (const w of EN_DAY_NOUNS) addForms(t, 'day', [`${w} day`, `${w} days`], { fixed: true });
  return t;
}

function buildDe(): UnitTable {
  const t: UnitTable = new Map();
  addForms(t, 'second', ['sekunde', 'sekunden']);
  addForms(t, 'second', ['sek', 'sek.'], { abbr: true });
  addForms(t, 'minute', ['minute', 'minuten']);
  addForms(t, 'minute', ['min', 'min.'], { abbr: true });
  addForms(t, 'hour', ['stunde', 'stunden']);
  addForms(t, 'hour', ['std', 'std.', 'h'], { abbr: true });
  addForms(t, 'hour', ['stündig', 'stündige', 'stündigen', 'stündiger', 'stündiges', 'stündigem', 'stuendig', 'stuendige'], { adj: true });
  addForms(t, 'minute', ['minütig', 'minütige', 'minütigen', 'minütiger', 'minütiges', 'minütigem', 'minuetig', 'minuetige'], { adj: true });
  addForms(t, 'day', ['tag', 'tage', 'tagen', 'tages']);
  addForms(t, 'day', ['tägig', 'tägige', 'tägigen', 'tägiger', 'tägiges', 'tägigem', 'taegig', 'taegige'], { adj: true });
  addForms(t, 'day', ['kalendertag', 'kalendertage', 'kalendertagen', 'kalendertages'], { variant: 'calendar' });
  addForms(t, 'week', ['woche', 'wochen']);
  addForms(t, 'week', ['wöchig', 'wöchige', 'wöchigen', 'wöchiger', 'wöchiges', 'wöchigem', 'woechig', 'woechige'], { adj: true });
  addForms(t, 'month', ['monat', 'monate', 'monaten', 'monats']);
  addForms(t, 'month', ['monatig', 'monatige', 'monatigen', 'monatiger', 'monatiges', 'monatigem'], { adj: true });
  addForms(t, 'quarter', ['quartal', 'quartale', 'quartalen', 'quartals'], { noArticle: true });
  addForms(t, 'year', ['jahr', 'jahre', 'jahren', 'jahres']);
  addForms(t, 'year', ['jährig', 'jährige', 'jährigen', 'jähriger', 'jähriges', 'jährigem', 'jaehrig', 'jaehrige'], { adj: true });
  addForms(t, 'business-day', ['werktag', 'werktage', 'werktagen', 'werktags'], { variant: 'werk' });
  addForms(t, 'business-day', ['arbeitstag', 'arbeitstage', 'arbeitstagen', 'arbeitstags'], { variant: 'arbeits' });
  addForms(t, 'business-day', ['geschäftstag', 'geschäftstage', 'geschäftstagen', 'geschaeftstag', 'geschaeftstage'], { variant: 'geschaefts' });
  return t;
}

function buildFr(): UnitTable {
  const t: UnitTable = new Map();
  addForms(t, 'second', ['seconde', 'secondes']);
  addForms(t, 'second', ['sec'], { abbr: true });
  addForms(t, 'minute', ['minute', 'minutes']);
  addForms(t, 'minute', ['min', 'mn'], { abbr: true });
  addForms(t, 'hour', ['heure', 'heures'], { timeAmb: true });
  addForms(t, 'hour', ['h'], { abbr: true, timeAmb: true });
  addForms(t, 'day', ['jour', 'jours']);
  addForms(t, 'week', ['semaine', 'semaines']);
  addForms(t, 'week', ['sem'], { abbr: true });
  addForms(t, 'month', ['mois']);
  addForms(t, 'quarter', ['trimestre', 'trimestres'], { noArticle: true });
  addForms(t, 'semester', ['semestre', 'semestres']);
  addForms(t, 'year', ['an', 'ans']);
  addForms(t, 'year', ['année', 'années', 'annee', 'annees'], { variant: 'annee' });
  addForms(t, 'business-day', ['jour ouvré', 'jours ouvrés', 'jour ouvre', 'jours ouvres'], { variant: 'ouvre' });
  addForms(t, 'business-day', ['jour ouvrable', 'jours ouvrables'], { variant: 'ouvrable' });
  addForms(t, 'day', ['jour calendaire', 'jours calendaires'], { variant: 'calendar' });
  addForms(t, 'clear-day', ['jour franc', 'jours francs']);
  return t;
}

function buildEs(): UnitTable {
  const t: UnitTable = new Map();
  addForms(t, 'second', ['segundo', 'segundos']);
  addForms(t, 'second', ['seg'], { abbr: true });
  addForms(t, 'minute', ['minuto', 'minutos']);
  addForms(t, 'minute', ['min'], { abbr: true });
  addForms(t, 'hour', ['hora', 'horas'], { timeAmb: true });
  addForms(t, 'hour', ['h', 'hs'], { abbr: true, timeAmb: true });
  addForms(t, 'day', ['día', 'días', 'dia', 'dias']);
  addForms(t, 'week', ['semana', 'semanas']);
  addForms(t, 'week', ['sem'], { abbr: true });
  addForms(t, 'month', ['mes', 'meses']);
  addForms(t, 'quarter', ['trimestre', 'trimestres'], { noArticle: true });
  addForms(t, 'semester', ['semestre', 'semestres']);
  addForms(t, 'year', ['año', 'años']);
  addForms(t, 'business-day', ['día hábil', 'días hábiles', 'dia habil', 'dias habiles'], { variant: 'habil' });
  addForms(t, 'business-day', ['día laborable', 'días laborables', 'dia laborable', 'dias laborables'], { variant: 'laborable' });
  addForms(t, 'business-day', ['día laboral', 'días laborales', 'dia laboral', 'dias laborales'], { variant: 'laboral' });
  addForms(t, 'day', ['día natural', 'días naturales', 'dia natural', 'dias naturales'], { variant: 'calendar' });
  addForms(t, 'day', ['día corrido', 'días corridos', 'día calendario', 'días calendario'], { variant: 'corrido' });
  return t;
}

const unitCache: Partial<Record<Lang, UnitTable>> = {};

export function unitTable(lang: Lang): UnitTable {
  const hit = unitCache[lang];
  if (hit) return hit;
  const t = { en: buildEn, de: buildDe, fr: buildFr, es: buildEs }[lang]();
  unitCache[lang] = t;
  return t;
}

/** Singular and plural written out, with the grammatical gender (for 'un' and 'une'). */
export interface UnitWords {
  one: string;
  many: string;
  g: 'm' | 'f' | 'n';
}

function w(one: string, many: string, g: 'm' | 'f' | 'n' = 'm'): UnitWords {
  return { one, many, g };
}

/** Keys are `key` or `key:variant`. */
export const UNIT_WORDS: Record<Lang, Record<string, UnitWords>> = {
  en: {
    second: w('second', 'seconds'),
    minute: w('minute', 'minutes'),
    hour: w('hour', 'hours'),
    day: w('day', 'days'),
    week: w('week', 'weeks'),
    month: w('month', 'months'),
    quarter: w('quarter', 'quarters'),
    year: w('year', 'years'),
    'business-day': w('business day', 'business days'),
    'business-day:business': w('business day', 'business days'),
    'business-day:working': w('working day', 'working days'),
    'business-day:workday': w('workday', 'workdays'),
    'day:calendar': w('calendar day', 'calendar days'),
  },
  de: {
    second: w('Sekunde', 'Sekunden', 'f'),
    minute: w('Minute', 'Minuten', 'f'),
    hour: w('Stunde', 'Stunden', 'f'),
    day: w('Tag', 'Tage', 'm'),
    week: w('Woche', 'Wochen', 'f'),
    month: w('Monat', 'Monate', 'm'),
    quarter: w('Quartal', 'Quartale', 'n'),
    year: w('Jahr', 'Jahre', 'n'),
    'business-day': w('Werktag', 'Werktage'),
    'business-day:werk': w('Werktag', 'Werktage'),
    'business-day:arbeits': w('Arbeitstag', 'Arbeitstage'),
    'business-day:geschaefts': w('Geschäftstag', 'Geschäftstage'),
    'day:calendar': w('Kalendertag', 'Kalendertage'),
  },
  fr: {
    second: w('seconde', 'secondes', 'f'),
    minute: w('minute', 'minutes', 'f'),
    hour: w('heure', 'heures', 'f'),
    day: w('jour', 'jours'),
    week: w('semaine', 'semaines', 'f'),
    month: w('mois', 'mois'),
    quarter: w('trimestre', 'trimestres'),
    semester: w('semestre', 'semestres'),
    year: w('an', 'ans'),
    'year:annee': w('année', 'années', 'f'),
    'business-day': w('jour ouvré', 'jours ouvrés'),
    'business-day:ouvre': w('jour ouvré', 'jours ouvrés'),
    'business-day:ouvrable': w('jour ouvrable', 'jours ouvrables'),
    'day:calendar': w('jour calendaire', 'jours calendaires'),
    'clear-day': w('jour franc', 'jours francs'),
  },
  es: {
    second: w('segundo', 'segundos'),
    minute: w('minuto', 'minutos'),
    hour: w('hora', 'horas', 'f'),
    day: w('día', 'días'),
    week: w('semana', 'semanas', 'f'),
    month: w('mes', 'meses'),
    quarter: w('trimestre', 'trimestres'),
    semester: w('semestre', 'semestres'),
    year: w('año', 'años'),
    'business-day': w('día hábil', 'días hábiles'),
    'business-day:habil': w('día hábil', 'días hábiles'),
    'business-day:laborable': w('día laborable', 'días laborables'),
    'business-day:laboral': w('día laboral', 'días laborales'),
    'day:calendar': w('día natural', 'días naturales'),
    'day:corrido': w('día corrido', 'días corridos'),
  },
};

// ---------- Percent ----------

export const PERCENT_WORDS: Record<Lang, string[]> = {
  en: ['percent', 'per cent'],
  de: ['prozent'],
  fr: ['pour cent', 'pourcent'],
  es: ['por ciento', 'porciento'],
};

// ---------- Money ----------

/** Currency signs, longest first. `word` signs need a letter boundary. */
export const CURRENCY_SYMBOLS: { text: string; unit: string; word?: boolean }[] = [
  { text: 'SFr.', unit: 'CHF', word: true },
  { text: 'US$', unit: 'USD' },
  { text: 'CA$', unit: 'CAD' },
  { text: 'AU$', unit: 'AUD' },
  { text: 'NZ$', unit: 'NZD' },
  { text: 'HK$', unit: 'HKD' },
  { text: 'MX$', unit: 'MXN' },
  { text: 'R$', unit: 'BRL' },
  { text: 'A$', unit: 'AUD' },
  { text: 'C$', unit: 'CAD' },
  { text: 'S$', unit: 'SGD' },
  { text: 'Fr.', unit: 'CHF', word: true },
  { text: 'zł', unit: 'PLN', word: true },
  { text: 'Kč', unit: 'CZK', word: true },
  { text: 'kr', unit: 'kr', word: true },
  { text: '$', unit: '$' },
  { text: '\u20ac', unit: 'EUR' },
  { text: '\u00a3', unit: 'GBP' },
  { text: '\u00a5', unit: '\u00a5' },
  { text: '\u20b9', unit: 'INR' },
  { text: '\u20a9', unit: 'KRW' },
  { text: '\u20bd', unit: 'RUB' },
  { text: '\u20ba', unit: 'TRY' },
  { text: '\u20aa', unit: 'ILS' },
  { text: '\u20ab', unit: 'VND' },
  { text: '\u0e3f', unit: 'THB' },
];

export const CURRENCY_CODES = new Set([
  'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CNY', 'CAD', 'AUD', 'NZD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF',
  'INR', 'BRL', 'MXN', 'ZAR', 'KRW', 'RUB', 'TRY', 'SGD', 'HKD', 'ILS', 'AED', 'SAR', 'THB', 'IDR', 'MYR',
  'PHP', 'CLP', 'COP', 'ARS', 'PEN', 'RON', 'BGN', 'ISK', 'UAH', 'EGP', 'NGN', 'KES', 'VND', 'TWD',
]);

export interface CurrencyWord {
  /** Id used to write the word again. */
  id: string;
  unit: string;
  one: string;
  many: string;
  forms: string[];
}

export const CURRENCY_WORDS: Record<Lang, CurrencyWord[]> = {
  en: [
    { id: 'euro', unit: 'EUR', one: 'euro', many: 'euros', forms: ['euro', 'euros'] },
    { id: 'usd', unit: 'USD', one: 'US dollar', many: 'US dollars', forms: ['us dollar', 'us dollars', 'us-dollar', 'us-dollars'] },
    { id: 'dollar', unit: '$', one: 'dollar', many: 'dollars', forms: ['dollar', 'dollars'] },
    { id: 'yen', unit: 'JPY', one: 'yen', many: 'yen', forms: ['yen'] },
    { id: 'gbp', unit: 'GBP', one: 'pound sterling', many: 'pounds sterling', forms: ['pound sterling', 'pounds sterling'] },
    { id: 'chf', unit: 'CHF', one: 'Swiss franc', many: 'Swiss francs', forms: ['swiss franc', 'swiss francs'] },
  ],
  de: [
    { id: 'euro', unit: 'EUR', one: 'Euro', many: 'Euro', forms: ['euro', 'euros'] },
    { id: 'usd', unit: 'USD', one: 'US-Dollar', many: 'US-Dollar', forms: ['us-dollar', 'us-dollars', 'us dollar'] },
    { id: 'dollar', unit: '$', one: 'Dollar', many: 'Dollar', forms: ['dollar', 'dollars'] },
    { id: 'yen', unit: 'JPY', one: 'Yen', many: 'Yen', forms: ['yen'] },
    { id: 'gbp', unit: 'GBP', one: 'Pfund Sterling', many: 'Pfund Sterling', forms: ['pfund sterling'] },
    { id: 'chf', unit: 'CHF', one: 'Franken', many: 'Franken', forms: ['franken', 'schweizer franken'] },
  ],
  fr: [
    { id: 'euro', unit: 'EUR', one: 'euro', many: 'euros', forms: ['euro', 'euros'] },
    { id: 'usd', unit: 'USD', one: 'dollar américain', many: 'dollars américains', forms: ['dollar américain', 'dollars américains', 'dollar americain', 'dollars americains', 'dollar us', 'dollars us'] },
    { id: 'dollar', unit: '$', one: 'dollar', many: 'dollars', forms: ['dollar', 'dollars'] },
    { id: 'yen', unit: 'JPY', one: 'yen', many: 'yens', forms: ['yen', 'yens'] },
    { id: 'gbp', unit: 'GBP', one: 'livre sterling', many: 'livres sterling', forms: ['livre sterling', 'livres sterling'] },
    { id: 'chf', unit: 'CHF', one: 'franc suisse', many: 'francs suisses', forms: ['franc suisse', 'francs suisses'] },
  ],
  es: [
    { id: 'euro', unit: 'EUR', one: 'euro', many: 'euros', forms: ['euro', 'euros'] },
    { id: 'usd', unit: 'USD', one: 'dólar estadounidense', many: 'dólares estadounidenses', forms: ['dólar estadounidense', 'dólares estadounidenses', 'dolar estadounidense', 'dolares estadounidenses'] },
    { id: 'dollar', unit: '$', one: 'dólar', many: 'dólares', forms: ['dólar', 'dólares', 'dolar', 'dolares'] },
    { id: 'yen', unit: 'JPY', one: 'yen', many: 'yenes', forms: ['yen', 'yenes'] },
    { id: 'gbp', unit: 'GBP', one: 'libra esterlina', many: 'libras esterlinas', forms: ['libra esterlina', 'libras esterlinas'] },
    { id: 'chf', unit: 'CHF', one: 'franco suizo', many: 'francos suizos', forms: ['franco suizo', 'francos suizos'] },
  ],
};

// ---------- Multipliers ----------

export interface MultiplierWord {
  id: string;
  /** Power of ten. */
  exp: number;
  one: string;
  many: string;
  forms: string[];
}

export const MULTIPLIER_WORDS: Record<Lang, MultiplierWord[]> = {
  en: [
    { id: 'thousand', exp: 3, one: 'thousand', many: 'thousand', forms: ['thousand'] },
    { id: 'million', exp: 6, one: 'million', many: 'million', forms: ['million', 'millions'] },
    { id: 'billion', exp: 9, one: 'billion', many: 'billion', forms: ['billion', 'billions'] },
    { id: 'trillion', exp: 12, one: 'trillion', many: 'trillion', forms: ['trillion', 'trillions'] },
  ],
  de: [
    { id: 'tausend', exp: 3, one: 'Tausend', many: 'Tausend', forms: ['tausend'] },
    { id: 'tsd', exp: 3, one: 'Tsd.', many: 'Tsd.', forms: ['tsd.', 'tsd'] },
    { id: 'million', exp: 6, one: 'Million', many: 'Millionen', forms: ['million', 'millionen'] },
    { id: 'mio', exp: 6, one: 'Mio.', many: 'Mio.', forms: ['mio.', 'mio'] },
    { id: 'milliarde', exp: 9, one: 'Milliarde', many: 'Milliarden', forms: ['milliarde', 'milliarden'] },
    { id: 'mrd', exp: 9, one: 'Mrd.', many: 'Mrd.', forms: ['mrd.', 'mrd'] },
    { id: 'billion', exp: 12, one: 'Billion', many: 'Billionen', forms: ['billion', 'billionen'] },
  ],
  fr: [
    { id: 'mille', exp: 3, one: 'mille', many: 'mille', forms: ['mille'] },
    { id: 'million', exp: 6, one: 'million', many: 'millions', forms: ['million', 'millions'] },
    { id: 'milliard', exp: 9, one: 'milliard', many: 'milliards', forms: ['milliard', 'milliards'] },
    { id: 'billion', exp: 12, one: 'billion', many: 'billions', forms: ['billion', 'billions'] },
  ],
  es: [
    { id: 'mil', exp: 3, one: 'mil', many: 'mil', forms: ['mil'] },
    { id: 'millon', exp: 6, one: 'millón', many: 'millones', forms: ['millón', 'millones', 'millon'] },
    { id: 'milmillones', exp: 9, one: 'mil millones', many: 'mil millones', forms: ['mil millones', 'mil millón'] },
    { id: 'billon', exp: 12, one: 'billón', many: 'billones', forms: ['billón', 'billones', 'billon'] },
  ],
};

/** Attached abbreviations of money: $5k, EUR 2M. Case sensitive, only next to a currency. */
/** Abbreviations written after a space, accepted only right before a currency symbol: 10 k\u20ac, 5 M\u20ac, 2 Md\u20ac, 10 T\u20ac. */
export const GAPPED_MULTIPLIER_ABBR: { text: string; exp: number }[] = [
  { text: 'Md', exp: 9 },
  { text: 'k', exp: 3 },
  { text: 'K', exp: 3 },
  { text: 'T', exp: 3 },
  { text: 'M', exp: 6 },
  { text: 'mn', exp: 6 },
  { text: 'bn', exp: 9 },
];

/** Extra abbreviations that count only right after a currency symbol or code: $2m, \u20ac2 m, $2T. */
export const PREFIX_MULTIPLIER_ABBR: { text: string; exp: number }[] = [
  { text: 'm', exp: 6 },
  { text: 'T', exp: 12 },
];

export const MULTIPLIER_ABBR: { text: string; exp: number }[] = [
  { text: 'bn', exp: 9 },
  { text: 'mn', exp: 6 },
  { text: 'k', exp: 3 },
  { text: 'K', exp: 3 },
  { text: 'M', exp: 6 },
  { text: 'B', exp: 9 },
];

// ---------- Ordinals ----------

export const ORDINAL_SUFFIX: Record<Lang, string[]> = {
  en: ['st', 'nd', 'rd', 'th'],
  de: [],
  fr: ['er', 're', 'ère', 'ere', 'e', 'ème', 'eme'],
  es: ['.º', '.ª', 'º', 'ª'],
};

/** Letters allowed right after digits without being a unit: 5kg, 10GB. Not facts of their own. */
export const SAFE_SUFFIX = new Set([
  'kg', 'g', 'mg', 't', 'km', 'm', 'cm', 'mm', 'l', 'ml', 'cl', 'dl', 'mb', 'gb', 'tb', 'kb', 'pb', 'kib', 'mib', 'gib',
  'ghz', 'mhz', 'khz', 'hz', 'kw', 'w', 'kwh', 'mw', 'v', 'mah', 'ms', 'ns', 'px', 'pt', 'dpi', 'fps', 'kbps',
  'mbps', 'gbps', 'x', 'mbit', 'gbit',
]);

// ---------- Times of day ----------

/** Words that follow an hour and make it a time of day. */
export const CLOCK_WORDS: Record<Lang, string[]> = {
  en: [],
  de: ['uhr'],
  fr: [],
  es: [],
};

/** Words before an hour that make 'h' or 'heures' a time of day instead of a length of time. */
export const TIME_PREPOSITIONS: Record<Lang, string[]> = {
  en: [],
  de: [],
  fr: ['à', 'a', 'de', 'dès', 'des', 'vers', 'avant', 'après', 'apres', 'entre', 'et', 'jusqu', 'jusque'],
  es: ['a', 'las', 'la', 'desde', 'hasta', 'sobre', 'entre', 'de', 'y'],
};

export const NOON_WORDS: Record<Lang, { word: string; value: string; lowerOnly?: boolean }[]> = {
  en: [{ word: 'noon', value: '12:00' }, { word: 'midnight', value: '00:00' }],
  de: [{ word: 'mitternacht', value: '00:00' }, { word: 'mittags', value: '12:00', lowerOnly: true }],
  fr: [{ word: 'minuit', value: '00:00' }, { word: 'midi', value: '12:00', lowerOnly: true }],
  es: [{ word: 'mediodía', value: '12:00' }, { word: 'medianoche', value: '00:00' }],
};

/** Words before a number that make 'a' or 'an' mean ONE in English: 'within a week'. */
export const EN_ARTICLE_PREV = new Set([
  'within', 'in', 'for', 'after', 'before', 'over', 'under', 'than', 'of', 'by', 'until', 'about', 'around',
  'approximately', 'least', 'most', 'plus', 'past', 'during', 'beyond',
]);
