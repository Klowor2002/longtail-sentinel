// Offline unit tests for the scoring rubric — no network, fixed fixtures.
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreToken } from "../src/lib/scorer";
import type { PoolDetail } from "../src/lib/geckoterminal";
import type { MintAuthorities } from "../src/lib/solana";

function pool(overrides: Partial<PoolDetail> = {}): PoolDetail {
  return {
    poolAddress: "PoolAddr1111111111111111111111111111111111",
    name: "TEST / SOL",
    baseTokenAddress: "MintAddr1111111111111111111111111111111111",
    baseTokenSymbol: "TEST",
    quoteTokenSymbol: "SOL",
    createdAt: new Date(Date.now() - 3 * 3600_000).toISOString(), // 3h old — no age points
    reserveUsd: 250_000,
    fdvUsd: 1_000_000,
    priceUsd: 0.01,
    h24VolumeUsd: 50_000,
    h24Txns: 400,
    sourceUrl: "https://www.geckoterminal.com/solana/pools/x",
    topHoldersSharePct: null,
    gtTokenUrl: "https://www.geckoterminal.com/solana/pools/x",
    ...overrides,
  };
}

const REVOKED: MintAuthorities = {
  mintAddress: "MintAddr1111111111111111111111111111111111",
  mintAuthority: null,
  freezeAuthority: null,
  supply: "1000000000",
  decimals: 9,
  rpcUrl: "https://api.mainnet-beta.solana.com",
};

test("deep liquidity + revoked authorities scores LOW and grounded", () => {
  const r = scoreToken({ pool: pool(), authorities: REVOKED, topHoldersSharePct: 10 });
  assert.equal(r.score, 0);
  assert.equal(r.band, "LOW");
  assert.equal(r.grounded, true);
});

test("missing holder data marks the score ungrounded (audit A-1)", () => {
  const r = scoreToken({ pool: pool(), authorities: REVOKED, topHoldersSharePct: null });
  assert.equal(r.grounded, false);
  assert.ok(r.reasons.some((x) => x.includes("Holder concentration unavailable")));
});

test("thin liquidity + live mint/freeze authorities scores HIGH", () => {
  const live: MintAuthorities = {
    ...REVOKED,
    mintAuthority: "Auth111111111111111111111111111111111111111",
    freezeAuthority: "Auth222222222222222222222222222222222222222",
  };
  const r = scoreToken({
    pool: pool({ reserveUsd: 500, h24VolumeUsd: 100 }),
    authorities: live,
    topHoldersSharePct: null,
  });
  assert.equal(r.score, 25 + 25 + 20);
  assert.equal(r.band, "HIGH");
});

test("missing RPC check marks the score ungrounded, not zero-risk", () => {
  const r = scoreToken({ pool: pool(), authorities: null, topHoldersSharePct: null });
  assert.equal(r.grounded, false);
  assert.ok(r.reasons.some((x) => x.includes("authority check unavailable")));
});

test("concentrated holders and wash-volume add their points", () => {
  const r = scoreToken({
    pool: pool({ reserveUsd: 100_000, h24VolumeUsd: 3_000_000 }),
    authorities: REVOKED,
    topHoldersSharePct: 62,
  });
  assert.equal(r.score, 15 + 10);
  assert.equal(r.band, "LOW");
});

test("brand-new pool gets the age points", () => {
  const r = scoreToken({
    pool: pool({ createdAt: new Date(Date.now() - 5 * 60_000).toISOString() }),
    authorities: REVOKED,
    topHoldersSharePct: null,
  });
  assert.equal(r.score, 5);
});

test("NaN inputs mark the score ungrounded, never silently zero (audit A-4)", () => {
  const r = scoreToken({
    pool: pool({ reserveUsd: Number.NaN, h24VolumeUsd: Number.NaN, createdAt: "not-a-date" }),
    authorities: REVOKED,
    topHoldersSharePct: Number.NaN,
  });
  assert.equal(r.grounded, false);
  assert.ok(r.reasons.some((x) => x.includes("Unverifiable input")));
  assert.ok(Number.isFinite(r.score));
});

test("negative liquidity/volume/holder inputs are unverifiable and excluded (audit 12 Dec)", () => {
  // Regression: negatives are finite, so they passed the A-4 NaN guard and
  // tripped the `<` branches — "$-5,000 liquidity" collected 25 pts with
  // grounded=true, contradicting the "excluded from score" note.
  const r = scoreToken({
    pool: pool({ reserveUsd: -5000, h24VolumeUsd: -1 }),
    authorities: REVOKED,
    topHoldersSharePct: -40,
  });
  assert.equal(r.score, 0);
  assert.equal(r.grounded, false);
  assert.ok(r.reasons.some((x) => x.includes("Unverifiable input")));
  assert.ok(!r.reasons.some((x) => x.includes("$-5,000")));
});

import { parseTopHoldersShare } from "../src/lib/geckoterminal";

test("top_holders response parses to top-10 share (audit 11 Dec endpoint fix)", () => {
  const fixture = {
    data: {
      attributes: {
        holders: [{ percentage: "20.5" }, { percentage: "10.25" }, { percentage: "1" }],
      },
    },
  };
  assert.equal(parseTopHoldersShare(fixture), 31.75);
  assert.equal(parseTopHoldersShare({ data: { attributes: { holders: [] } } }), null);
  assert.equal(parseTopHoldersShare({}), null);
});

test("partial holder status is excluded and ungrounded even if a share is passed (Capy Review medium, PR #8)", () => {
  // Defence in depth behind the parser: if any caller passes a number
  // alongside status "partial", the scorer must not add concentration
  // points, must not quote the % as a grounded top-10 fact, and must
  // mark the verdict ungrounded with a partial-labelled reason.
  const r = scoreToken({
    pool: pool(),
    authorities: REVOKED,
    topHoldersSharePct: 55,
    topHoldersStatus: "partial",
    topHoldersUsableRows: 1,
    topHoldersTotalRows: 10,
  });
  assert.equal(r.score, 0);
  assert.equal(r.grounded, false);
  assert.ok(r.reasons.some((x) => x.includes("Holder concentration partial")));
  assert.ok(r.reasons.some((x) => x.includes("(1/10 holder rows usable)")));
  assert.ok(!r.reasons.some((x) => x.includes("Top-10 holders own")));
});

test("partial holder status with null share is labelled partial; complete status still grounds", () => {
  const partial = scoreToken({
    pool: pool(),
    authorities: REVOKED,
    topHoldersSharePct: null,
    topHoldersStatus: "partial",
    topHoldersUsableRows: 9,
    topHoldersTotalRows: 10,
  });
  assert.equal(partial.grounded, false);
  assert.ok(partial.reasons.some((x) => x.includes("Holder concentration partial")));
  assert.ok(!partial.reasons.some((x) => x.includes("Holder concentration unavailable")));

  const complete = scoreToken({
    pool: pool(),
    authorities: REVOKED,
    topHoldersSharePct: 62,
    topHoldersStatus: "complete",
    topHoldersUsableRows: 10,
    topHoldersTotalRows: 10,
  });
  assert.equal(complete.score, 15);
  assert.equal(complete.grounded, true);
  assert.ok(complete.reasons.some((x) => x.includes("Top-10 holders own 62.0%")));
});

test("holder share over 100% is unverifiable and excluded (Capy Review medium, PR #8)", () => {
  const r = scoreToken({
    pool: pool(),
    authorities: REVOKED,
    topHoldersSharePct: 120,
    topHoldersStatus: "complete",
  });
  assert.equal(r.score, 0);
  assert.equal(r.grounded, false);
  assert.ok(r.reasons.some((x) => x.includes("Unverifiable input")));
  assert.ok(!r.reasons.some((x) => x.includes("Top-10 holders own")));
});
