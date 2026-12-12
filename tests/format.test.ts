// Offline tests for null-safe display formatting (judge-proof audit, 12 Dec).
// Regression: a stored verdict with null/NaN numbers (JSON.stringify(NaN)
// is null) used to 500 the whole dashboard via `.toLocaleString()`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatCount, formatPrice, formatTimestamp, formatUsd } from "../src/lib/format";

test("formatUsd/formatPrice/formatCount render unverifiable values as an em dash, never crash", () => {
  for (const bad of [null, undefined, Number.NaN, Infinity, -Infinity, -5, "123", {}, []]) {
    assert.equal(formatUsd(bad), "—", `formatUsd(${String(bad)})`);
    assert.equal(formatPrice(bad), "—", `formatPrice(${String(bad)})`);
    assert.equal(formatCount(bad), "—", `formatCount(${String(bad)})`);
  }
});

test("formatUsd/formatCount keep rendering real values", () => {
  assert.equal(formatUsd(0), "0");
  assert.equal(formatUsd(1234567).replace(/,/g, ""), "1234567");
  assert.equal(formatCount(83).replace(/,/g, ""), "83");
});

test("formatPrice keeps micro-prices readable (significant digits)", () => {
  assert.ok(formatPrice(0.000000123).includes("123"));
  assert.equal(formatPrice(58.19).replace(/,/g, ""), "58.19");
});

test("formatTimestamp hides missing/unparseable timestamps instead of 'Invalid Date'", () => {
  assert.equal(formatTimestamp(undefined), "");
  assert.equal(formatTimestamp(null), "");
  assert.equal(formatTimestamp(""), "");
  assert.equal(formatTimestamp("not-a-date"), "");
  assert.ok(formatTimestamp("2026-12-12T00:00:00Z").includes("2026"));
});
