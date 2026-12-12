// Null-safe display formatting for verdict figures (judge-proof audit,
// 12 Dec). A stored verdict can carry null/NaN/non-finite numbers —
// JSON.stringify(NaN) is null, and a garbage upstream string becomes NaN
// via Number(...) in geckoterminal.ts — and the dashboard used to crash
// the whole page rendering `.toLocaleString()` on them (HTTP 500 on a
// single bad record). Display "—" for anything unverifiable instead of
// crashing or showing a wrong number. Amounts here are never legitimately
// negative, so negatives are unverifiable too.

function usable(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** USD amount, integer-rounded like the dashboard always showed. */
export function formatUsd(value: unknown): string {
  return usable(value) ? value.toLocaleString() : "—";
}

/** Token price — significant digits so micro-prices stay readable. */
export function formatPrice(value: unknown): string {
  return usable(value)
    ? value.toLocaleString(undefined, { maximumSignificantDigits: 4 })
    : "—";
}

/** Plain count (e.g. 24h txns). */
export function formatCount(value: unknown): string {
  return usable(value) ? value.toLocaleString() : "—";
}

/** Locale date-time, "" when the timestamp is missing/unparseable. */
export function formatTimestamp(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toLocaleString() : "";
}
