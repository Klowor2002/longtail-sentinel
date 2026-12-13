// Offline tests for GeckoTerminal payload parsing (judge-proof audit, 12 Dec).

import { test } from "node:test";
import assert from "node:assert/strict";
import { extractBaseTokenAddress } from "../src/lib/geckoterminal";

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
