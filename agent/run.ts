// LongTail Sentinel — agent loop.
// One cycle: fetch new Solana pools -> enrich each token -> check onchain
// authorities -> score -> publish verdict -> (later) anchor hash onchain.
// Run once:  npm run agent
// Watch mode (every 5 min): npm run agent -- --watch

import {
  fetchNewSolanaPools,
  fetchPoolDetail,
  fetchTopHoldersPro,
  fetchSolPriceUsd,
} from "../src/lib/geckoterminal";
import { checkMintAuthorities } from "../src/lib/solana";
import { scoreToken } from "../src/lib/scorer";
import { upsertVerdict, verdictHash, type Verdict } from "../src/lib/store";

const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const CG_KEY = process.env.COINGECKO_API_KEY ?? "";
const WATCH = process.argv.includes("--watch");
const CYCLE_MS = 5 * 60 * 1000;

async function runCycle(): Promise<void> {
  const started = new Date().toISOString();
  console.log(`[sentinel] cycle start ${started} (key: ${CG_KEY ? "pro" : "keyless"})`);
  const sol = await fetchSolPriceUsd();
  if (sol) console.log(`[sentinel] SOL $${sol} (CoinGecko public v3, sanity check)`);

  let pools;
  try {
    pools = await fetchNewSolanaPools(10);
  } catch (err) {
    console.error(`[sentinel] new-pools fetch failed: ${(err as Error).message}`);
    return;
  }
  console.log(`[sentinel] ${pools.length} new pools`);

  for (const pool of pools) {
    try {
      const detail = await fetchPoolDetail(pool.poolAddress);
      if (!detail.baseTokenAddress) {
        console.log(`[sentinel] skip ${pool.name}: no base token address`);
        continue;
      }
      let authorities = null;
      try {
        authorities = await checkMintAuthorities(detail.baseTokenAddress, RPC_URL);
      } catch (err) {
        console.log(`[sentinel] RPC check failed for ${detail.baseTokenSymbol}: ${(err as Error).message}`);
      }
      const topHolders =
        CG_KEY && detail.baseTokenAddress
          ? await fetchTopHoldersPro("solana", detail.baseTokenAddress, CG_KEY)
          : null;
      const scored = scoreToken({ pool: detail, authorities, topHoldersSharePct: topHolders });
      const base: Omit<Verdict, "id" | "verdictHash" | "anchorSignature"> = {
        poolAddress: detail.poolAddress,
        tokenSymbol: detail.baseTokenSymbol,
        tokenAddress: detail.baseTokenAddress,
        score: scored.score,
        band: scored.band,
        reasons: scored.reasons,
        priceUsd: detail.priceUsd,
        liquidityUsd: detail.reserveUsd,
        fdvUsd: detail.fdvUsd,
        h24VolumeUsd: detail.h24VolumeUsd,
        h24Txns: detail.h24Txns,
        mintAuthority: authorities?.mintAuthority ?? null,
        freezeAuthority: authorities?.freezeAuthority ?? null,
        topHoldersSharePct: topHolders,
        sourceUrl: detail.sourceUrl,
        createdAt: new Date().toISOString(),
      };
      const v: Verdict = {
        ...base,
        id: `${detail.poolAddress}-${Date.now()}`,
        verdictHash: verdictHash(base),
        anchorSignature: null, // onchain memo anchoring lands 6–8 Dec (devnet)
      };
      await upsertVerdict(v);
      console.log(
        `[sentinel] ${detail.baseTokenSymbol} ${detail.poolAddress.slice(0, 8)}… score ${scored.score} ${scored.band} (grounded=${scored.grounded})`,
      );
    } catch (err) {
      console.error(`[sentinel] pool ${pool.poolAddress} failed: ${(err as Error).message}`);
    }
  }
  console.log(`[sentinel] cycle done`);
}

async function main(): Promise<void> {
  await runCycle();
  if (WATCH) {
    console.log(`[sentinel] watch mode: next cycle in ${CYCLE_MS / 60000} min`);
    setInterval(() => void runCycle(), CYCLE_MS);
  }
}

void main();
