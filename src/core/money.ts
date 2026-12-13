/** Money is always handled as integer centavos. */

let currencySymbol = '₱';

export function setCurrencySymbol(symbol: string): void {
  currencySymbol = symbol;
}

export function getCurrencySymbol(): string {
  return currencySymbol;
}

/** 123450 -> "₱1,234.50"; 120000 -> "₱1,200" (centavos hidden when zero). */
export function formatMoney(cents: number, opts: { sign?: boolean } = {}): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = frac === 0 ? wholeStr : `${wholeStr}.${String(frac).padStart(2, '0')}`;
  const prefix = neg ? '−' : opts.sign && cents > 0 ? '+' : '';
  return `${prefix}${currencySymbol}${body}`;
}

/** Compact form for tiles: ₱61.2k, ₱1.3M. */
export function formatMoneyShort(cents: number): string {
  const v = cents / 100;
  const abs = Math.abs(v);
  const neg = v < 0 ? '−' : '';
  if (abs >= 1_000_000) return `${neg}${currencySymbol}${trim(abs / 1_000_000)}M`;
  if (abs >= 10_000) return `${neg}${currencySymbol}${trim(abs / 1000)}k`;
  return formatMoney(cents);
}

function trim(n: number): string {
  return n.toFixed(1).replace(/\.0$/, '');
}

/** Parses "1,234.5" -> 123450. Returns null for invalid input. */
export function parseMoney(input: string): number | null {
  const s = input.replace(/[,\s]/g, '').replace(currencySymbol, '');
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  return parseInt(w, 10) * 100 + parseInt((f + '00').slice(0, 2), 10);
}

/** For pre-filling inputs: 120000 -> "1200", 123450 -> "1234.50". */
export function centsToInput(cents: number): string {
  if (cents % 100 === 0) return String(cents / 100);
  return (cents / 100).toFixed(2);
}
