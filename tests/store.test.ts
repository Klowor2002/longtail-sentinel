// Offline tests for the verdict store hash + the decision log round-trip.

import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { verdictHash, planAnchor, upsertVerdict, loadVerdicts, type Verdict } from "../src/lib/store";
import { appendDecision, appendDecisionSafe, loadDecisions, type Decision } from "../src/lib/decisionlog";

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

test("verdictHash ignores processing time but tracks figure moves (13 Dec audit)", () => {
  // Regression: createdAt (set to now() on every cycle) was hashed, so an
  // identical re-score produced a new hash each cycle — the stored anchor
  // never matched the current card and the dashboard anchor flapped.
  const a = verdictHash(verdictBase());
  const later = verdictHash(verdictBase({ createdAt: "2026-12-04T00:00:00.000Z" }));
  assert.equal(a, later, "same content, later processing time -> same hash");
  assert.notEqual(a, verdictHash(verdictBase({ priceUsd: 0.02 })), "price move changes the hash");
  assert.notEqual(a, verdictHash(verdictBase({ liquidityUsd: 999 })), "liquidity move changes the hash");
});

test("planAnchor: unchanged anchored verdict carries its signature; changes re-anchor", () => {
  const hash = verdictHash(verdictBase());
  const anchored: Verdict = { ...verdictBase(), id: "p-1", verdictHash: hash, anchorSignature: "sig-abc" };
  assert.deepEqual(planAnchor(null, hash), { anchor: true, carrySignature: null });
  assert.deepEqual(
    planAnchor({ ...anchored, anchorSignature: null }, hash),
    { anchor: true, carrySignature: null },
    "unanchored previous verdict is retried",
  );
  assert.deepEqual(
    planAnchor(anchored, hash),
    { anchor: false, carrySignature: "sig-abc" },
    "identical re-score keeps the live anchor instead of flapping to pending",
  );
  assert.deepEqual(
    planAnchor(anchored, verdictHash(verdictBase({ score: 90 }))),
    { anchor: true, carrySignature: null },
    "changed content re-anchors so the memo hash matches the card",
  );
});

test("re-upserting a pool moves its refreshed verdict to the front (freshest-first)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-store-front-"));
  const prev = process.env.SENTINEL_STORE_PATH;
  process.env.SENTINEL_STORE_PATH = path.join(dir, "verdicts.json");
  try {
    const { saveVerdicts } = await import("../src/lib/store");
    const mk = (pool: string, score: number): Verdict => ({
      ...verdictBase({ poolAddress: pool }),
      id: `${pool}-1`,
      verdictHash: verdictHash(verdictBase({ poolAddress: pool, score })),
      anchorSignature: null,
      score,
    });
    await saveVerdicts([mk("PoolNewer111", 10), mk("PoolOlder222", 20)]);
    await upsertVerdict(mk("PoolOlder222", 55));
    const all = await loadVerdicts();
    assert.equal(all.length, 2);
    assert.equal(all[0].poolAddress, "PoolOlder222", "refreshed pool surfaces first");
    assert.equal(all[0].score, 55);
  } finally {
    if (prev === undefined) delete process.env.SENTINEL_STORE_PATH;
    else process.env.SENTINEL_STORE_PATH = prev;
  }
});

test("loadVerdicts drops array entries inside the store array (13 Dec audit)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-store-arrays-"));
  const prev = process.env.SENTINEL_STORE_PATH;
  process.env.SENTINEL_STORE_PATH = path.join(dir, "verdicts.json");
  try {
    const good: Verdict = { ...verdictBase(), id: "ok-1", verdictHash: verdictHash(verdictBase()), anchorSignature: null };
    await fs.writeFile(process.env.SENTINEL_STORE_PATH, JSON.stringify([[1, 2, 3], good]), "utf8");
    const loaded = await loadVerdicts();
    assert.equal(loaded.length, 1, "nested-array junk entries dropped, real verdicts kept");
    assert.equal(loaded[0].id, "ok-1");
  } finally {
    if (prev === undefined) delete process.env.SENTINEL_STORE_PATH;
    else process.env.SENTINEL_STORE_PATH = prev;
  }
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

test("loadVerdicts tolerates a non-array store and junk entries (audit 12 Dec)", async () => {
  // Regression: valid-JSON-but-not-an-array stores (`null`, `{}`) used to
  // pass the cast and crash the dashboard (HTTP 500) and agent upserts.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-store-junk-"));
  const prev = process.env.SENTINEL_STORE_PATH;
  process.env.SENTINEL_STORE_PATH = path.join(dir, "verdicts.json");
  try {
    for (const raw of ['{"not":"an array"}', "null", "123", '"str"']) {
      await fs.writeFile(process.env.SENTINEL_STORE_PATH, raw, "utf8");
      assert.deepEqual(await loadVerdicts(), [], `store content: ${raw}`);
    }
    const good: Verdict = {
      ...verdictBase(),
      id: "ok-1",
      verdictHash: verdictHash(verdictBase()),
      anchorSignature: null,
    };
    await fs.writeFile(
      process.env.SENTINEL_STORE_PATH,
      JSON.stringify([good, null, 123, "junk", good]),
      "utf8",
    );
    const loaded = await loadVerdicts();
    assert.equal(loaded.length, 2, "non-object entries dropped, objects kept");
    assert.equal(loaded[0].id, "ok-1");
  } finally {
    if (prev === undefined) delete process.env.SENTINEL_STORE_PATH;
    else process.env.SENTINEL_STORE_PATH = prev;
  }
});

test("decision log drops valid-JSON non-decision lines; safe append never throws (audit 12 Dec)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-decisions-junk-"));
  const file = path.join(dir, "decisions.jsonl");
  await fs.writeFile(
    file,
    [
      '{"ts":"2026-12-03T00:00:00.000Z","type":"cycle_summary","detail":"ok"}',
      "123",
      '"a string"',
      '{"ts":"2026-12-03T00:01:00.000Z","type":"verdict_new","detail":{"nested":"object"}}',
      '{"ts":"2026-12-03T00:02:00.000Z","type":"verdict_new"}',
    ].join("\n") + "\n",
    "utf8",
  );
  const loaded = await loadDecisions(10, file);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].detail, "ok");
  // appendDecisionSafe: unwritable target (a directory) reports false
  // instead of throwing — the agent loop must never die on its log file.
  const ok = await appendDecisionSafe(
    { ts: "2026-12-03T00:03:00.000Z", type: "cycle_summary", detail: "x" },
    dir,
  );
  assert.equal(ok, false);
  const fine = await appendDecisionSafe(
    { ts: "2026-12-03T00:04:00.000Z", type: "cycle_summary", detail: "y" },
    file,
  );
  assert.equal(fine, true);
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

test("signature-only upsert preserves feed position; genuine refresh still fronts (gate probe 13 Dec)", async () => {
  // PR #6 review low: every upsert unshifted, including the agent's
  // signature-only second write after anchoring (agent/run.ts) — an older
  // verdict whose anchor landed late jumped ahead of newer verdicts
  // scored in the same batch, breaking freshest-first order.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-store-sigonly-"));
  const prev = process.env.SENTINEL_STORE_PATH;
  process.env.SENTINEL_STORE_PATH = path.join(dir, "verdicts.json");
  try {
    const mk = (pool: string, createdAt: string): Verdict => ({
      ...verdictBase({ poolAddress: pool, createdAt }),
      id: `${pool}-1`,
      verdictHash: `hash-${pool}`,
      anchorSignature: null,
    });
    const a = mk("PoolOlder111", "2026-12-13T10:00:00.000Z");
    const b = mk("PoolNewer222", "2026-12-13T10:01:00.000Z");
    await upsertVerdict(a);
    await upsertVerdict(b);
    assert.deepEqual(
      (await loadVerdicts()).map((v) => v.poolAddress),
      ["PoolNewer222", "PoolOlder111"],
    );
    await upsertVerdict({ ...a, anchorSignature: "sig-a" });
    const afterSig = await loadVerdicts();
    assert.deepEqual(
      afterSig.map((v) => v.poolAddress),
      ["PoolNewer222", "PoolOlder111"],
      "signature-only write must not reorder the feed",
    );
    assert.equal(afterSig[1].anchorSignature, "sig-a");
    // A genuine refresh (new cycle: new id/createdAt) still fronts the feed.
    await upsertVerdict({
      ...a,
      id: "PoolOlder111-2",
      createdAt: "2026-12-13T10:05:00.000Z",
      anchorSignature: null,
    });
    assert.equal((await loadVerdicts())[0].poolAddress, "PoolOlder111");
  } finally {
    if (prev === undefined) delete process.env.SENTINEL_STORE_PATH;
    else process.env.SENTINEL_STORE_PATH = prev;
  }
});

test("decision log drops unknown and prototype-key types (gate probe 13 Dec)", async () => {
  // Stored types "__proto__"/"constructor"/"toString" used to survive the
  // detail check and resolve through Object.prototype in the dashboard
  // label lookup, HTTP 500ing the whole page. Only known types load.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sentinel-decisions-proto-"));
  const file = path.join(dir, "decisions.jsonl");
  await fs.writeFile(
    file,
    [
      '{"ts":"2026-12-13T10:00:00.000Z","type":"cycle_summary","detail":"good"}',
      '{"ts":"2026-12-13T10:01:00.000Z","type":"__proto__","detail":"junk proto"}',
      '{"ts":"2026-12-13T10:02:00.000Z","type":"constructor","detail":"junk ctor"}',
      '{"ts":"2026-12-13T10:03:00.000Z","type":"toString","detail":"junk tostring"}',
      '{"ts":"2026-12-13T10:04:00.000Z","type":"verdict_new","detail":"also good"}',
    ].join("\n") + "\n",
    "utf8",
  );
  const loaded = await loadDecisions(10, file);
  assert.deepEqual(
    loaded.map((d) => d.type),
    ["verdict_new", "cycle_summary"],
  );
});
