import { getAppLocale } from '../internal/appLocale';

export interface FormatRecentDateOptions {
  /** BCP 47 locale (`pt-BR`, `pt`). Defaults to the app language (i18n, else merkaly.money), else the runtime one. */
  locale?: string;
  /** Milliseconds under which the date shows as relative text. Defaults to 24 hours. */
  threshold?: number;
}

const DAY = 24 * 60 * 60 * 1000;

const UNITS = [
  [60 * 60 * 1000, 'hour'],
  [60 * 1000, 'minute'],
  [1000, 'second'],
] as const;

const FULL_DATE: Intl.DateTimeFormatOptions = { day: 'numeric', hour: '2-digit', minute: '2-digit', month: 'short', year: 'numeric' };

// "há 3 horas" under the threshold, else "27 de nov. de 2026, 00:33"; future dates in full; undefined without a valid date
export function formatRecentDate(date?: Date | string | number | null, options: FormatRecentDateOptions = {}) {
  if (date === undefined || date === null || date === '') {
    return undefined;
  }

  const value = new Date(date);

  if (Number.isNaN(value.getTime())) {
    return undefined;
  }

  const locale = options.locale || getAppLocale();
  const elapsed = Date.now() - value.getTime();

  if (elapsed < 0 || elapsed >= (options.threshold ?? DAY)) {
    return new Intl.DateTimeFormat(locale, FULL_DATE).format(value);
  }

  const [size, unit] = UNITS.find(([size]) => elapsed >= size) ?? UNITS[UNITS.length - 1]!; // under a second: seconds

  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-Math.floor(elapsed / size), unit);
}
