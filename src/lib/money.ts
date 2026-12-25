/** Largest amount accepted in the UI: ₹1,00,00,000 (one crore). */
export const MAX_PRICE_MINOR = 1_000_000_000;

/** Largest conversion factor: 1 unit = 1000 base units (stored as E6). */
export const MAX_FACTOR_E6 = 1_000_000_000;

/**
 * Parses a rupee string ("96", "96.5", "₹1,250.00") into integer paise.
 * Returns null for anything that is not a non-negative amount with <= 2 decimals.
 */
export function parseRupeesToPaise(input: string | null | undefined): number | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/[₹,\s]/g, "");
  if (!s) return null;
  if (s.startsWith(".")) s = `0${s}`;
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 9650 -> "₹96.50" (Indian digit grouping). */
export function formatPaise(minor: number | null | undefined): string {
  if (minor == null) return "—";
  return inrFormatter.format(minor / 100);
}

/** 9650 -> "96.50", 9600 -> "96" — for prefilling form inputs. */
export function paiseToInput(minor: number | null | undefined): string {
  if (minor == null) return "";
  const s = (minor / 100).toFixed(2);
  return s.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

/** Compact display for tight tables: ₹96.50, no decimals when whole. */
export function formatPaiseCompact(minor: number | null | undefined): string {
  if (minor == null) return "—";
  const s = (minor / 100).toFixed(2);
  return `₹${s.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1")}`;
}

/**
 * Parses a non-negative decimal ("25", "1.5", "0.001") into a scaled integer
 * using `decimals` decimal places. Returns null when invalid or too large.
 */
export function parseDecimalToScaled(
  input: string | null | undefined,
  decimals: number,
): number | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/[,\s]/g, "");
  if (!s) return null;
  if (s.startsWith(".")) s = `0${s}`;
  const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(s);
  if (!match) return null;
  const fracRaw = match[2] ?? "";
  if (fracRaw.length > decimals) return null;
  const frac = fracRaw.padEnd(decimals, "0");
  const total = Number(`${match[1]}${frac}`);
  return Number.isSafeInteger(total) ? total : null;
}

/** 25000000 (E6) -> "25"; 500000 (E6) -> "0.5"; 1250000 -> "1.25". */
export function formatScaled(value: number, decimals: number): string {
  const scale = 10 ** decimals;
  const whole = Math.trunc(value / scale);
  const frac = String(Math.abs(value % scale)).padStart(decimals, "0");
  const trimmed = frac.replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : `${whole}`;
}

/** Converts a quantity in E3 (0.001 precision) to display text: 1500 -> "1.5". */
export function formatQuantityE3(qtyE3: number): string {
  return formatScaled(qtyE3, 3);
}

/**
 * price × factor, rounded half-up to whole paise. Uses BigInt to stay exact
 * even when price × factor exceeds Number.MAX_SAFE_INTEGER.
 */
export function derivePriceMinor(baseMinor: number, factorE6: number): number {
  return Number(
    (BigInt(baseMinor) * BigInt(factorE6) + 500_000n) / 1_000_000n,
  );
}

/** price × quantity (E3), rounded half-up to whole paise. */
export function multiplyQty(priceMinor: number, qtyE3: number): number {
  return Number((BigInt(priceMinor) * BigInt(qtyE3) + 500n) / 1000n);
}
