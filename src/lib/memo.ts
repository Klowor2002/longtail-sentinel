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
  sendAndConfirmTransaction,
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
 * The hash already commits to pool, token, score, price, liquidity, FDV and
 * verdict time (see verdictHash in store.ts) — the memo is the timestamp.
 */
export function anchorMemoText(v: Pick<Verdict, "verdictHash" | "band" | "score" | "tokenSymbol">): string {
  return `SENTINEL v1 ${v.verdictHash} ${v.band} ${v.score} ${v.tokenSymbol}`;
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
  await connection.confirmTransaction(sig, "confirmed");
  const after = await connection.getBalance(pubkey);
  return { airdropped: true, balanceLamports: after };
}

/**
 * Anchor one verdict onchain. Returns the transaction signature.
 * Throws on RPC failure — callers must treat a failed anchor as a skipped
 * anchor (log it, keep the verdict), never as a failed cycle.
 */
export async function anchorVerdict(
  connection: Connection,
  payer: Keypair,
  v: Pick<Verdict, "verdictHash" | "band" | "score" | "tokenSymbol">,
): Promise<string> {
  const tx = new Transaction().add(buildAnchorInstruction(v));
  // Hard timeout: a hung confirmation must not stall the whole cycle.
  return Promise.race([
    sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("anchor sendAndConfirm timed out after 90s")), 90_000),
    ),
  ]);
}
