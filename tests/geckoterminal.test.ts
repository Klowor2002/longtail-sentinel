// Offline tests for GeckoTerminal payload parsing (judge-proof audit, 12 Dec).

import { test } from "node:test";
import assert from "node:assert/strict";
import { extractBaseTokenAddress, parseTopHoldersShare } from "../src/lib/geckoterminal";

const WITH_SYMBOL = (over: Record<string, unknown>) => ({
  id: `id-${Math.random()}`,
  attributes: { symbol: "TEST", ...over },
});

test("relationship id wins and its network prefix is stripped", () => {
  assert.equal(extractBaseTokenAddress("solana_MintAddr111", []), "MintAddr111");
  assert.equal(extractBaseTokenAddress("solana_RelMint", [WITH_SYMBOL({ address: "IncludedMint" })]), "RelMint");
});

test("included id fallback strips the solana_ prefix (prefixed mint broke PublicKey)", () => {
  // Regression: when the relationship was absent and included[] carried only
  // an id ("solana_<mint>"), the prefix survived — `new PublicKey("solana_…")`
  // throws, so the authority check failed for every such pool and the
  // prefixed string was stored/shown as the token address.
  const included = [{ id: "solana_MintAddr222", attributes: { symbol: "TEST" } }];
  assert.equal(extractBaseTokenAddress("", included), "MintAddr222");
  assert.equal(extractBaseTokenAddress(undefined, included), "MintAddr222");
});

test("included bare address is used as-is", () => {
  const included = [WITH_SYMBOL({ address: "MintAddr333" })];
  assert.equal(extractBaseTokenAddress("", included), "MintAddr333");
});

test("no usable source yields empty string (pool is then skipped upstream)", () => {
  assert.equal(extractBaseTokenAddress("", []), "");
  assert.equal(extractBaseTokenAddress(undefined, undefined), "");
  assert.equal(extractBaseTokenAddress("", [{ id: "solana_" }]), "");
});

test("parseTopHoldersShare tolerates malformed rows and non-array holders (final audit 13 Dec)", () => {
  // Regression: a null holder row threw on `.percentage` and a string
  // `holders` threw on `.reduce` — the parser contract is "null when
  // absent", never throw (the Pro caller caught it, but only after a
  // wasted 3s retry and a misleading fetch-error log). Any unusable row
  // makes the whole share null (review round 1 on PR #7: a partial
  // subtotal reaching the scorer as complete data would suppress its
  // "Holder concentration unavailable" warning and report grounded=true).
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  assert.equal(parseTopHoldersShare(wrap([null, { percentage: "10" }, undefined, 42])), null);
  assert.equal(parseTopHoldersShare(wrap("nope")), null);
  assert.equal(parseTopHoldersShare(wrap({ percentage: "10" })), null);
  assert.equal(parseTopHoldersShare(null), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "garbage" }, { percentage: "2.5" }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "2.5" }, { percentage: "10" }])), 12.5);
});

test("parseTopHoldersShare returns null when no row carries a usable percentage (final audit 13 Dec)", () => {
  // Regression: missing/null percentages summed as 0, which the scorer
  // reads as grounded "top-10 own 0%" data — false precision. Unknown
  // concentration must stay null (verdict marked ungrounded), while a
  // genuine "0" percentage is real data and still counts.
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  assert.equal(parseTopHoldersShare(wrap([{ percentage: null }, {}, { percentage: "" }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "0" }])), 0);
});

test("parseTopHoldersShare rejects coerced/out-of-range shares instead of manufacturing grounded data (judge-probe review 13 Dec)", () => {
  // Reproduced by running the parser: Number(true)===1, Number([])===0 and
  // Number(" ")===0 used to pass the finite check as real percentages;
  // a "-5" row cancelled a real "10" into a grounded 5; duplicate rows
  // summed to a scorer-displayed "Top-10 holders own 120.0%"; "1e308"
  // overflowed to Infinity; and >10 rows summed as if they were the
  // requested top 10. Every such payload is unknown -> null, while a
  // genuine numeric percentage still counts.
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  assert.equal(parseTopHoldersShare(wrap([{ percentage: true }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: [] }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: ["5"] }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: " " }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "-5" }, { percentage: "10" }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "60" }, { percentage: "60" }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "150" }])), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "1e308" }, { percentage: "1e308" }])), null);
  assert.equal(
    parseTopHoldersShare(wrap(Array.from({ length: 11 }, () => ({ percentage: "10" })))),
    null,
  );
  assert.equal(parseTopHoldersShare(wrap([{ percentage: 12.5 }, { percentage: "2.5" }])), 15);
});
