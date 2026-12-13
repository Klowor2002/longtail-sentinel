// Offline tests for GeckoTerminal payload parsing (judge-proof audit, 12 Dec).

import { test } from "node:test";
import assert from "node:assert/strict";
import { extractBaseTokenAddress, parseTopHolders, parseTopHoldersShare } from "../src/lib/geckoterminal";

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
  // absent/incomplete", never throw (the Pro caller caught it, but only
  // after a wasted 3s retry and a misleading fetch-error log). Mixed
  // usable/unusable rows are now PARTIAL -> null, not a partial sum; see
  // the Capy Review medium regression test below.
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  assert.equal(parseTopHoldersShare(wrap([null, { percentage: "10" }, undefined, 42])), null);
  assert.equal(parseTopHoldersShare(wrap("nope")), null);
  assert.equal(parseTopHoldersShare(wrap({ percentage: "10" })), null);
  assert.equal(parseTopHoldersShare(null), null);
  assert.equal(parseTopHoldersShare(wrap([{ percentage: "garbage" }, { percentage: "2.5" }])), null);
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

test("partial top_holders payload is partial/null, never a grounded sum (Capy Review medium, PR #8)", () => {
  // Regression for geckoterminal.ts:175 (`usable > 0 ? total : null`): a
  // payload with 1 of 10 rows usable returned that row's % as the top-10
  // share, and the scorer presented it as grounded low concentration —
  // a truncated payload (true share unknown, possibly 85%) scored LOW
  // with grounded=true and no holder warning. Any unusable row now makes
  // the whole payload partial with a null share.
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  const oneOfTen = wrap([{ percentage: "5" }, ...Array(9).fill({ percentage: "garbage" })]);
  assert.equal(parseTopHoldersShare(oneOfTen), null);
  assert.deepEqual(parseTopHolders(oneOfTen), {
    sharePct: null,
    status: "partial",
    usableRows: 1,
    totalRows: 10,
  });
  const nineOfTen = wrap([
    ...Array(9).fill({ percentage: "1" }),
    { percentage: null },
  ]);
  assert.deepEqual(parseTopHolders(nineOfTen), {
    sharePct: null,
    status: "partial",
    usableRows: 9,
    totalRows: 10,
  });
});

test("complete top_holders payload sums and is classified complete; absent payloads are unavailable", () => {
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  const ten = wrap(Array(10).fill({ percentage: "3.5" }));
  assert.deepEqual(parseTopHolders(ten), {
    sharePct: 35,
    status: "complete",
    usableRows: 10,
    totalRows: 10,
  });
  // Genuine 0% rows are complete data, not partial.
  assert.deepEqual(parseTopHolders(wrap([{ percentage: "0" }, { percentage: 0 }])), {
    sharePct: 0,
    status: "complete",
    usableRows: 2,
    totalRows: 2,
  });
  for (const absent of [wrap([]), wrap("nope"), {}, null, undefined]) {
    assert.deepEqual(parseTopHolders(absent), {
      sharePct: null,
      status: "unavailable",
      usableRows: 0,
      totalRows: 0,
    });
  }
});

test("non-numeric, negative and over-100 holder rows are incomplete, never coerced (Capy Review medium, PR #8)", () => {
  // The old Number(pct) coercion counted `true` as 1%, `-5` as -5 (so
  // [-5, 10] summed to a grounded 5%), and [60, 60] as a grounded 120%.
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  for (const bad of [
    wrap([{ percentage: true }, { percentage: "9" }]),
    wrap([{ percentage: "-5" }, { percentage: "10" }]),
    wrap([{ percentage: "101" }, { percentage: "1" }]),
    wrap([{ percentage: {} }, { percentage: "1" }]),
    wrap([{ percentage: Number.NaN }, { percentage: "1" }]),
    wrap([{ percentage: Infinity }, { percentage: "1" }]),
    wrap([{ percentage: "60" }, { percentage: "60" }]), // rows usable, total >100% is corrupt
  ]) {
    assert.equal(parseTopHoldersShare(bad), null);
    assert.equal(parseTopHolders(bad).status, "partial");
  }
});

test("more rows than requested (holders=10) is partial, never a complete top-10 sum (gate probe 13 Dec)", () => {
  // Regression: 11 usable rows summing to 11% returned complete/grounded
  // as if it were the requested top-10 share. The endpoint is asked for
  // 10 holders; anything beyond that is not the top-10 figure.
  const wrap = (holders: unknown) => ({ data: { attributes: { holders } } });
  const eleven = wrap(Array(11).fill({ percentage: "1" }));
  assert.deepEqual(parseTopHolders(eleven), {
    sharePct: null,
    status: "partial",
    usableRows: 11,
    totalRows: 11,
  });
  assert.equal(parseTopHoldersShare(eleven), null);
});
