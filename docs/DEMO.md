# Demo walkthrough (judges, ~5 minutes)

Everything below was exercised end-to-end on a fresh clone of this repo on
12 Dec 2026 (Node 24, no API keys). No step needs a paid service.

## 0. Prerequisites

- Node.js 20+ and npm
- Internet access (the agent calls GeckoTerminal, CoinGecko, and Solana RPC)

## 1. Install and configure

```bash
cp .env.example .env     # all values optional — keyless works (see below)
npm install
```

- `COINGECKO_API_KEY` — optional. With the claimed Analyst key the agent
  reads holder concentration from CoinGecko Pro (`/top_holders`); without
  it that input is marked unavailable in each verdict, never guessed.
- The agent (`tsx`) does **not** load `.env` by itself, so export it before
  running the agent (bash/zsh):

```bash
set -a; . ./.env; set +a
```

(The Next.js dashboard loads `.env` automatically — this export is only
needed for the agent, and for `SENTINEL_*_PATH` overrides to reach it.)

## 2. Optional: devnet anchoring identity

```bash
npm run anchor:keygen    # prints only the public key; secret goes into .env
set -a; . ./.env; set +a # re-export so the agent sees the new keypair
```

This creates a throwaway devnet-only keypair (valueless test SOL). With it,
new verdicts are anchored as Memo-program transactions on devnet. Without
it, anchoring is skipped and logged — verdicts still publish (see step 3).

## 3. Run one live agent cycle

```bash
npm run agent
```

Expected (keyless, paraphrased from a real run):

```
[sentinel] cycle start … (key: keyless)
[sentinel] SOL $… (CoinGecko public v3, sanity check)
[sentinel] 10 new pools
[sentinel] anchor skipped for <SYMBOL>: no ANCHOR_KEYPAIR_BASE64 in .env (run: npm run anchor:keygen)
[sentinel] <SYMBOL> <pool>… score 20 LOW (grounded=false)
[sentinel] cycle done
```

The process exits 0 by itself when the cycle finishes. It writes
`data/verdicts.json` and appends to `data/decisions.jsonl`. With an anchor
keypair you instead see `anchored <SYMBOL> … -> <signature>` lines.

## 4. Open the dashboard and APIs

```bash
npm run dev              # http://localhost:3000
# or production: npm run build && npm start
curl http://localhost:3000/api/verdicts    # {"count":N,"verdicts":[…]}
curl http://localhost:3000/api/decisions   # {"count":N,"decisions":[…]}
```

Before the first cycle, `/` shows an empty state ("run `npm run agent`")
and both APIs return `200` with `count: 0` — empty is a valid state, not
an error.

On a verdict card, check: band + score, the rubric reasons, liquidity/FDV/
volume figures, the **Verify on GeckoTerminal** source link, the verdict
hash, and (only when anchored) the devnet explorer link. Without an anchor
keypair the card reads "Onchain anchoring pending (devnet)" — expected.

## 5. Offline checks

```bash
npm test            # 47/47 offline unit tests
npm run typecheck   # tsc --noEmit
npm run build       # production build
```

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Dashboard empty after `npm run agent` | Agent ran from a different working directory — `data/` paths are relative to where you run it. Re-run from the repo root. |
| Only some pools scored, rest `HTTP 429` | Keyless GeckoTerminal rate limit. The cycle still completes (exit 0). Wait a minute and re-run `npm run agent`, or use `npm run agent:watch` (repeats every 5 minutes). |
| `anchor skipped …` lines, no explorer links | No `ANCHOR_KEYPAIR_BASE64` in the shell environment. Run `npm run anchor:keygen`, then re-export `.env` (step 2). |
| Port 3000 already in use | `npm run dev -- -p 3100` (or any free port), then open that URL. |
| Holder concentration "unavailable" in every verdict | Expected without `COINGECKO_API_KEY`; the verdict says so explicitly (`grounded=false`). With a key, a partial top-holders payload instead reads "Holder concentration partial this cycle (x/y holder rows usable)" — excluded from the score, never shown as a grounded %. |
