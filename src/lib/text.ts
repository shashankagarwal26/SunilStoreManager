/** Collapses whitespace, trims and limits length. */
export function cleanText(input: unknown, maxLen = 200): string {
  const s = typeof input === "string" ? input : input == null ? "" : String(input);
  return s.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/** Normalised form used to compare aliases / dedupe search terms. */
export function normalizeAlias(input: string): string {
  return input.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Splits a textarea of aliases on new lines / commas / semicolons. */
export function splitAliases(input: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of String(input ?? "").split(/[\n,;]+/)) {
    const alias = cleanText(raw, 80);
    if (!alias) continue;
    const key = normalizeAlias(alias);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(alias);
    if (result.length >= 40) break;
  }
  return result;
}

/**
 * Accepts "9876543210", "98765 43210", "+91 98765 43210", "09876543210".
 * Returns a clean 10-digit Indian mobile number or null when invalid.
 */
export function normalizeMobile(input: string): string | null {
  let digits = String(input ?? "").replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

/** "9876543210" -> "98765 43210" */
export function formatMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length !== 10) return mobile;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export function normalizeEmail(input: string): string {
  return String(input ?? "").trim().toLowerCase();
}

export function firstName(name: string): string {
  return cleanText(name).split(" ")[0] || name;
}

/** Escapes LIKE wildcards for SQLite `LIKE ? ESCAPE '\'`. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Builds a `%term%` LIKE pattern with wildcards escaped. */
export function likePattern(input: string): string {
  return `%${escapeLike(input.trim())}%`;
}
