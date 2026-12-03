// Verdict store — JSON file in v1 (SQLite when the feed grows). A verdict is
// the agent's published decision: score + reasons + every source URL, so any
// reader can re-verify each number instead of trusting the agent.

import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export interface Verdict {
  id: string; // poolAddress + cycle timestamp
  poolAddress: string;
  tokenSymbol: string;
  tokenAddress: string;
  score: number;
  band: "LOW" | "MEDIUM" | "HIGH";
  reasons: string[];
  priceUsd: number;
  liquidityUsd: number;
  fdvUsd: number;
  h24VolumeUsd: number;
  h24Txns: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  topHoldersSharePct: number | null;
  sourceUrl: string;
  createdAt: string;
  verdictHash: string; // sha256 of the canonical verdict — anchored onchain
  anchorSignature: string | null; // Solana memo tx signature (devnet in v1)
}

const STORE_PATH =
  process.env.SENTINEL_STORE_PATH ?? path.join(process.cwd(), "data", "verdicts.json");

export function verdictHash(v: Omit<Verdict, "id" | "verdictHash" | "anchorSignature">): string {
  const canonical = JSON.stringify({
    pool: v.poolAddress,
    token: v.tokenAddress,
    score: v.score,
    price: v.priceUsd,
    liq: v.liquidityUsd,
    fdv: v.fdvUsd,
    createdAt: v.createdAt,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function loadVerdicts(): Promise<Verdict[]> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    return JSON.parse(raw) as Verdict[];
  } catch {
    return [];
  }
}

export async function saveVerdicts(verdicts: Verdict[]): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(verdicts, null, 2));
}

export async function findVerdictByPool(poolAddress: string): Promise<Verdict | null> {
  const all = await loadVerdicts();
  return all.find((x) => x.poolAddress === poolAddress) ?? null;
}

export async function upsertVerdict(v: Verdict): Promise<void> {
  const all = await loadVerdicts();
  const idx = all.findIndex((x) => x.poolAddress === v.poolAddress);
  if (idx >= 0) all[idx] = v;
  else all.unshift(v);
  await saveVerdicts(all.slice(0, 500));
}
