import { SUPPORTED_CURRENCIES } from './constants';

export function getCurrencyConfig(currencyCode: string = 'INR') {
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode.toUpperCase()) ?? {
      code: currencyCode.toUpperCase(),
      symbol: currencyCode.toUpperCase() + ' ',
      name: currencyCode.toUpperCase(),
      locale: 'en-IN',
      decimals: 2,
    }
  );
}

/**
 * Converts a user-entered major unit number (e.g. 2500.50) to integer minor units (e.g. 250050 paise).
 */
export function toMinorUnits(majorAmount: number | string, decimals = 2): number {
  const num = typeof majorAmount === 'string' ? parseFloat(majorAmount) : majorAmount;
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor);
}

/**
 * Converts integer minor units (e.g. 250050) back to major unit number (2500.5).
 */
export function toMajorUnits(minorAmount: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return minorAmount / factor;
}

/**
 * Formats integer minor units with exact currency formatting.
 * By default hides trailing .00 for clean mobile UI unless showDecimals is true or there are non-zero minor units.
 */
export function formatCurrency(
  minorAmount: number,
  currencyCode: string = 'INR',
  options?: { showDecimals?: boolean; pdfSafe?: boolean }
): string {
  const cfg = getCurrencyConfig(currencyCode);
  const factor = Math.pow(10, cfg.decimals);
  const isNegative = minorAmount < 0;
  const absMinor = Math.abs(Math.round(minorAmount));
  const major = absMinor / factor;
  const hasFraction = absMinor % factor !== 0;

  const formattedNumber = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: options?.showDecimals || hasFraction ? cfg.decimals : 0,
    maximumFractionDigits: cfg.decimals,
  }).format(major);

  // jsPDF built-in Helvetica font doesn't include the ₹ glyph; allow 'Rs. ' fallback in PDFs when needed
  const symbol = options?.pdfSafe && cfg.code === 'INR' ? 'Rs. ' : cfg.symbol;
  return `${isNegative ? '-' : ''}${symbol}${formattedNumber}`;
}

export function formatMajorInput(minorAmount: number, decimals = 2): string {
  if (!minorAmount) return '';
  const major = toMajorUnits(minorAmount, decimals);
  return Number.isInteger(major) ? String(major) : major.toFixed(decimals);
}
