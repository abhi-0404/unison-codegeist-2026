import type { Lang } from '../../engine/types';

export const LANGS: readonly Lang[] = ['en', 'de', 'fr', 'es'];

const NAMES: Record<Lang, string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
};

export interface RegionOption {
  code: string;
  label: string;
}

/** Regions that change how numbers and dates are written. Optional on every page. */
export const REGIONS: Record<Lang, readonly RegionOption[]> = {
  en: [
    { code: 'US', label: 'United States' },
    { code: 'GB', label: 'United Kingdom' },
    { code: 'AU', label: 'Australia' },
    { code: 'IN', label: 'India' },
  ],
  de: [
    { code: 'DE', label: 'Germany' },
    { code: 'AT', label: 'Austria' },
    { code: 'CH', label: 'Switzerland' },
  ],
  fr: [
    { code: 'FR', label: 'France' },
    { code: 'CA', label: 'Canada' },
    { code: 'CH', label: 'Switzerland' },
  ],
  es: [
    { code: 'ES', label: 'Spain' },
    { code: 'MX', label: 'Mexico' },
    { code: 'US', label: 'United States' },
  ],
};

export function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

/** Full language name. An unknown code is shown in upper case rather than hidden. */
export function languageName(lang: string): string {
  return isLang(lang) ? NAMES[lang] : lang.toUpperCase();
}

export function regionName(lang: Lang, region: string): string {
  const found = REGIONS[lang].find((r) => r.code === region.toUpperCase());
  return found ? found.label : region.toUpperCase();
}

/** "English" or "English (United States)". */
export function languageLabel(lang: string, region?: string): string {
  if (!region || !isLang(lang)) return languageName(lang);
  return `${languageName(lang)} (${regionName(lang, region)})`;
}
