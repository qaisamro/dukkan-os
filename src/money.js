// Integer minor-unit money. No floats anywhere near amounts:
// ILS/USD use 100 minor units, JOD uses 1000 (fils).

export const CURRENCIES = Object.freeze({
  ILS: Object.freeze({ code: 'ILS', minorPerUnit: 100, decimals: 2, symbol: '₪', nameEn: 'Israeli shekel', nameAr: 'شيكل' }),
  JOD: Object.freeze({ code: 'JOD', minorPerUnit: 1000, decimals: 3, symbol: 'د.أ', nameEn: 'Jordanian dinar', nameAr: 'دينار أردني' }),
  USD: Object.freeze({ code: 'USD', minorPerUnit: 100, decimals: 2, symbol: '$', nameEn: 'US dollar', nameAr: 'دولار' }),
});

export function currencyOf(code) {
  const c = CURRENCIES[code];
  if (!c) throw new RangeError(`Unsupported currency: ${code}. Supported: ${Object.keys(CURRENCIES).join(', ')}`);
  return c;
}

export function assertMinor(value, label = 'amountMinor') {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${label} must be an integer number of minor units, got ${value}`);
  }
  return value;
}

/** Create a frozen money value: { amountMinor, currency }. */
export function money(amountMinor, currency = 'ILS') {
  assertMinor(amountMinor);
  currencyOf(currency);
  return Object.freeze({ amountMinor, currency });
}

function sameCurrency(a, b) {
  if (a.currency !== b.currency) {
    throw new TypeError(`Currency mismatch: ${a.currency} vs ${b.currency}. Convert explicitly with a rate you supply.`);
  }
}

export function addMoney(a, b) {
  sameCurrency(a, b);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractMoney(a, b) {
  sameCurrency(a, b);
  return money(a.amountMinor - b.amountMinor, a.currency);
}

export function multiplyMoney(a, quantity) {
  if (!Number.isSafeInteger(quantity)) throw new TypeError(`quantity must be an integer, got ${quantity}`);
  return money(a.amountMinor * quantity, a.currency);
}

/**
 * Parse a decimal string like "12.50" (ILS) or "1.250" (JOD) into minor
 * units using string arithmetic only — never parseFloat.
 */
export function parseMoney(text, currency = 'ILS') {
  const { decimals } = currencyOf(currency);
  if (typeof text !== 'string') throw new TypeError('parseMoney expects a string');
  const m = text.trim().match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!m) throw new TypeError(`Cannot parse money amount: "${text}"`);
  const [, sign, whole, frac = ''] = m;
  if (frac.length > decimals) {
    throw new RangeError(`"${text}" has more than ${decimals} decimal places for ${currency}`);
  }
  const minor = Number(whole) * 10 ** decimals + Number(frac.padEnd(decimals, '0') || 0);
  return money(sign === '-' ? -minor : minor, currency);
}

/** Format minor units for display, e.g. formatMoney(1250, 'ILS') -> "₪12.50". */
export function formatMoney(amountMinor, currency = 'ILS', lang = 'en') {
  assertMinor(amountMinor);
  const { decimals, symbol, nameAr } = currencyOf(currency);
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / 10 ** decimals);
  const frac = String(abs % 10 ** decimals).padStart(decimals, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const number = `${grouped}.${frac}`;
  if (lang === 'ar') return `${negative ? '-' : ''}${number} ${nameAr}`;
  return `${negative ? '-' : ''}${symbol}${number}`;
}
