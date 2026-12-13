# Demo script — LongTail Sentinel (≤ 3 minutes)

Timed voice-over + screen script for the Superteam Earn submission video.
Every on-screen string below is copied from the real UI/code as of 13 Dec
2026 (final judge-readiness pass). Total runtime: **3:00 max** (~290 spoken
words). Record from a fresh clone with **no API keys** — keyless is the
default path the video shows; the Analyst key only adds holder data.

Prereqs on the recording machine: Node 20+, repo cloned, `npm ci` done once
before recording (the install beat is shown, not waited on live).

## Beats

### [0:00–0:20] Hook — the problem, and the empty dashboard

- **Show:** the dashboard at `/` on a fresh clone (no `data/` yet).
- **Say:** "New Solana tokens launch every minute — most are noise, some are
  rugs. LongTail Sentinel is a 24/7 watchdog that scores each new pool for
  rug risk. This fresh clone starts empty — that empty state is valid, not
  an error."
- **On screen:** heading `LongTail Sentinel`, the attribution line
  `Data by CoinGecko API · Solana mainnet authority checks · Built for the
  Solana Long Tail Hackathon, AI Agents track (1–15 Dec 2026)`, and
  `No verdicts yet — the agent runs its first cycle with npm run agent.`

### [0:20–0:50] Proof it runs keyless — install, tests, build

- **Show:** terminal. Run `npm test`, then `npm run typecheck`, then
  `npm run build`.
- **Say:** "No API key anywhere. `npm ci`, then 50 offline tests, typecheck,
  and the production build — all pass keyless."
- **On screen (expected):** `tests 50 / pass 50 / fail 0`; build route table
  with `/`, `/api/verdicts`, `/api/decisions`.

### [0:50–1:25] One live agent cycle

- **Show:** run `npm run agent` (keyless). Let it finish on its own.
- **Say:** "One cycle: it polls freshly created Solana pools from
  GeckoTerminal — CoinGecko's onchain explorer, keyless — cross-checks the
  SOL price on CoinGecko public v3, then for each pool checks mint and
  freeze authority live on Solana RPC. Rate-limited pools are skipped
  honestly and the cycle still exits zero."
- **On screen (expected lines):** `[sentinel] cycle start … (key: keyless)`,
  `[sentinel] SOL $… (CoinGecko public v3, sanity check)`,
  `[sentinel] <SYMBOL> <pool>… score <n> <BAND> (grounded=false)` (holder
  concentration pending without the Analyst key — said out loud, never
  guessed), `[sentinel] cycle done`. If a pool logs `HTTP 429`, leave it in
  the frame — it matches the README troubleshooting note.

### [1:25–2:05] The verdict card — rubric + CoinGecko provenance

- **Show:** `npm run dev`, open `http://localhost:3000`, scroll one card.
- **Say:** "Every verdict is a transparent 0-to-100 rubric: thin liquidity,
  live mint authority, live freeze authority, holder concentration, wash
  volume, brand-new pool. Bands are LOW, MEDIUM, HIGH. Missing inputs are
  stated on the card, never silently scored as zero — and every figure
  links to its GeckoTerminal source so anyone can re-verify it."
- **Point at:** the band pill (`HIGH · 85/100` style), the figures line
  (`Price $… · Liquidity $… · FDV $… · 24h vol $… · … txns`), the reasons
  list, `Verify on GeckoTerminal`, `Verdict hash <16 hex>…`, and the footer
  `Data by CoinGecko API.`

### [2:05–2:35] Solana — authority checks + onchain anchoring

- **Show:** the same card's reasons (`Mint authority revoked — supply is
  fixed` / `… LIVE …`), then the anchor line. Use the anchored screenshot
  (`docs/screenshots/dashboard.png`) or a keygen-configured run for the
  explorer link; a keyless run honestly shows the pending line instead.
- **Say:** "Two signals no market API can provide: mint and freeze authority
  checked live via Solana RPC — 45 of the 100 risk points. Each verdict
  hash can be anchored as a Memo-program transaction on Solana devnet, so the
  dashboard links it to its explorer transaction. Without an anchor
  keypair it reads 'anchoring pending' and retries next cycle — expected,
  not a failure."
- **On screen:** `Anchored onchain:` + `https://explorer.solana.com/tx/…?cluster=devnet`
  (or `Onchain anchoring pending (devnet) — retries each cycle until the
  memo tx confirms`).

### [2:35–2:55] Decision log + APIs

- **Show:** scroll to `Decision log`, then curl both APIs.
- **Say:** "The agent keeps its own audit trail — first verdicts, band
  changes, HIGH alerts, anchors — and the same data is machine-readable:
  `/api/verdicts` and `/api/decisions`, both returning count zero before
  the first cycle instead of erroring."
- **On screen:** labels `NEW VERDICT` / `BAND CHANGE` / `⚠ HIGH ALERT` /
  `CYCLE`; `{"count":N,"verdicts":[…]}` shapes.

### [2:55–3:00] Close

- **Say:** "LongTail Sentinel — CoinGecko data in, Solana authority checks
  and onchain-anchored verdicts out. Built during the Solana Long Tail
  Hackathon, AI Agents track. Repo linked below — clone it, no key needed."
- **Show:** repo page + `docs/screenshots/dashboard.png`. End card:
  `Data by CoinGecko API`.

## Submission-form quick answers (copy-ready)

- **Project name:** LongTail Sentinel
- **Live app/demo:** public repo (this repo) + this video; run `npm ci &&
  npm run agent && npm run dev` keyless — see `docs/DEMO.md` walkthrough.
- **Role of CoinGecko API:** new-pool discovery + per-token price,
  liquidity, FDV, 24h volume/txns via GeckoTerminal (keyless); SOL price
  sanity check via CoinGecko public v3; top-10 holder concentration via
  CoinGecko Pro onchain `/top_holders` when the Analyst key is claimed —
  otherwise marked unavailable. Every screen shows “Data by CoinGecko API”.
- **How Solana is used:** live mint/freeze authority checks via RPC
  (`@solana/web3.js`, 45/100 rubric points) and, when an anchor keypair
  is configured, verdict-hash anchoring as Memo-program transactions on
  devnet, linked from each anchored card.
