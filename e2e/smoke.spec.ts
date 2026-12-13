// Playwright E2E smoke test for the dashboard + API surface.
//
// Runs against a production build (`next build && next start`, see
// playwright.config.ts) whose store points at e2e/.test-data — a throwaway
// directory the suite seeds itself, never the real data/ files. The app is
// force-dynamic and re-reads the store per request, so the suite can walk
// the surfaces in order: missing files (fresh clone) -> seeded verdicts ->
// malformed store.
//
//   npx playwright install chromium   # one time
//   npm run test:e2e
//
import { expect, test, type Page } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";

const dataDir = path.join(process.cwd(), "e2e", ".test-data");
const storePath = process.env.SENTINEL_STORE_PATH ?? path.join(dataDir, "verdicts.json");
const decisionsPath = process.env.SENTINEL_DECISIONS_PATH ?? path.join(dataDir, "decisions.jsonl");

const SOURCE_URL =
  "https://www.geckoterminal.com/solana/pools/PoolAddr1111111111111111111111111111111111";
const ANCHOR_SIG = "5MockSignature1111111111111111111111111111111111111111111111111111";

function fixtureVerdicts() {
  return [
    {
      id: "pool1-2026-12-12",
      poolAddress: "PoolAddr1111111111111111111111111111111111",
      tokenSymbol: "TESTHIGH",
      tokenAddress: "MintAddr1111111111111111111111111111111111",
      score: 85,
      band: "HIGH",
      reasons: ["Liquidity only $500", "Mint authority still live"],
      priceUsd: 0.0123,
      liquidityUsd: 500,
      fdvUsd: 123456,
      h24VolumeUsd: 9999,
      h24Txns: 42,
      mintAuthority: "SomeAuthority111111111111111111111111",
      freezeAuthority: null,
      topHoldersSharePct: 61.2,
      sourceUrl: SOURCE_URL,
      createdAt: "2026-12-12T00:00:00.000Z",
      verdictHash: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
      anchorSignature: ANCHOR_SIG,
    },
    {
      id: "pool2-2026-12-12",
      poolAddress: "PoolAddr2222222222222222222222222222222222",
      tokenSymbol: "TESTLOW",
      tokenAddress: "MintAddr2222222222222222222222222222222222",
      score: 10,
      band: "LOW",
      reasons: ["Deep liquidity"],
      priceUsd: 1.5,
      liquidityUsd: 500000,
      fdvUsd: 1500000,
      h24VolumeUsd: 1000,
      h24Txns: 7,
      mintAuthority: null,
      freezeAuthority: null,
      topHoldersSharePct: 12,
      sourceUrl: "https://www.geckoterminal.com/solana/pools/PoolAddr2222222222222222222222222222222222",
      createdAt: "2026-12-12T01:00:00.000Z",
      verdictHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      anchorSignature: null,
    },
  ];
}

const fixtureDecisions = [
  { ts: "2026-12-12T00:00:00.000Z", type: "verdict_new", tokenSymbol: "TESTHIGH", score: 85, band: "HIGH", detail: "first verdict for TESTHIGH: 85/100 HIGH" },
  { ts: "2026-12-12T00:05:00.000Z", type: "cycle_summary", detail: "cycle: 10 pools scored, 10 anchored" },
  { ts: "2026-12-12T00:06:00.000Z", type: "alert_high", tokenSymbol: "TESTHIGH", score: 85, band: "HIGH", detail: "HIGH alert TESTHIGH" },
];

async function writeStore(verdicts: unknown, decisions: string) {
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(verdicts), "utf8");
  await fs.writeFile(decisionsPath, decisions, "utf8");
}

async function seedFixtures() {
  await writeStore(
    fixtureVerdicts(),
    fixtureDecisions.map((d) => JSON.stringify(d)).join("\n") + "\n",
  );
}

/** Fail the test on any uncaught page error (crashes, hydration blowups). */
function collectPageErrors(page: Page): Error[] {
  const errors: Error[] = [];
  page.on("pageerror", (err) => errors.push(err));
  return errors;
}

test.describe.serial("dashboard + API smoke", () => {
  test.beforeAll(async () => {
    // Fresh-clone state: no store files at all.
    await fs.mkdir(path.dirname(storePath), { recursive: true });
    await fs.rm(storePath, { force: true });
    await fs.rm(decisionsPath, { force: true });
  });

  test("fresh clone: empty-state dashboard and count-0 APIs", async ({ page, request }) => {
    const pageErrors = collectPageErrors(page);

    const verdictsRes = await request.get("/api/verdicts");
    expect(verdictsRes.status()).toBe(200);
    expect(verdictsRes.headers()["content-type"]).toContain("application/json");
    await expect(verdictsRes.json()).resolves.toEqual({ count: 0, verdicts: [] });

    const decisionsRes = await request.get("/api/decisions");
    expect(decisionsRes.status()).toBe(200);
    await expect(decisionsRes.json()).resolves.toEqual({ count: 0, decisions: [] });

    await page.goto("/");
    await expect(page).toHaveTitle(/LongTail Sentinel/);
    await expect(page.getByRole("heading", { name: "LongTail Sentinel" })).toBeVisible();
    await expect(page.locator("body")).toContainText("No verdicts yet");
    await expect(page.locator("body")).toContainText("npm run agent");
    await expect(page.locator("article")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Decision log" })).toHaveCount(0);
    await expect(page.locator("footer")).toContainText("Data by CoinGecko API");
    expect(pageErrors).toEqual([]);
  });

  test("seeded store: verdict cards, counts, source/anchor links, decision log", async ({ page }) => {
    const pageErrors = collectPageErrors(page);
    await seedFixtures();

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "LongTail Sentinel" })).toBeVisible();

    // Summary strip counts must agree with the seeded bands (1 HIGH, 0 MEDIUM, 1 LOW).
    const body = page.locator("body");
    await expect(body).toContainText("2 tokens scored");
    await expect(body).toContainText("HIGH: 1");
    await expect(body).toContainText("MEDIUM: 0");
    await expect(body).toContainText("LOW: 1");
    await expect(body).not.toContainText("No verdicts yet");

    const cards = page.locator("article");
    await expect(cards).toHaveCount(2);

    const high = cards.filter({ hasText: "TESTHIGH" });
    await expect(high.getByRole("heading")).toContainText("TESTHIGH");
    await expect(high).toContainText("85/100");
    await expect(high).toContainText("Liquidity only $500");
    await expect(high).toContainText("Mint authority still live");
    await expect(high).toContainText("Verdict hash");
    await expect(high).toContainText("abcdef0123456789");

    const verify = high.getByRole("link", { name: "Verify on GeckoTerminal" });
    await expect(verify).toHaveAttribute("href", SOURCE_URL);

    const anchor = high.locator(`a[href^="https://explorer.solana.com/tx/${ANCHOR_SIG}"]`);
    await expect(anchor).toBeVisible();
    await expect(anchor).toContainText("5MockSignature11");

    const low = cards.filter({ hasText: "TESTLOW" });
    await expect(low).toContainText("10/100");
    await expect(low).toContainText("Onchain anchoring pending");

    // Decision log renders newest-first with its labels.
    await expect(page.getByRole("heading", { name: "Decision log" })).toBeVisible();
    await expect(body).toContainText("HIGH alert TESTHIGH");
    await expect(body).toContainText("cycle: 10 pools scored, 10 anchored");
    await expect(body).toContainText("first verdict for TESTHIGH: 85/100 HIGH");
    await expect(page.locator("footer")).toContainText("Data by CoinGecko API");
    expect(pageErrors).toEqual([]);
  });

  test("seeded store: APIs return the documented shape, newest decisions first", async ({ request }) => {
    await seedFixtures();

    const verdictsRes = await request.get("/api/verdicts");
    expect(verdictsRes.status()).toBe(200);
    const verdictsBody = await verdictsRes.json();
    expect(verdictsBody.count).toBe(2);
    expect(verdictsBody.verdicts).toHaveLength(2);
    expect(verdictsBody.verdicts[0]).toMatchObject({
      tokenSymbol: "TESTHIGH",
      band: "HIGH",
      score: 85,
      sourceUrl: SOURCE_URL,
      anchorSignature: ANCHOR_SIG,
    });
    expect(verdictsBody.verdicts[0].verdictHash).toMatch(/^[0-9a-f]{64}$/);
    expect(verdictsBody.verdicts[1]).toMatchObject({ tokenSymbol: "TESTLOW", band: "LOW", anchorSignature: null });

    const decisionsRes = await request.get("/api/decisions");
    expect(decisionsRes.status()).toBe(200);
    const decisionsBody = await decisionsRes.json();
    expect(decisionsBody.count).toBe(3);
    expect(decisionsBody.decisions.map((d: { type: string }) => d.type)).toEqual([
      "alert_high",
      "cycle_summary",
      "verdict_new",
    ]);
  });

  test("malformed verdict store: dashboard and APIs degrade to empty, never 500", async ({ page, request }) => {
    const pageErrors = collectPageErrors(page);
    // Valid JSON, wrong shape (e.g. a torn/wrong-writer store file). The
    // loader already survives unparseable JSON by returning []; a non-array
    // document must get the same treatment instead of crashing .map/.length.
    await writeStore({ not: "an array" }, fixtureDecisions.map((d) => JSON.stringify(d)).join("\n") + "\n");

    const verdictsRes = await request.get("/api/verdicts");
    expect(verdictsRes.status()).toBe(200);
    await expect(verdictsRes.json()).resolves.toEqual({ count: 0, verdicts: [] });

    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator("body")).toContainText("No verdicts yet");
    await expect(page.locator("article")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test("wrong-typed verdict fields: dashboard renders placeholders, never 500 (13 Dec audit)", async ({ page, request }) => {
    const pageErrors = collectPageErrors(page);
    // Object entries with wrong-typed fields (numeric addresses/hash/sig,
    // object symbol/score/reason): loadVerdicts keeps objects, so the page
    // must render "—"/"?" placeholders — `.slice` on a number and object
    // React children used to HTTP 500 the whole dashboard.
    await writeStore(
      [
        {
          id: "bad-types-1",
          poolAddress: "PoolAddr3333333333333333333333333333333333",
          tokenSymbol: { evil: "object" },
          tokenAddress: 12345,
          score: { score: "object" },
          band: "HIGH",
          reasons: [{ nested: "object" }, "still readable reason"],
          priceUsd: null,
          liquidityUsd: 500,
          fdvUsd: 1000,
          h24VolumeUsd: 100,
          h24Txns: 3,
          mintAuthority: null,
          freezeAuthority: null,
          topHoldersSharePct: null,
          sourceUrl: "https://www.geckoterminal.com/solana/pools/PoolAddr3333333333333333333333333333333333",
          createdAt: "2026-12-12T02:00:00.000Z",
          verdictHash: 99999,
          anchorSignature: 777,
        },
      ],
      fixtureDecisions.map((d) => JSON.stringify(d)).join("\n") + "\n",
    );

    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator("article")).toHaveCount(1);
    const body = page.locator("body");
    await expect(body).toContainText("still readable reason");
    await expect(body).toContainText("—/100");
    await expect(body).toContainText("Onchain anchoring pending");
    await expect(body).not.toContainText("Verdict hash");

    const verdictsRes = await request.get("/api/verdicts");
    expect(verdictsRes.status()).toBe(200);
    expect(pageErrors).toEqual([]);
  });

  test("prototype-key band/decision types: dashboard renders, never 500 (gate probe 13 Dec)", async ({ page, request }) => {
    const pageErrors = collectPageErrors(page);
    // Reproduced per-key on the production build before the fix: band
    // "__proto__" resolved through Object.prototype in the style lookup,
    // and decision type "__proto__" resolved to a non-string label value
    // — each variant HTTP 500'd the whole dashboard while the APIs
    // stayed 200. Ported from PR #9 (judge-probe review 13 Dec), whose
    // tree this stack supersedes. The card must render with the raw band
    // label, and only the valid decision kept.
    const verdict = { ...fixtureVerdicts()[0], id: "proto-band-1", band: "__proto__" };
    await writeStore(
      [verdict],
      [
        JSON.stringify({ ts: "2026-12-12T03:00:00.000Z", type: "constructor", detail: "ctor junk decision" }),
        JSON.stringify({ ts: "2026-12-12T03:01:00.000Z", type: "__proto__", detail: "proto junk decision" }),
        JSON.stringify({ ts: "2026-12-12T03:02:00.000Z", type: "cycle_summary", detail: "good cycle decision" }),
      ].join("\n") + "\n",
    );

    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator("article")).toHaveCount(1);
    const body = page.locator("body");
    await expect(body).toContainText("__proto__ · 85/100");
    await expect(body).toContainText("good cycle decision");
    await expect(body).not.toContainText("ctor junk decision");
    await expect(body).not.toContainText("proto junk decision");

    const decisionsRes = await request.get("/api/decisions");
    expect(decisionsRes.status()).toBe(200);
    const decisionsBody = await decisionsRes.json();
    expect(decisionsBody.decisions.map((d: { type: string }) => d.type)).toEqual(["cycle_summary"]);
    expect(pageErrors).toEqual([]);
  });
});
