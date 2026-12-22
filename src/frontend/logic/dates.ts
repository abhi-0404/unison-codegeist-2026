/** Date text in the user's own locale and time zone. Never throws on a bad locale or zone. */

function cleanLocale(locale: string | undefined): string | undefined {
  if (!locale) return undefined;
  return locale.replace('_', '-');
}

function formatter(locale: string | undefined, timeZone: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(cleanLocale(locale), { ...options, timeZone });
  } catch {
    try {
      return new Intl.DateTimeFormat(cleanLocale(locale), options);
    } catch {
      return new Intl.DateTimeFormat(undefined, options);
    }
  }
}

export function formatDateTime(iso: string, locale?: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatter(locale, timeZone, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatDate(iso: string, locale?: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatter(locale, timeZone, { dateStyle: 'medium' }).format(date);
}

/** "Checked 5 minutes ago" for the last day, then a date. `now` is passed in so the result is testable. */
export function checkedText(iso: string | undefined, now: Date, locale?: string, timeZone?: string): string {
  if (!iso) return 'Not checked yet';
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return 'Not checked yet';
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (seconds < 60 && seconds > -60) return 'Checked just now';
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(seconds / 3600);
  if (seconds >= 60 && hours < 24) {
    let rtf: Intl.RelativeTimeFormat;
    try {
      rtf = new Intl.RelativeTimeFormat(cleanLocale(locale), { numeric: 'always' });
    } catch {
      rtf = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
    }
    return `Checked ${hours >= 1 ? rtf.format(-hours, 'hour') : rtf.format(-minutes, 'minute')}`;
  }
  return `Checked ${formatDateTime(iso, locale, timeZone)}`;
}
