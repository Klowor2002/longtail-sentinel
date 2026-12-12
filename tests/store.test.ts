// Offline tests for the verdict store hash + the decision log round-trip.

import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { verdictHash, upsertVerdict, loadVerdicts, type Verdict } from "../src/lib/store";
import { appendDecision, loadDecisions, type Decision } from "../src/lib/decisionlog";

function verdictBase(overrides: Partial<Verdict> = {}): Omit<Verdict, "id" | "verdictHash" | "anchorSignature"> {
  return {
    poolAddress: "PoolAddr1111111111111111111111111111111111",
    tokenSymbol: "TEST",
    tokenAddress: "MintAddr1111111111111111111111111111111111",
    score: 42,
    band: "MEDIUM",
    reasons: ["fixture"],
    priceUsd: 0.01,
    liquidityUsd: 12_345,
    fdvUsd: 999_999,
    h24VolumeUsd: 5_000,
    h24Txns: 120,
    mintAuthority: null,
    freezeAuthority: null,
    topHoldersSharePct: null,
    sourceUrl: "https://www.geckoterminal.com/solana/pools/x",
    createdAt: "2026-12-03T00:00:00.000Z",
    ...overrides,
  };
}

test("verdictHash is deterministic and score-sensitive", () => {
  const a = verdictHash(verdictBase());
  const b = verdictHash(verdictBase());
  const c = verdictHash(verdictBase({ score: 43 }));
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{64}$/);
});

test("concurrent upserts never lose a verdict (audit A-5)", async () => {
  // Regression: 10 Dec 2026 the store went 76 -> 7 in one cycle. The agent
  // loop enriches 3 pools at a time; unserialized read-modify-write upserts
  // interleaved, and one torn read returned [] and wiped the history.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-store-"));
  const prev = process.env.SENTINEL_STORE_PATH;
  process.env.SENTINEL_STORE_PATH = path.join(dir, "verdicts.json");
  try {
    const seed: Verdict[] = Array.from({ length: 20 }, (_, i) => ({
      ...verdictBase({ poolAddress: `SeedPool${i}`.padEnd(44, "1") }),
      id: `seed-${i}`,
      verdictHash: verdictHash(verdictBase({ poolAddress: `SeedPool${i}`.padEnd(44, "1") })),
      anchorSignature: null,
    }));
    const { saveVerdicts } = await import("../src/lib/store");
    await saveVerdicts(seed);
    const fresh: Verdict[] = Array.from({ length: 10 }, (_, i) => ({
      ...verdictBase({ poolAddress: `NewPool${i}`.padEnd(44, "2") }),
      id: `new-${i}`,
      verdictHash: verdictHash(verdictBase({ poolAddress: `NewPool${i}`.padEnd(44, "2") })),
      anchorSignature: "sig",
    }));
    await Promise.all(fresh.map((v) => upsertVerdict(v)));
    const all = await loadVerdicts();
    assert.equal(all.length, 30, "all 20 seeded + 10 concurrent upserts survive");
    for (const v of fresh) {
      assert.ok(all.some((x) => x.poolAddress === v.poolAddress), `missing ${v.poolAddress}`);
    }
    // Re-upserting the same pool updates it instead of duplicating.
    await upsertVerdict({ ...fresh[0], score: 99 });
    const after = await loadVerdicts();
    assert.equal(after.length, 30);
    assert.equal(after.find((x) => x.poolAddress === fresh[0].poolAddress)?.score, 99);
  } finally {
    if (prev === undefined) delete process.env.SENTINEL_STORE_PATH;
    else process.env.SENTINEL_STORE_PATH = prev;
  }
});

test("non-array or torn verdict store loads as empty, never throws (e2e regression)", async () => {
  // A non-array JSON document used to sail through the cast: the dashboard
  // 500'd on verdicts.map and /api/verdicts dropped `count`. It must degrade
  // to [] exactly like missing/unparseable files already did.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-store-bad-"));
  const prev = process.env.SENTINEL_STORE_PATH;
  process.env.SENTINEL_STORE_PATH = path.join(dir, "verdicts.json");
  try {
    for (const bad of ['{"not":"an array"}', "null", '"just a string"', '{"torn']) {
      await fs.writeFile(process.env.SENTINEL_STORE_PATH, bad, "utf8");
      assert.deepEqual(await loadVerdicts(), [], `store content ${bad} must load as []`);
    }
  } finally {
    if (prev === undefined) delete process.env.SENTINEL_STORE_PATH;
    else process.env.SENTINEL_STORE_PATH = prev;
  }
});

test("decision log appends and reads back newest-first", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-decisions-"));
  const file = path.join(dir, "decisions.jsonl");
  const d1: Decision = { ts: "2026-12-03T00:00:00.000Z", type: "verdict_new", detail: "first" };
  const d2: Decision = { ts: "2026-12-03T00:05:00.000Z", type: "cycle_summary", detail: "second" };
  await appendDecision(d1, file);
  await appendDecision(d2, file);
  const loaded = await loadDecisions(10, file);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].detail, "second");
  assert.equal(loaded[1].detail, "first");
});

test("decision log tolerates a torn final line and a missing file", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-decisions-"));
  const file = path.join(dir, "decisions.jsonl");
  await appendDecision({ ts: "2026-12-03T00:00:00.000Z", type: "verdict_new", detail: "ok" }, file);
  await fs.appendFile(file, '{"ts":"torn', "utf8");
  const loaded = await loadDecisions(10, file);
  assert.equal(loaded.length, 1);
  assert.deepEqual(await loadDecisions(10, path.join(dir, "nope.jsonl")), []);
});
