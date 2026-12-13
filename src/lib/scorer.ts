// Transparent, rule-based rug-risk rubric. Every input is a fetched number,
// every point is explainable in the verdict — no invented figures, no LLM vibes.
// Score 0–100 (higher = riskier). Bands: 0–29 LOW, 30–59 MEDIUM, 60+ HIGH.

import type { PoolDetail, TopHoldersStatus } from "./geckoterminal";
import type { MintAuthorities } from "./solana";

export interface ScoreInput {
  pool: PoolDetail;
  authorities: MintAuthorities | null; // null = RPC check unavailable (score notes it)
  topHoldersSharePct: number | null; // top-10 share, null until Pro key lands
  /** Completeness of the holder payload. Defaults derive from the share
   * (non-null = complete, null = unavailable) for legacy callers; the agent
   * passes the parser's status so a partial payload is labelled partial. */
  topHoldersStatus?: TopHoldersStatus;
  topHoldersUsableRows?: number;
  topHoldersTotalRows?: number;
}

export interface ScoreBreakdown {
  score: number;
  band: "LOW" | "MEDIUM" | "HIGH";
  reasons: string[];
  grounded: boolean; // false if any scored input was missing/unverifiable
}

export function scoreToken(input: ScoreInput): ScoreBreakdown {
  const { pool, authorities, topHoldersSharePct, topHoldersStatus, topHoldersUsableRows, topHoldersTotalRows } =
    input;
  let score = 0;
  const reasons: string[] = [];
  let grounded = true;

  // 0. Non-finite inputs (audit A-4): Number("garbage") upstream is NaN, and
  // every NaN comparison is false — without this guard a NaN liquidity/volume
  // silently scores 0 while grounded stays true. Name it, never hide it.
  // Judge-proof audit (12 Dec): negative amounts are unverifiable too, and
  // unlike NaN they DO trip the `<` comparisons below — a negative liquidity
  // collected the full 25 pts (reason: "Liquidity only $-5,000") while
  // grounded stayed true, contradicting the "excluded from score" note.
  // Bad inputs are excluded from their branches, not just flagged.
  const reserveBad = !Number.isFinite(pool.reserveUsd) || pool.reserveUsd < 0;
  const volumeBad = !Number.isFinite(pool.h24VolumeUsd) || pool.h24VolumeUsd < 0;
  const holdersBad =
    topHoldersSharePct !== null &&
    (!Number.isFinite(topHoldersSharePct) || topHoldersSharePct < 0 || topHoldersSharePct > 100);
  const badInputs: string[] = [];
  if (reserveBad) badInputs.push("liquidity");
  if (volumeBad) badInputs.push("24h volume");
  if (holdersBad) {
    badInputs.push("holder concentration");
  }
  if (!Number.isFinite(new Date(pool.createdAt).getTime())) badInputs.push("pool creation time");
  if (badInputs.length) {
    grounded = false;
    reasons.push(`Unverifiable input this cycle (${badInputs.join(", ")}) — excluded from score`);
  }

  // 1. Liquidity — thin pools are the classic rug setup (max 25 pts).
  if (!reserveBad && pool.reserveUsd < 1_000) {
    score += 25;
    reasons.push(`Liquidity only $${pool.reserveUsd.toLocaleString()} — below $1k, exit is nearly impossible`);
  } else if (!reserveBad && pool.reserveUsd < 10_000) {
    score += 15;
    reasons.push(`Liquidity $${pool.reserveUsd.toLocaleString()} — thin, under $10k`);
  } else if (!reserveBad && pool.reserveUsd < 50_000) {
    score += 5;
    reasons.push(`Liquidity $${pool.reserveUsd.toLocaleString()} — modest, under $50k`);
  }

  // 2. Mint authority live = supply can be inflated (25 pts).
  if (authorities) {
    if (authorities.mintAuthority) {
      score += 25;
      reasons.push(`Mint authority LIVE (${authorities.mintAuthority.slice(0, 8)}…) — supply can still be minted`);
    } else {
      reasons.push("Mint authority revoked — supply is fixed");
    }
    // 3. Freeze authority live = balances can be frozen (20 pts).
    if (authorities.freezeAuthority) {
      score += 20;
      reasons.push(`Freeze authority LIVE (${authorities.freezeAuthority.slice(0, 8)}…) — balances can be frozen`);
    } else {
      reasons.push("Freeze authority revoked");
    }
  } else {
    grounded = false;
    reasons.push("Onchain authority check unavailable this cycle — score excludes mint/freeze signals");
  }

  // 4. Holder concentration (15 pts) — Pro endpoint; skipped honestly until key lands.
  // Capy Review medium on PR #8 (13 Dec): a partial payload must never be
  // presented as grounded concentration, even if a caller passes a number
  // alongside the partial status — excluded from score, labelled partial.
  const holderStatus: TopHoldersStatus =
    topHoldersStatus ?? (topHoldersSharePct !== null ? "complete" : "unavailable");
  if (holderStatus === "partial") {
    grounded = false;
    const rowsLabel =
      Number.isInteger(topHoldersUsableRows) && Number.isInteger(topHoldersTotalRows)
        ? ` (${topHoldersUsableRows}/${topHoldersTotalRows} holder rows usable)`
        : "";
    reasons.push(
      `Holder concentration partial this cycle${rowsLabel} — excluded from score, not treated as grounded`,
    );
  } else if (topHoldersSharePct !== null && !holdersBad) {
    if (topHoldersSharePct > 50) {
      score += 15;
      reasons.push(`Top-10 holders own ${topHoldersSharePct.toFixed(1)}% — concentrated`);
    } else if (topHoldersSharePct > 30) {
      score += 8;
      reasons.push(`Top-10 holders own ${topHoldersSharePct.toFixed(1)}% — moderately concentrated`);
    }
  } else {
    grounded = false;
    reasons.push("Holder concentration unavailable this cycle (Pro top-holders endpoint; needs CoinGecko Analyst key)");
  }

  // 5. Volume vs liquidity — wash-trading smell (10 pts).
  if (!reserveBad && !volumeBad && pool.reserveUsd > 0 && pool.h24VolumeUsd > pool.reserveUsd * 20) {
    score += 10;
    reasons.push(
      `24h volume $${pool.h24VolumeUsd.toLocaleString()} is >20x liquidity — possible wash trading`,
    );
  }

  // 6. Pool age — minted minutes ago is inherently unverified (5 pts).
  const ageMin = (Date.now() - new Date(pool.createdAt).getTime()) / 60000;
  if (ageMin < 60) {
    score += 5;
    reasons.push(`Pool created ${Math.max(1, Math.round(ageMin))} min ago — brand new, unverified`);
  }

  const band = score >= 60 ? "HIGH" : score >= 30 ? "MEDIUM" : "LOW";
  return { score, band, reasons, grounded };
}
