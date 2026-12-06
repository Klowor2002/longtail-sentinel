# LongTail Sentinel

**A 24/7 autonomous watchdog agent for newly-minted Solana tokens.**
Built during the Solana Long Tail Hackathon (1–15 Dec 2026), AI Agents track.

## What it does

New Solana tokens appear every minute — most are noise, some are rugs. Sentinel
watches the new-pool stream, scores each token, and publishes a verdict anyone
can re-verify:

1. **Watch** — polls newly created Solana pools (CoinGecko onchain data via
   GeckoTerminal; Pro onchain endpoints once the Analyst key lands).
2. **Score** — transparent 0–100 rug-risk rubric over live numbers (liquidity,
   FDV, 24h volume/txns, top-holder concentration) **plus Solana RPC checks**
   (mint authority, freeze authority) that no market API can provide.
3. **Act** — publishes a live verdict feed + decision log, and anchors each
   verdict's hash onchain via a Solana memo (devnet in v1 — free, no funds
   moved; mainnet-ready).

Every figure in a verdict links to its CoinGecko source. Nothing is invented.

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

## Run it

```bash
cp .env.example .env   # add COINGECKO_API_KEY when the Analyst key arrives
npm install
npm run agent          # one scoring cycle (prints verdicts)
npm run agent -- --watch   # every 5 minutes
npm run dev            # dashboard at http://localhost:3000
npm run agent          # one live scoring cycle (source .env first: set -a; . ./.env; set +a)
npm run anchor:keygen  # generate the devnet-only anchor keypair into .env
npm test               # offline unit tests (scorer rubric, verdict hash, decision log, memo anchoring)
```

Without `COINGECKO_API_KEY` the agent runs on the keyless GeckoTerminal API +
CoinGecko public v3 and marks holder concentration as pending. With the key it
uses the Pro onchain top-holders endpoint.

## Project status

- 3 Dec: scaffold + keyless data layer + scorer v1 + dashboard skeleton; decision log + unit tests landed early (append-only JSONL audit trail: first verdicts, band changes, HIGH alerts, cycle summaries — shown on the dashboard and at `/api/decisions`)
- 4–5 Dec: agent loop, verdict feed, Solana RPC authority checks
- 6–8 Dec: onchain memo anchoring (devnet) — **built 6 Dec, commit b1f4788**: new verdicts and band changes are anchored as Memo-program transactions on devnet (`SENTINEL v1 <verdict hash> <band> <score> <symbol>`); the anchor keypair is a throwaway devnet-only identity generated with `npm run anchor:keygen` (secret written straight into `.env`, never printed, never committed); the dashboard links each anchored verdict to its devnet explorer transaction. Live anchor proof pending a healthy-egress cycle.
- 9–10 Dec: Analyst key (claim deadline 12 Dec), Pro endpoints, Vercel deploy
- 13 Dec: demo video (≤3 min), submit-ready freeze
- 15 Dec 23:59 UTC: submission deadline (Superteam Earn)

## Attribution

Data by CoinGecko API. Scores are a rule-based rubric, not financial advice.
