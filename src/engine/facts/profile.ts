import type { Lang, PageLocale } from '../types';

/** What a lone ',' or '.' followed by exactly three digits means on a page of this locale. */
export type SepRole = 'group' | 'decimal' | 'ambiguous';

export interface Profile {
  lang: Lang;
  /** Upper case region, '' when the locale has none. */
  region: string;
  /** Decimal separator when this locale writes a number. */
  decimal: ',' | '.';
  /** Group separator used when a number is written out and has none to copy. */
  defaultGroup: string;
  dot: SepRole;
  comma: SepRole;
  /** A plain space can be a group separator. */
  spaceGroup: boolean;
  /** An apostrophe can be a group separator (Swiss). */
  apostropheGroup: boolean;
  /** Groups after the first one of three digits may have two digits (lakh style). */
  indian: boolean;
  dateOrder: 'dmy' | 'mdy' | 'either';
}

const ES_DOT_DECIMAL = new Set(['MX', 'US', 'PR', 'GT', 'HN', 'NI', 'PA', 'SV', 'DO']);
const EN_DMY = new Set(['GB', 'AU', 'NZ', 'IE', 'IN', 'ZA', 'SG', 'HK', 'MT', 'KE', 'NG', 'PK']);

export function regionOf(locale: PageLocale): string {
  const raw = locale.region ?? '';
  const parts = raw.split(/[-_]/);
  return (parts[parts.length - 1] ?? '').toUpperCase();
}

export function profileOf(locale: PageLocale): Profile {
  const region = regionOf(locale);
  const swiss = region === 'CH' || region === 'LI';
  switch (locale.lang) {
    case 'en':
      return {
        lang: 'en',
        region,
        decimal: '.',
        defaultGroup: ',',
        dot: 'ambiguous',
        comma: 'group',
        spaceGroup: false,
        apostropheGroup: swiss,
        indian: region === 'IN',
        dateOrder: region === 'US' ? 'mdy' : EN_DMY.has(region) ? 'dmy' : 'either',
      };
    case 'de':
      return {
        lang: 'de',
        region,
        decimal: swiss ? '.' : ',',
        defaultGroup: swiss ? "'" : '.',
        dot: swiss ? 'decimal' : 'group',
        comma: 'ambiguous',
        spaceGroup: true,
        apostropheGroup: swiss,
        indian: false,
        dateOrder: 'dmy',
      };
    case 'fr':
      return {
        lang: 'fr',
        region,
        decimal: ',',
        defaultGroup: '\u00a0',
        dot: 'ambiguous',
        comma: 'ambiguous',
        spaceGroup: true,
        apostropheGroup: swiss,
        indian: false,
        dateOrder: 'dmy',
      };
    case 'es': {
      const dotDecimal = ES_DOT_DECIMAL.has(region);
      return {
        lang: 'es',
        region,
        decimal: dotDecimal ? '.' : ',',
        defaultGroup: dotDecimal ? ',' : '.',
        dot: dotDecimal ? 'ambiguous' : 'group',
        comma: dotDecimal ? 'group' : 'ambiguous',
        spaceGroup: true,
        apostropheGroup: swiss,
        indian: false,
        dateOrder: region === 'US' ? 'mdy' : 'dmy',
      };
    }
  }
}
