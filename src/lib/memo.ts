// Onchain verdict anchoring — Solana Memo program (devnet in v1).
// Each anchor is a tiny transaction whose memo carries the verdict's sha256
// hash, band and score. Anyone can re-derive the hash from the public verdict
// in the repo/dashboard and check the memo on the explorer: the verdict is
// timestamped and tamper-evident. Devnet only — no funds moved, fees are
// devnet SOL from the faucet (requestAirdrop). The anchor keypair is a
// throwaway devnet-only identity, stored base64 in .env, never committed.

import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import type { Verdict } from "./store";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export const DEVNET_RPC_URL = "https://api.devnet.solana.com";

/** One airdrop covers thousands of memo txs (fee ~0.000005 SOL each). */
export const ANCHOR_AIRDROP_LAMPORTS = 1_000_000_000; // 1 SOL
export const ANCHOR_MIN_BALANCE_LAMPORTS = 10_000_000; // 0.01 SOL

/**
 * Canonical memo payload. Short by design (legacy tx memo budget ~566 bytes):
 *   SENTINEL v1 <64-hex verdict hash> <BAND> <score> <SYMBOL>
 * The hash already commits to pool, token, score, price, liquidity and FDV
 * (see verdictHash in store.ts; processing time excluded so an unchanged
 * re-score keeps the same hash and its existing anchor) — the memo is the
 * timestamp.
 */
export function anchorMemoText(v: Pick<Verdict, "verdictHash" | "band" | "score" | "tokenSymbol">): string {
  // Audit A-3: a pathological symbol (>400 chars, or containing whitespace)
  // must never overflow the ~566-byte memo budget or break the field layout.
  // The hash is the commitment; the symbol is a human label — truncate it.
  // Final judge-readiness audit (13 Dec): a non-string symbol/hash (legacy
  // or hand-edited verdict records) must degrade to placeholders, never
  // throw on `.replace` — the hash is hex by construction in the agent, but
  // this exported builder must not assume its input came from there.
  const rawSymbol = typeof v.tokenSymbol === "string" ? v.tokenSymbol : "";
  const symbol = rawSymbol.replace(/\s+/g, "_").slice(0, 32) || "?";
  const hash = typeof v.verdictHash === "string" ? v.verdictHash : "";
  return `SENTINEL v1 ${hash} ${v.band} ${v.score} ${symbol}`;
}

export function buildAnchorInstruction(
  v: Pick<Verdict, "verdictHash" | "band" | "score" | "tokenSymbol">,
): TransactionInstruction {
  return new TransactionInstruction({
    keys: [],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(anchorMemoText(v), "utf8"),
  });
}

/** Load the devnet-only anchor keypair from env (base64 secret key). Null when unset. */
export function loadAnchorKeypair(): Keypair | null {
  const b64 = (process.env.ANCHOR_KEYPAIR_BASE64 ?? "").trim();
  if (!b64) return null;
  const secret = Buffer.from(b64, "base64");
  if (secret.length !== 64) {
    throw new Error(`ANCHOR_KEYPAIR_BASE64 must decode to 64 bytes, got ${secret.length}`);
  }
  return Keypair.fromSecretKey(secret);
}

/** Top the anchor wallet up from the devnet faucet when its balance is low. */
export async function ensureAnchorFunds(
  connection: Connection,
  pubkey: PublicKey,
): Promise<{ airdropped: boolean; balanceLamports: number }> {
  const balance = await connection.getBalance(pubkey);
  if (balance >= ANCHOR_MIN_BALANCE_LAMPORTS) {
    return { airdropped: false, balanceLamports: balance };
  }
  const sig = await connection.requestAirdrop(pubkey, ANCHOR_AIRDROP_LAMPORTS);
  // HTTP-ONLY balance poll — never confirmTransaction: that confirms over a
  // websocket subscription, which is broken through this VM's egress proxy
  // (same failure class as the 8 Dec anchor confirmer; audit A-2). The
  // airdrop is done when the balance shows it, whatever the ws channel says.
  const deadline = Date.now() + 60_000;
  for (;;) {
    const after = await connection.getBalance(pubkey);
    if (after >= balance + ANCHOR_AIRDROP_LAMPORTS) {
      return { airdropped: true, balanceLamports: after };
    }
    if (Date.now() > deadline) {
      throw new Error(
        `airdrop did not land after 60s (sig ${sig}, balance ${after} lamports)`,
      );
    }
    await new Promise((r) => setTimeout(r, 2_000));
  }
}

/**
 * Anchor one verdict onchain. Returns the transaction signature.
 * HTTP-ONLY send + poll — never sendAndConfirmTransaction: that confirms
 * over a websocket subscription, which is broken through this VM's egress
 * proxy (wss EPROTO / wrong-version-number). Proven 8 Dec 2026: 8 memo txs
 * landed FINALIZED on devnet while sendAndConfirm reported "block height
 * exceeded" — the txs were fine, the confirmation channel was blind.
 * Polling getSignatureStatuses over plain HTTPS sees them land.
 * Throws on RPC failure — callers must treat a failed anchor as a skipped
 * anchor (log it, keep the verdict), never as a failed cycle.
 */
export async function anchorVerdict(
  connection: Connection,
  payer: Keypair,
  v: Pick<Verdict, "verdictHash" | "band" | "score" | "tokenSymbol">,
): Promise<string> {
  const tx = new Transaction().add(buildAnchorInstruction(v));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = payer.publicKey;
  tx.sign(payer);
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const deadline = Date.now() + 90_000;
  for (;;) {
    const [st] = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true })).value;
    if (st?.err) {
      throw new Error(`anchor tx failed onchain: ${JSON.stringify(st.err)} (sig ${sig})`);
    }
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return sig;
    }
    if (Date.now() > deadline) {
      // One last check: the tx may have landed while we were waiting.
      const [late] = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true })).value;
      if (late && !late.err && late.confirmationStatus) return sig;
      throw new Error(
        `anchor confirmation timed out after 90s (sig ${sig}, blockhash valid to height ${lastValidBlockHeight})`,
      );
    }
    await new Promise((r) => setTimeout(r, 2_000));
  }
}
