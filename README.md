# LongTail Sentinel

**A 24/7 autonomous watchdog agent for newly-minted Solana tokens.**
Built during the Solana Long Tail Hackathon (1–15 Dec 2026), AI Agents track.

## What it does

New Solana tokens appear every minute — most are noise, some are rugs. Sentinel
watches the new-pool stream, scores each token, and publishes a verdict anyone
can re-verify:

1. **Watch** — polls newly created Solana pools (CoinGecko onchain data;
   Pro onchain endpoints with the claimed Analyst key, keyless GeckoTerminal
   fallback).
2. **Score** — transparent 0–100 rug-risk rubric over live numbers (liquidity,
   FDV, 24h volume/txns, top-holder concentration) **plus Solana RPC checks**
   (mint authority, freeze authority) that no market API can provide.
3. **Act** — publishes a live verdict feed + decision log, and anchors each
   verdict's hash onchain via a Solana memo (devnet in v1 — free, no funds
   moved; mainnet-ready).

Every figure in a verdict links to its CoinGecko source. Nothing is invented.

## Screenshots

Live verdict feed — every verdict links to its CoinGecko source and its
onchain anchor transaction:

![LongTail Sentinel dashboard — live verdict feed](docs/screenshots/dashboard.png)

Decision log — the agent's own audit trail (first verdicts, band changes,
HIGH alerts, anchors):

![LongTail Sentinel decision log](docs/screenshots/decision-log.png)

## Scoring rubric (0–100, higher = riskier)

| Signal | Points | Why |
| --- | --- | --- |
| Liquidity < $1k / < $10k / < $50k | 25 / 15 / 5 | Thin pools are the classic rug setup |
| Mint authority still live | 25 | Supply can still be inflated |
| Freeze authority still live | 20 | Balances can be frozen |
| Top-10 holders > 50% / > 30% | 15 / 8 | Concentrated supply (Pro endpoint) |
| 24h volume > 20× liquidity | 10 | Possible wash trading |
| Pool created < 60 min ago | 5 | Brand new, unverified |

Bands: 0–29 LOW · 30–59 MEDIUM · 60+ HIGH. Missing inputs are stated in the
verdict, never silently scored as zero.

## How CoinGecko API is used

CoinGecko data is the core of the product — every verdict is built from it:

- **New-pool discovery** — the agent polls CoinGecko's onchain new-pools stream
  (GeckoTerminal keyless API as fallback) for freshly created Solana pools.
- **Market data per token** — price, liquidity, FDV, 24h volume and transaction
  counts come from CoinGecko onchain endpoints; every figure in a verdict links
  back to its CoinGecko source so a judge can re-verify it.
- **Holder concentration (Pro)** — with the claimed Analyst key (500k calls,
  500 RPM, free until 31 Dec), the loop reads the Pro onchain top-holders
  endpoint; without the key that input is marked pending, never guessed.
- **Attribution** — every screen showing CoinGecko data carries
  "Data by CoinGecko API".

## How Solana is used

Solana is not a label on this project — the agent acts onchain:

- **Onchain data** — mint authority and freeze authority are checked live for
  every token via Solana RPC (`@solana/web3.js`); these two signals carry
  45 of the 100 risk points and no market API can provide them.
- **Verdict anchoring** — each verdict's hash is anchored onchain as a
  Memo-program transaction on devnet (`SENTINEL v1 <hash> <band> <score>
  <symbol>`), so the verdict is timestamped and auditable; the dashboard links
  every anchored verdict to its devnet explorer transaction. Mainnet-ready:
  the same call works on mainnet with a funded keypair.
- **Autonomous agent loop** — the worker runs on its own schedule (watch mode
  every 5 minutes), decides, publishes and anchors without human input.

## Run it

Requires Node.js 20+ (checked on Node 24). The agent does **not** load `.env`
by itself — `tsx` and `next dev`/`next start` do not read it — so export it
into your shell first (a committed `dotenv` loader is intentionally absent;
see `.env.example`). Without any `.env` at all the agent still runs keyless.

```bash
cp .env.example .env          # optional COINGECKO_API_KEY (Analyst, claimed 5 Dec)
npm install
npm run anchor:keygen         # optional: devnet anchor keypair, written into .env
set -a; . ./.env; set +a      # load .env into the shell (agent requires this)
npm run agent                 # one live scoring cycle; writes data/verdicts.json
npm run agent:watch           # same, every 5 minutes (or: npm run agent -- --watch)
npm run dev                   # dashboard at http://localhost:3000
npm run build && npm start    # production dashboard (npm start serves port 3000)
npm test                      # offline unit tests, 33/33 (scorer, store, decision log, memo anchoring, formatting, GT parsing)
npm run typecheck             # tsc --noEmit
```

Without `COINGECKO_API_KEY` the agent runs on the keyless GeckoTerminal API +
CoinGecko public v3 and marks holder concentration as pending. With the key it
uses the Pro onchain top-holders endpoint.

Notes for judges:

- Runtime data lives in `data/verdicts.json` + `data/decisions.jsonl` (gitignored).
  A fresh clone starts empty — run `npm run agent` once and the dashboard at
  `/` plus `/api/verdicts` and `/api/decisions` populate; both APIs return
  `200 {count:0,...}` before the first cycle.
- GeckoTerminal keyless calls are rate-limited (HTTP 429 seen live 11 Dec);
  a rate-limited pool is skipped and the cycle still completes.
- Every screen showing CoinGecko data carries "Data by CoinGecko API"
  (dashboard header + footer).

## Project status

- 3 Dec: scaffold + keyless data layer + scorer v1 + dashboard skeleton; decision log + unit tests landed early (append-only JSONL audit trail: first verdicts, band changes, HIGH alerts, cycle summaries — shown on the dashboard and at `/api/decisions`)
- 4–5 Dec: agent loop, verdict feed, Solana RPC authority checks; **Analyst key claimed 5 Dec** (500k calls, 500 RPM, free until 31 Dec) — Pro top-holders endpoint live in the loop
- 6–8 Dec: onchain memo anchoring (devnet) — **built 6 Dec, proven live 8 Dec**: new verdicts and band changes are anchored as Memo-program transactions on devnet (`SENTINEL v1 <verdict hash> <band> <score> <symbol>`); **66/66 verdicts anchored, 10/10 in-cycle on the final run**; the anchor keypair is a throwaway devnet-only identity generated with `npm run anchor:keygen` (secret written straight into `.env`, never printed, never committed); the dashboard links each anchored verdict to its devnet explorer transaction. Anchoring uses HTTP-only confirmation polling (no websocket — it breaks through the egress proxy).
- 9 Dec: live cycle 10/10 scored, 10/10 anchored in-cycle (store 76/76); README refreshed; Vercel deploy STALLED — connector token lost team scope, refresh did not restore it; needs Rendi's one-tap re-authorization in the app (repo-only link is acceptable per the rules, so submission is NOT blocked)
- 10 Dec: README gained the rules-required "How CoinGecko API is used" + "How Solana is used" sections; demo script drafted (`DEMO-SCRIPT.md` in the lane folder); live cycle running
- 11 Dec: self-audit per-class review — found and fixed the Pro top-holders endpoint (was calling a non-existent path, so holder concentration had never loaded; correct `/top_holders` endpoint verified live), NaN-input grounding guard, memo symbol truncation; tests 22/22; dashboard screenshots added; Vercel deploy re-tested, still blocked on team re-authorization (repo-only link acceptable per rules)
- 12 Dec: judge-proof audit — dashboard/APIs no longer 500 on a torn, non-array, or null-number verdict store (store validation + null-safe rendering shows "—" for unverifiable figures); watch agent survives an unwritable decision log instead of exiting fatal; `solana_<mint>` fallback prefix stripped so the RPC authority check no longer always-fails on those pools; negative upstream amounts excluded from scoring as unverifiable, never silently scored; tests 33/33
- 13 Dec: demo video (≤3 min), submit-ready freeze; self-audit pass (mandatory) before the 14 Dec submit guard
- 15 Dec 23:59 UTC: submission deadline (Superteam Earn)

## Attribution

Data by CoinGecko API. Scores are a rule-based rubric, not financial advice.
