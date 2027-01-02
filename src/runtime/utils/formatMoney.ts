export const DEFAULT_MONEY_CURRENCY = 'USD';
export const DEFAULT_MONEY_LOCALE = 'en-US';

export interface FormatMoneyOptions {
  base?: number;
  /**
   * ISO 4217 code (`BRL`, `USD`, ...). For backward compatibility a plain symbol
   * (`$`, `R$`) is also accepted: the number is formatted with `symbolCurrency`
   * (or USD) and the symbol replaces the currency sign.
   */
  currency?: string;
  locale?: string;
  mode?: Intl.NumberFormatOptionsStyle;
  notation?: Intl.NumberFormatOptions['notation'];
  maximumFractionDigits?: number;
  /** Currency used for the number layout when `currency` is a symbol. */
  symbolCurrency?: string;
}

export interface FormatMoneyParts {
  /** Everything before the integer part (sign, currency symbol, spacing). */
  prefix: string;
  /** Integer part with grouping separators. */
  amount: string;
  /** Decimal separator plus fraction digits (empty when there are none). */
  digits: string;
  /** Everything after the fraction (suffix currency symbols, compact units). */
  suffix: string;
}

const CURRENCY_CODE = /^[A-Z]{3}$/i;

export function isCurrencyCode(value?: string): value is string {
  return Boolean(value && CURRENCY_CODE.test(value));
}

function getCurrency(options: FormatMoneyOptions, symbol?: string) {
  if (!symbol) {
    return options.currency ?? DEFAULT_MONEY_CURRENCY;
  }

  return isCurrencyCode(options.symbolCurrency) ? options.symbolCurrency : DEFAULT_MONEY_CURRENCY;
}

function toFormatter(options: FormatMoneyOptions) {
  const symbol = isCurrencyCode(options.currency) ? undefined : options.currency;

  const formatter = new Intl.NumberFormat(options.locale || DEFAULT_MONEY_LOCALE, {
    currency: getCurrency(options, symbol).toUpperCase(),
    maximumFractionDigits: options.maximumFractionDigits,
    notation: options.notation,
    signDisplay: 'negative', // -0 and amounts that round to zero never get a minus
    style: options.mode ?? 'currency',
  });

  return { formatter, symbol };
}

export function formatMoneyParts(value: number, options: FormatMoneyOptions = {}): FormatMoneyParts { // cents into display parts, keeping R$ and the locale separators
  const { formatter, symbol } = toFormatter(options);
  const parts = formatter
    .formatToParts(value / (options.base ?? 100))
    .map(part => (symbol && part.type === 'currency' ? { ...part, value: symbol } : part));

  const result: FormatMoneyParts = { prefix: '', amount: '', digits: '', suffix: '' };
  const firstNumeric = parts.findIndex(part => part.type === 'integer');
  let lastNumeric = -1;

  parts.forEach((part, index) => {
    if (['integer', 'group', 'decimal', 'fraction'].includes(part.type)) {
      lastNumeric = index;
    }
  });

  parts.forEach((part, index) => {
    if (firstNumeric === -1 || index < firstNumeric) {
      result.prefix += part.value;
    } else if (index > lastNumeric) {
      result.suffix += part.value;
    } else if (part.type === 'decimal' || part.type === 'fraction') {
      result.digits += part.value;
    } else {
      result.amount += part.value;
    }
  });

  return result;
}

export function formatMoney(value: number, options: FormatMoneyOptions = {}) { // cents in (100 -> "$1.00"), no app defaults: components use useMoneyFormat().format()
  const parts = formatMoneyParts(value, options);

  return parts.prefix + parts.amount + parts.digits + parts.suffix;
}
