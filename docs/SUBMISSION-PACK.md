# LongTail Sentinel — Submission Pack (Superteam Earn)

Copy-ready submission fields, CoinGecko/Solana roles, a verified judge
runbook, honest limitations, and the pre-submit checklist for
**LongTail Sentinel**.

> **Dependency — read first (updated 14 Dec, gate head `99d27bf`).**
> This pack now sits on PR #11 head `99d27bf04016bc8474b7bc6aedbd58908457a8f4`
> (branch `fix/gate-probe-guards-13dec`), whose ancestry already contains
> PR #6 tip `21a7c4e`, PR #8 head `b229449`, and PR #10 head `cc99af6`.
> PR #7 tip `11eb0d9` and PR #9 head `6162988` are **not** ancestors of
> `99d27bf`, but their fixes are present in stronger form in PR #10/#11
> (`parseTopHolders` complete/partial/unavailable classification;
> `Object.hasOwn` dashboard lookups; decision-type whitelist) — see the
> exact merge order in §6: **close #7 and #9 as superseded, do not merge
> them after #11** (merging `6162988` into `99d27bf` conflicts in
> `DEMO-SCRIPT.md`, `README.md`, `app/page.tsx`, `src/lib/decisionlog.ts`,
> `src/lib/geckoterminal.ts`, `tests/geckoterminal.test.ts` and would
> regress the holder parser). The ≤3-minute script is `DEMO-SCRIPT.md`
> (§3 is a pointer, by design). Current-tree verification: §4.6
> (14 Dec cold clone of `99d27bf`: tests 50/50, E2E 6/6).
>
> **Fix addendum (this PR, 13 Dec).** Capy Review's confirmed medium on
> PR #8 — incomplete top-holder totals were treated as grounded
> concentration (`src/lib/geckoterminal.ts:175` pre-fix) — is fixed here:
> `parseTopHolders` now returns a share only for a complete payload, any
> partial payload is `null` + "partial" and the scorer excludes it with
> `grounded=false` (§2.1/§5.5 rewritten; regression tests in
> `tests/geckoterminal.test.ts` + `tests/scorer.test.ts`). §4.4 below
> remains the PR #7-tree historical record (41/41); §4.5 records this
> fix branch's verification (47/47, E2E 5/5). Gate addendum (13 Dec):
> >10-row payloads are partial, prototype-key stored types render
> safely, signature-only writes keep feed position (50/50, E2E 6/6 on
> this branch). Line citations in §2/§5
> refer to this fix branch's tree.

- **Verified:** 13 Dec 2026 on the PR #7 tree above, Ubuntu 24.04 VM,
  Node `v24.22.3`, npm `11.19.1`. Exact commands/results: §4.4 (PR #7
  tree) and §4.5 (this fix branch, same machine/tool versions).
- **Submission closes:** 15 Dec 2026, 23:59 UTC (Superteam Earn).
- **Track / event (per `README.md`):** Solana Long Tail Hackathon,
  AI Agents track, 1–15 Dec 2026.

---

## 1. Submission-form fields (copy-ready)

**Project name:** LongTail Sentinel

**One-line pitch:** A 24/7 autonomous watchdog that scores newly created
Solana pools for rug risk from CoinGecko/GeckoTerminal market data plus live
Solana mint/freeze-authority checks, and optionally timestamps each verdict
hash on Solana devnet.

**Short description (446 / 500 characters — paste as-is):**

> LongTail Sentinel polls newly created Solana pools via the keyless GeckoTerminal (CoinGecko) API, enriches each with price, liquidity, FDV and 24h activity, checks mint and freeze authority live via Solana RPC, and applies a transparent 0–100 rug-risk rubric (LOW <30, MEDIUM 30–59, HIGH 60+). Verdicts publish to a dashboard and JSON APIs with reasons, source links and a SHA-256 hash, optionally anchored in a Solana Memo transaction on devnet.

**Repo:** https://github.com/Klowor2002/longtail-sentinel

**Live app / demo link:** none hosted in this tree — submit the public repo
plus the demo video (script: `DEMO-SCRIPT.md`, §3). There is no
`vercel.json` or `.vercel` config in this tree, and `README.md`'s status
notes record the Vercel deploy as stalled pending the owner's connector
re-authorization (9–11 Dec entries). Do not substitute an invented hosted
URL; judges run the app locally via §4 (keyless path needs no account and
no key).

**Team / X (Twitter) handles — owner-supplied only:**

- Lead X handle: `@<owner-to-supply>`
- Teammate X handle(s), if any: `@<owner-to-supply-or-delete-this-line>`

These are deliberate placeholders. Replace them with the team's real
handles before submitting; never submit the angle-bracket placeholders,
and do not let anyone invent handles on the team's behalf.

---

## 2. Role of the CoinGecko API, and how Solana is used

Citations are to this fix branch's tree (PR #8 head `b229449` plus the
holder-grounding fix; unchanged files keep their PR #7-tree lines).
CoinGecko appears in three distinct roles — keep them separate in
submission wording:

### 2.1 CoinGecko API — the market-data core

1. **New-pool discovery + per-token market data (keyless GeckoTerminal).**
   GeckoTerminal is CoinGecko's onchain explorer product; the code calls
   it directly with no API key.
   - `fetchNewSolanaPools` (`src/lib/geckoterminal.ts:55`) GETs
     `/networks/solana/new_pools?page=1` on the GeckoTerminal v2 base
     (`src/lib/geckoterminal.ts:6`). The agent requests 10 pools per cycle
     (`agent/run.ts:202`, inside `runCycle`).
   - `fetchPoolDetail` (`src/lib/geckoterminal.ts:118`) GETs pool detail
     with `include=base_token` and resolves the base-token mint via
     `extractBaseTokenAddress` (`src/lib/geckoterminal.ts:106`). Called
     per pool at `agent/run.ts:49` (`processPool`).
   - Mapped fields used downstream: price, reserve/liquidity USD, FDV,
     24h volume, 24h buy+sell count (`src/lib/geckoterminal.ts:80-85`,
     `:142-146`). Every verdict keeps a GeckoTerminal `sourceUrl`
     (`src/lib/geckoterminal.ts:147`), rendered as “Verify on
     GeckoTerminal” (`app/page.tsx` verdict card).
2. **SOL price sanity check (keyless CoinGecko public v3).**
   `fetchSolPriceUsd` (`src/lib/geckoterminal.ts:245`) GETs the public v3
   simple-price endpoint on `https://api.coingecko.com/api/v3`
   (`src/lib/geckoterminal.ts:7`); logged once per cycle
   (`agent/run.ts:197`). Failure returns `null`, never fails a cycle.
3. **Holder concentration (CoinGecko Pro, optional Analyst key).**
   `fetchTopHoldersPro` (`src/lib/geckoterminal.ts:218`) GETs
   `/onchain/networks/solana/tokens/<mint>/top_holders?holders=10` on the
   Pro base (`src/lib/geckoterminal.ts:8`) with the `x-cg-pro-api-key`
   header (`src/lib/geckoterminal.ts:231`). `parseTopHolders`
   (`src/lib/geckoterminal.ts:188-207`; `parseTopHoldersShare` wrapper
   `:211-213`) returns a share **only when the payload is complete**:
   every returned row must carry a usable percentage (finite number or
   numeric string in [0, 100] — booleans/objects/null/garbage/negatives
   are never coerced), at most the 10 requested rows may be summed, and
   the rows must not total over 100%. Any unusable row, more rows than
   requested, or an over-100 total makes the payload **partial**:
   share `null`, status `"partial"`, and the scorer excludes it with
   `grounded=false` and a “Holder concentration partial this cycle
   (x/y holder rows usable)” reason (`src/lib/scorer.ts:97-105`) —
   incomplete data is never presented as grounded concentration.
   Absent/non-array/empty payloads are “unavailable” (`null`) and never
   throw or manufacture a grounded 0% (genuine `0` rows are complete
   data; see §5.5 for the one residual indistinguishability). Runs only
   when a Pro key is configured (`agent/run.ts:61-72`); best-effort with
   one retry, immediate “unavailable” on HTTP 404 (`:229-241`).

Attribution where CoinGecko data appears: header `Data by CoinGecko API`
(`app/page.tsx:73`) and footer (`app/page.tsx:243`).

Precision note: a comment at `src/lib/geckoterminal.ts:2-3` mentions other
Pro capabilities (token info, megafilter). Only `top_holders` is
implemented and called in this tree; do not claim the others.

### 2.2 Solana — authority checks, scoring input, verdict anchoring

1. **Live mint/freeze authority checks (RPC reads).**
   `checkMintAuthorities` (`src/lib/solana.ts:18`) uses `@solana/web3.js`
   `Connection.getAccountInfo` on the token mint (endpoint configurable
   via `SOLANA_RPC_URL`, `agent/run.ts:33`), decoding the SPL mint layout:
   mint authority at bytes 0/4, freeze authority at bytes 46/50
   (`src/lib/solana.ts:38-43`), under a 120 s timeout
   (`src/lib/solana.ts:25-30`). Called per pool (`agent/run.ts:57`); RPC
   failure marks that verdict `grounded=false` instead of fabricating
   authorities (`src/lib/scorer.ts:86-89`). Weight: live mint authority
   +25, live freeze authority +20 — 45 of 100 points
   (`src/lib/scorer.ts:73-82`).
2. **Transparent rule-based scoring.** `scoreToken`
   (`src/lib/scorer.ts:27`): liquidity tiers (+25/+15/+5,
   `src/lib/scorer.ts:60-68`), authorities above, holder concentration
   (+15/+8 only when a complete Pro payload exists, `:106-112`; partial
   payloads are excluded + ungrounded, `:97-105`), wash-volume smell
   (+10, `:120-124`), pool age <60 min (+5, `:129-131`); bands LOW 0–29 /
   MEDIUM 30–59 / HIGH 60+ (`:134`). Non-finite/negative/over-100 inputs
   are excluded and flagged ungrounded (`:42-57`). No LLM, no
   trading/swapping anywhere in the code.
3. **Onchain verdict anchoring (devnet Memo, optional).**
   `verdictHash` (`src/lib/store.ts:44-59`) is a content-only SHA-256
   (pool/token/score/price/liquidity/FDV — processing time deliberately
   excluded). `planAnchor` (`src/lib/store.ts:74-79`) decides per verdict:
   unchanged hash + already anchored → keep the previous signature, no
   transaction; new/changed/unanchored → anchor. The agent applies the
   plan at `agent/run.ts:100-102` and anchors when required
   (`agent/run.ts:144-184`). `anchorVerdict` (`src/lib/memo.ts:109`)
   sends via `sendRawTransaction` + `getSignatureStatuses` HTTP polling
   (`src/lib/memo.ts:119-122`, 90 s deadline at `:120`) — deliberately not
   the websocket confirmer (rationale `src/lib/memo.ts` comment above
   `:109`). Memo payload: `SENTINEL v1 <hash> <BAND> <score> <symbol>`
   (`anchorMemoText`, `src/lib/memo.ts:34-45`, hardened against
   non-string symbol/hash; `buildAnchorInstruction`, `:48-56`). Keypair:
   throwaway devnet-only identity from `npm run anchor:keygen`
   (`scripts/keygen.ts`), loaded via `loadAnchorKeypair`
   (`src/lib/memo.ts:59`), topped up by `ensureAnchorFunds` (`:70` from
   the devnet faucet); anchoring endpoint defaults to devnet
   (`DEVNET_RPC_URL`, `src/lib/memo.ts:20`, overridable via
   `ANCHOR_RPC_URL`, `agent/run.ts:152`). Without a keypair, verdicts
   still publish, anchoring logs as skipped, and cards show “Onchain
   anchoring pending (devnet)” (`app/page.tsx:178`). Copy is honest about
   this conditionality: header “timestamps verdict hashes with Solana
   devnet memos (when an anchor keypair is configured)” (`app/page.tsx:58-59`)
   and metadata (`app/layout.tsx:6`).
4. **Autonomous loop + auditable outputs.** `runCycle`/`guardedCycle`/
   `main` (`agent/run.ts:194`, `:230`, `:243`) enrich pools 3-at-a-time;
   `--watch` repeats every 5 minutes. Verdicts persist atomically
   (`src/lib/store.ts:97-105` save, `:112-126` upsert — refreshed pools
   move to the front of the feed, `:119-121`) and the decision log
   (`src/lib/decisionlog.ts:38`) records first verdicts, band changes,
   HIGH alerts, and anchors. Dashboard (`app/page.tsx:35`) and APIs
   (`app/api/verdicts/route.ts`, `app/api/decisions/route.ts`) re-read the
   store per request; wrong-typed stored fields render placeholders via
   the guards at `app/page.tsx:27-43` instead of 500ing, and
   prototype-key band/decision types (`__proto__`/`constructor`/
   `toString`) are likewise neutralised (`Object.hasOwn` lookups in
   `app/page.tsx`, decision-type whitelist in
   `src/lib/decisionlog.ts`) — reproduced as dashboard HTTP 500s
   pre-fix (gate probe, 13 Dec).

---

## 3. Demo video — use `DEMO-SCRIPT.md` (not duplicated here)

The timed ≤3-minute voice-over/screen script already lives at
**`DEMO-SCRIPT.md`** (repo root, added by PR #7), including its own
live-API fallbacks. Film from that file directly — this pack
intentionally does not copy or paraphrase it. The only recording inputs
this pack adds are the verified baseline numbers in §4.4 (PR #7 tree:
41/41 tests, E2E 5/5) and §4.5 (this fix branch: 47/47 tests,
E2E 5/5, keyless cycle shape); if you record after further merges, read
the actual counts off screen instead of voicing stale ones.

---

## 4. Judge runbook (verified in-machine on the PR #7 tree; fix-branch re-verification in §4.5)

Environment variable **names only** — no secret values in this pack.
Copy `.env.example` to `.env` for overrides; no `.env` at all also runs
(keyless).

### 4.1 Prerequisites

- Node.js 20+ and npm; git; internet for the live agent cycle.
  (Unit tests/typecheck/build/Playwright run locally after install.)
- Verified on: Node `v24.22.3`, npm `11.19.1`, Ubuntu 24.04 VM.

### 4.2 Steps

```bash
# 1. Clone, then check out the merged tree (after §6 merge step 1-2 the
#    default branch contains PR #6/#7; before that, see dependency note)
git clone https://github.com/Klowor2002/longtail-sentinel.git
cd longtail-sentinel

# 2. Install (verified command)
npm ci

# 3. Environment (names only; every variable is optional)
cp .env.example .env
#    COINGECKO_API_KEY        optional CoinGecko Pro (Analyst) key; without
#                               it holder concentration is marked unavailable
#    SOLANA_RPC_URL           optional RPC override for authority checks
#    ANCHOR_RPC_URL           optional RPC override for memo anchoring
#    ANCHOR_KEYPAIR_BASE64    optional devnet-only anchor keypair secret
#                               (generate in step 3b; never commit .env)
#    SENTINEL_STORE_PATH      optional verdict-store path override (tests)
#    SENTINEL_DECISIONS_PATH  optional decision-log path override (tests)
#    PLAYWRIGHT_PORT          optional Playwright web-server port (tests)
set -a; . ./.env; set +a    # REQUIRED for the agent only: tsx does not load
                            # .env itself, so an unexported key silently
                            # runs keyless. The Next.js dashboard loads
                            # .env automatically; it needs no export.

# 3b. Optional devnet anchor identity (prints only the public key; secret
#     written to .env mode 600, never printed)
npm run anchor:keygen
set -a; . ./.env; set +a    # re-export so the agent sees the new keypair

# 4. One live agent cycle (keyless unless a Pro key was exported)
npm run agent               # writes data/verdicts.json + data/decisions.jsonl
npm run agent:watch         # optional: same cycle every 5 min, Ctrl-C stops

# 5. Dashboard + APIs (run from repo root; data/ paths are cwd-relative)
npm run dev                 # http://localhost:3000
# Production equivalent (verified form in §4.4):
npm run build && npm start  # port 3000 by default
curl http://localhost:3000/api/verdicts    # {"count":N,"verdicts":[…]}
curl http://localhost:3000/api/decisions   # {"count":N,"decisions":[…]}
```

Before the first cycle, `/` shows the empty state and both APIs return
HTTP 200 with `count: 0` — empty is valid, not an error (Playwright
§4.4 row 7). Fresh clones start with no `data/` (gitignored runtime data).

```bash
# 6. Tests and checks
npm test                    # offline unit tests: 50/50 on the PR #11 gate tree (47/47 was PR #10, 41/41 the PR #7 baseline, §4.4–§4.6)
npm run typecheck           # tsc --noEmit
npm run build               # production build
npm run test:e2e:install    # one time: Playwright Chromium
npm run test:e2e            # prod build + seeded-store browser smoke: 6/6 on the PR #11 gate tree
```

Troubleshooting (full table in `docs/DEMO.md`): keyless HTTP 429 ⇒ subset
scored, cycle still exits 0 — wait and re-run or use watch mode;
`anchor skipped …` ⇒ no keypair exported (step 3b), expected keyless;
holder “unavailable” on every card ⇒ no Pro key exported, expected;
empty dashboard after agent ⇒ re-run agent from the repo root;
port busy ⇒ `npm run dev -- -p 3100`.

### 4.3 Expected first-cycle output (shape)

Keyless, from the verified run below (symbols/scores/SOL price will
differ; the cycle always requests 10 pools):

```
[sentinel] cycle start … (key: keyless)
[sentinel] SOL $… (CoinGecko public v3, sanity check)
[sentinel] 10 new pools
[sentinel] anchor skipped for <SYMBOL>: no ANCHOR_KEYPAIR_BASE64 in .env (run: npm run anchor:keygen)
[sentinel] <SYMBOL> <pool>… score <n> <BAND> (grounded=false)
[sentinel] cycle done
```

One-shot exits 0 by itself (`agent/run.ts:265`). With a keypair, eligible
verdicts instead log `anchored <SYMBOL> … -> <signature>`; a failed
anchor keeps the verdict and logs `anchor_failed` (`agent/run.ts:176-182`).

### 4.4 Verification record — exact results, 13 Dec 2026 (PR #7 tree `190c79b`)

No `.env` and no Sentinel/CoinGecko/anchor env vars set unless stated:

| # | Command (repo root unless stated) | Exact result |
| --- | --- | --- |
| 1 | Checkout PR #7 head `190c79b…` (cloned repo, fetched `audit/final-judge-readiness-13dec`) | exit 0; `DEMO-SCRIPT.md` present; no `vercel.json`/`.vercel` |
| 2 | `npm ci` | exit 0; npm audit summary `6 vulnerabilities (5 moderate, 1 high)`; install-scripts coverage warning for 3 packages (`bufferutil`, `esbuild`, `utf-8-validate`) — all commands below still exit 0 in this machine; no audit-fix applied |
| 3 | `npm test` | exit 0; `tests 41 / pass 41 / fail 0` (`duration_ms 7140.41`) |
| 4 | `npm run typecheck` | exit 0; no output |
| 5 | `npm run build` | exit 0; Next.js 15.5.29 compiled in 1332 ms; routes `/`, `/api/decisions`, `/api/verdicts` |
| 6 | `npm run test:e2e:install` (same machine/lockfile earlier, browser cached) then, on this tree, `npm run test:e2e` | install exit 0; E2E exit 0 — `5 passed` in 13.4 s (empty state, seeded cards/APIs, malformed store, wrong-typed fields at `e2e/smoke.spec.ts:222`) |
| 7 | `npm run agent` (keyless, no `.env`, `data/` removed first) | exit 0, ~1.3 s wall; start `2026-12-13T14:34:55.711Z (key: keyless)`; `SOL $57.44`; `10 new pools`; **5 scored** (LARED 20 LOW, SPLASH 30 MEDIUM, EVIL 20 LOW, Fox 20 LOW, LMAO 20 LOW), **5 skipped** `GeckoTerminal pool HTTP 429`; 5× `anchor skipped`; all `grounded=false` (holder reason stated); `data/verdicts.json` = 5, `data/decisions.jsonl` = 6 ending `cycle complete: 10 pools seen, 5 scored, 5 skipped, 0 new HIGH alerts` |
| 8 | `npm run build` + `npm run start -- -p 3199 -H 127.0.0.1`, then `curl` | `GET /` HTTP 200 with verdict cards, decision log, “timestamps verdict hashes”, anchoring-pending lines; `GET /api/verdicts` → `count: 5`; `GET /api/decisions` → `count: 6` newest-first |
| 9 | `npm run anchor:keygen` | exit 0; printed only the pubkey line + “stored in .env” line; `.env` mode `-rw-------`; verification `.env` deleted immediately after — no secret in repo or pack |

Not re-verified in this session: live Pro-key holder fetch (needs owner's
key) and a live devnet anchor transaction (needs exported keypair +
faucet; unit tests cover anchoring against a mocked connection, and
`README.md` records live devnet anchoring proven 8 Dec). Watch mode was
not soak-tested — only the identical one-shot cycle path was run.

### 4.5 Verification addendum — holder-grounding fix branch, 13 Dec 2026

Base: PR #8 head `b229449` (submission-pack tree) + the partial-holder
fix in this PR. Same machine/tool versions as §4.4 (Node `v24.22.3`,
npm `11.19.1`, Ubuntu 24.04). Baseline on `b229449` before the fix:
`npm test` 41/41, typecheck clean (matches §4.4). Bug reproduced
pre-fix: a 1-of-10-usable holder payload parsed to `5`, and the scorer
returned `LOW, grounded=true, score 0` with no holder reason; boolean
`true` coerced to 1%, `[-5, 10]` summed to a grounded `5`, and
`[60, 60]` returned `120`.

| # | Command (repo root unless stated) | Exact result |
| --- | --- | --- |
| 1 | `npm ci` (on `b229449`, lockfile unchanged by the fix) | exit 0; same audit/install-scripts warnings as §4.4 row 2 |
| 2 | `npm test` (fix branch) | exit 0; `tests 47 / pass 47 / fail 0` (`duration_ms 7106.42`) — includes 6 new/updated partial-holder regression tests |
| 3 | `npm run typecheck` | exit 0; no output |
| 4 | `npm run build` | exit 0; Next.js 15.5.29, compiled successfully in 3.2 s; routes `/`, `/api/decisions`, `/api/verdicts` |
| 5 | `npm run test:e2e:install` then `npm run test:e2e` | install exit 0 (Chromium headless shell downloaded); E2E exit 0 — `5 passed` in 13.7 s |
| 6 | `npm run agent` (keyless: `COINGECKO_API_KEY`/`ANCHOR_KEYPAIR_BASE64`/`SOLANA_RPC_URL`/`ANCHOR_RPC_URL` unset, `data/` removed first) | exit 0; start `2026-12-13T14:59:00.023Z (key: keyless)`; `SOL $57.65`; `10 new pools`; **5 scored** (DERP 30 MEDIUM, MemeCode 10 LOW, punch 20 LOW, Starboss 10 LOW, Tariffless 20 LOW), **5 skipped** `GeckoTerminal pool HTTP 429`; 5× `anchor skipped`; every verdict `topHoldersSharePct: null` with “Holder concentration unavailable…” and `grounded=false`; `data/verdicts.json` = 5, `data/decisions.jsonl` = 6 |
| 7 | Cold-clone walk (fresh clone of this fix branch's code, no `node_modules`/`data`/`.env`; this row's text was the only change after the walk) | `npm ci` exit 0 (same audit/install-scripts warnings, non-blocking); `npm test` 47/47 (`duration_ms 7269.16`); typecheck exit 0; `npm run build` exit 0; `npm run test:e2e:install` exit 0 (browser already in the machine-global Playwright cache from row 5's fresh download, so the cold dir itself did not re-download it); `npm run test:e2e` `5 passed` in 14.5 s; prod server on `:3199` before any cycle: `GET /` 200 “No verdicts yet”, `/api/verdicts` + `/api/decisions` `count: 0`; keyless `npm run agent` exit 0 (start `2026-12-13T15:02:45.731Z`, `SOL $57.64`, 10 pools, **5 scored** WEIRDCAT/PUNCH/BROOKS×2/DOG all LOW, **5 skipped** HTTP 429, all `topHoldersSharePct: null`); prod server after: `/api/verdicts` count 5, `/api/decisions` count 6 (`cycle complete: 10 pools seen, 5 scored, 5 skipped, 0 new HIGH alerts`) |

Not re-verified in §4.5 either: live Pro-key holder fetch (no key in
this environment — the partial/complete classification is covered by
offline parser + scorer regression tests) and a live devnet anchor
transaction. Watch mode not soak-tested.

### 4.6 Verification addendum — PR #11 gate head `99d27bf`, 14 Dec 2026

Independent cold clone of `99d27bf04016bc8474b7bc6aedbd58908457a8f4`
(fresh `git clone` from GitHub, detached checkout, no `node_modules` /
`data/` / `.env`); Node `v24.22.3`, npm `11.19.1`, Ubuntu 24.04.

| # | Command | Exact result |
| --- | --- | --- |
| 1 | `npm ci` | exit 0; audit `6 vulnerabilities (5 moderate, 1 high)`; install-scripts warnings for `bufferutil`/`esbuild`/`utf-8-validate` (non-blocking, same as §4.4) |
| 2 | `npm test` | exit 0; `tests 50 / pass 50 / fail 0` (`duration_ms 6522.87`) |
| 3 | `npm run typecheck` | exit 0; no output |
| 4 | `npm run build` | exit 0; routes `/`, `/api/decisions`, `/api/verdicts` |
| 5 | `npx playwright install chromium` then `npm run test:e2e` | install exit 0 (Chromium headless shell 131.1 MiB); E2E exit 0 — `6 passed` in 13.6 s (incl. prototype-key dashboard test, `e2e/smoke.spec.ts:269`) |
| 6 | README literal walk: `cp .env.example .env`, `set -a; . ./.env; set +a`, `npm run agent` (keyless) | exit 0; `SOL $57.7`; `10 new pools`; **5 scored** (GCAT/happy ny/LATTICE13/GTA6 Coin 20 LOW, DWTA 30 MEDIUM), **5 skipped** `GeckoTerminal pool HTTP 429`; 5× `anchor skipped`; every verdict `topHoldersSharePct: null`, reasons state holder-unavailable + `grounded=false` shape; scratch `.env`/`data/` deleted after |
| 7 | `npm start -- -p 3199 -H 127.0.0.1`, then `curl` | `GET /` HTTP 200, “Data by CoinGecko API” present (header+footer); `GET /api/verdicts` → `count: 5`; `GET /api/decisions` → `count: 6`, newest-first (`cycle_summary` first) |

Secret scan on this tree (14 Dec): no API-key/secret/private-key patterns
in tracked files or in the `4c4c0ea..99d27bf` added lines beyond env-var
*names* and `.env.example`; only tracked env file is `.env.example`.
Env-var docs vs code: every `process.env.*` app variable
(`COINGECKO_API_KEY`, `SOLANA_RPC_URL`, `ANCHOR_RPC_URL`,
`ANCHOR_KEYPAIR_BASE64`, `SENTINEL_STORE_PATH`, `SENTINEL_DECISIONS_PATH`)
is documented in `.env.example`/`README.md`/§4.2 with matching defaults
(mainnet-beta RPC, devnet anchor RPC); `PLAYWRIGHT_PORT`/`CI` are
test-harness-only and documented in §4.2.
Not re-verified here either: live Pro-key holder fetch, live devnet
anchor transaction, watch-mode soak (§4.4/§4.5 caveats stand).

---

## 5. Known limitations (honest, this fix branch's tree)

1. **Holder concentration needs the CoinGecko Pro key.** Without it,
   every verdict's holder signal is excluded, the card states
   “Holder concentration unavailable…”, and `grounded=false`
   (`src/lib/scorer.ts:114-116`). With a key but a partial payload, the
   signal is likewise excluded and the card states “Holder
   concentration partial this cycle (x/y holder rows usable)”
   (`src/lib/scorer.ts:97-105`). A keyless LOW is not proof of safety.
2. **Keyless GeckoTerminal rate limits + long timeouts.** Live keyless
   runs hit HTTP 429 (13 Dec: 5/10 pools skipped, cycle still exit 0).
   Timeouts are 120 s fetch (`src/lib/geckoterminal.ts:44`), 120 s RPC
   (`src/lib/solana.ts:28`), 90 s anchor confirmation
   (`src/lib/memo.ts:120`) — slow networks mean multi-minute cycles; a
   hung pool aborts as skipped rather than stalling forever.
3. **Anchoring is optional, devnet-default, best-effort.** No keypair ⇒
   skipped/pending. With one, faucet/RPC failures keep the verdict, log
   `anchor_failed`, and retry next cycle. `planAnchor` trade-off on this
   tree: any figure move (even within a band) changes the content hash
   and re-anchors so the memo always matches the card — cheap on devnet
   faucet SOL, but it does spend a transaction per changed verdict.
   Legacy pre-13-Dec stored verdicts (old hash formula incl. timestamp)
   re-anchor once on their next cycle. This session verified the skip
   path live; the anchor path only via mocked unit tests (see §4.4/§4.5).
4. **The rubric is a fixed heuristic, not a guarantee.** Only liquidity
   tiers, mint/freeze authority, optional complete top-10 share, a crude
   volume >20× liquidity wash check, and pool age are scored
   (`src/lib/scorer.ts:59-134`). No metadata/update authority, LP
   lock/burn, or beyond-top-10 insider checks. Missing inputs are
   excluded (score can drop) with `grounded=false` stated — read the
   reasons, not just the band. Not financial advice. Pool age compares
   GeckoTerminal `pool_created_at` to the local clock (skew shifts the
   5-point age signal).
5. **Partial Pro payloads are excluded, never grounded (fixed here).**
   Capy Review's confirmed medium on PR #8 was that
   `parseTopHoldersShare` (`src/lib/geckoterminal.ts:175` pre-fix)
   summed the usable rows of a mixed payload and the scorer presented
   the partial total as grounded concentration. Now `parseTopHolders`
   (`src/lib/geckoterminal.ts:188-207`) yields a share only when *every*
   returned row is usable, at most the 10 requested rows are present,
   and the total is ≤100%; any missing/garbage/boolean/negative/
   over-100 row, more than the 10 requested rows, or an over-100
   total — is
   `"partial"` with a `null` share, and the scorer excludes it with
   `grounded=false` (`src/lib/scorer.ts:97-105`), even if a caller
   passes a number alongside the partial status. Regression tests:
   `tests/geckoterminal.test.ts` (1/10 and 9/10 usable, coercion cases,
   11-row over-request)
   and `tests/scorer.test.ts` (partial excluded + labelled). One
   residual indistinguishability remains, narrower than the old caveat:
   completeness is judged over the rows the API returned, and the
   parsed shape carries no total-holder count — an all-usable payload
   shorter than 10 rows cannot be distinguished client-side from a
   token that genuinely has fewer than 10 holders. A transport-
   truncated body fails JSON parsing and degrades to “unavailable”.
6. **Single-machine file store.** JSON verdicts (capped at 500,
   `src/lib/store.ts:121`) + JSONL decisions under the working
   directory; in-process mutex only (`src/lib/store.ts:42`), so run one
   agent per store from the repo root. Atomic saves, but no database,
   auth, or multi-host deployment, and no supervisor config — “24/7”
   lasts only as long as the operator keeps the watch process/host up.
7. **No hosted deployment in this tree.** No Vercel config; production
   verification is local `next build`/`next start` only (§4.4 row 8).
   Live-link status is in the README (stalled pending owner connector
   re-authorization) — the submission link is therefore repo + video.
8. **Env footguns (mitigated, still present).** The agent still needs
   `.env` exported (§4.2) — forgetting means silently keyless. On this
   tree `.gitignore` now ignores `.env` and `.env.*` except
   `.env.example`, and keygen writes mode `600`; still never commit any
   real `.env*`, and never show the anchor secret on video.
9. **Test coverage boundaries.** Unit tests are offline (Solana/Gecko
   mocked, including HTTP-polling anchor confirmation); Playwright uses
   seeded throwaway fixtures including a wrong-typed-fields case
   (`e2e/smoke.spec.ts:222`). No test in §4.4/§4.5 exercised the real
   Pro endpoint or a real devnet transaction (the partial-holder fix
   is covered by offline parser/scorer regression tests), and watch
   mode got no soak run. Live behaviour depends on third-party APIs
   (429s, faucet/RPC availability) outside the repo's control.
10. **Dependency audit snapshot.** `npm ci` (13 Dec, this machine)
    reported `6 vulnerabilities (5 moderate, 1 high)`; no audit-fix was
    applied to avoid lockfile churn before the deadline. Versions
    resolve from the committed lockfile (Next.js 15.5.29 observed under
    `^15.1.0`).

---

## 6. Pre-submit checklist (owner actions, in order)

- [ ] **Exact merge order (14 Dec, verified by ancestry + merge-tree):**
      current `master` is `8aac3b7` (14 Dec pentest fixes, not in any
      open-PR branch), and PR #6 (`21a7c4e`) / PR #7 (`11eb0d9`) currently
      show `CONFLICTING` against it in `agent/run.ts` only. Therefore:
      1. **Merge PR #6 → `master`.** Resolve the `agent/run.ts` conflict
         keeping BOTH sides: the stack's `planAnchor` flow (hash-change
         re-anchoring in `src/lib/store.ts:74-79`, which supersedes
         pentest P-1) AND master's pool dedupe
         (`[...new Map(pools.map(p => [p.poolAddress, p])).values()]`).
         While resolving, also keep/port master's other pentest hunks if
         the resolution would drop them: `encodeURIComponent` on the
         GeckoTerminal pool + Pro top-holders URLs
         (`src/lib/geckoterminal.ts`), the future-`createdAt` unverifiable
         guard + `ageMin >= 0` (`src/lib/scorer.ts` — still missing on the
         `99d27bf` tree: a future-dated pool scores “created 1 min ago”
         today), and never echoing `SOLANA_RPC_URL` in the RPC timeout
         error (`src/lib/solana.ts:28` — still echoes it on `99d27bf`).
      2. **Merge PR #8** (`b229449`, pack on the #7 tree; retargets to
         `master` once #6 lands — `190c79b` is already in #6's line).
      3. **Merge PR #10** (`cc99af6`, holder-grounding fix).
      4. **Merge PR #11** (`99d27bf`, gate-probe fixes).
      5. **Merge this pack-update PR** (stacked on #11's branch).
      6. **Close PR #7 and PR #9 as superseded** (do not merge): #7 tip
         `11eb0d9`'s partial→null fix and #9's holder-bounds +
         prototype-key fixes are contained in stronger form in #10/#11
         (`parseTopHolders` classification, `Object.hasOwn` lookups,
         decision-type whitelist — `README.md:154`); merging `6162988`
         after `99d27bf` conflicts in 6 files and would regress the
         parser. PR #4's tip is already an ancestor of #6/#11.
- [ ] **Re-verify on merged `master`** in a fresh clone: `npm ci`,
      `npm test`, `npm run typecheck`, `npm run build`,
      `npm run test:e2e:install`, `npm run test:e2e`, plus the §6-step-1
      pentest spot-checks (future-dated pool is unverifiable with no
      “brand new” reason; duplicate pools in one cycle score once).
      Expect 50/50 and 6/6 (47/47, 5/5 was PR #10 head per §4.5;
      41/41 was the PR #7 baseline, §4.4); if counts
      differ, update §1/§4 numbers before filming.
- [ ] **Holder-grounding spot-check:** `npm test` includes the
      partial-payload regressions (1/10 and 9/10 usable rows → `null`/
      partial, never grounded). Do not film or claim a Pro holder %
      unless the payload was complete — a keyless recording shows
      “unavailable”, which is the honest expected state.
- [ ] **Record the demo video (≤3:00)** following `DEMO-SCRIPT.md`
      exactly (keyless default; label any screenshot/seeded footage as
      such; keep 429/pending moments honest per the script's fallbacks).
      Trim/verify runtime ≤3:00 before upload.
- [ ] **Fill the Superteam form** from §1: name, pitch, 446-char
      description, repo URL, video link. Attribution “Data by CoinGecko
      API” must be visible in the video/screenshots.
- [ ] **Team X handles (owner-supplied):** replace both
      `@<owner-to-supply…>` placeholders in §1 with the real handles (or
      delete the teammate line if there is no teammate). Never submit a
      placeholder; nobody else should invent these.
- [ ] **Live URL decision:** leave the repo URL unless you (owner)
      complete the Vercel connector re-authorization noted in the README
      and personally verify the hosted dashboard loads — this pack claims
      no hosted URL. (Owner step in the app's settings; not blocking.)
- [ ] **Secrets sweep:** confirm no `.env*` (other than `.env.example`),
      no keypair, and no API key appears in git history, the PR diff, or
      any video frame/terminal history. Keyless recording avoids this.
- [ ] **Deadline buffer:** submit well before **15 Dec 2026, 23:59 UTC**
      and save the submission confirmation/screenshot. “Live cycle
      10/10” claims in any form copy must match what judges reproduce
      keyless (subset scoring under 429 is documented behaviour, §5.2).
