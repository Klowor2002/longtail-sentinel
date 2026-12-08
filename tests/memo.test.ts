// Offline unit tests for onchain memo anchoring — no network, fixed fixtures.
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { Connection, Keypair } from "@solana/web3.js";
import {
  MEMO_PROGRAM_ID,
  anchorMemoText,
  anchorVerdict,
  buildAnchorInstruction,
  loadAnchorKeypair,
} from "../src/lib/memo";

const VERDICT = {
  verdictHash: "a".repeat(64),
  band: "HIGH" as const,
  score: 72,
  tokenSymbol: "TEST",
};

test("memo text is the canonical SENTINEL payload with full hash", () => {
  const text = anchorMemoText(VERDICT);
  assert.equal(text, `SENTINEL v1 ${"a".repeat(64)} HIGH 72 TEST`);
  assert.ok(text.length < 200, "memo must stay far under the tx size budget");
});

test("memo instruction targets the Memo program with the payload as data", () => {
  const ix = buildAnchorInstruction(VERDICT);
  assert.equal(ix.programId.toBase58(), MEMO_PROGRAM_ID.toBase58());
  assert.equal(ix.data.toString("utf8"), anchorMemoText(VERDICT));
  assert.equal(ix.keys.length, 0);
});

test("anchor keypair round-trips through base64 env without printing the secret", () => {
  const kp = Keypair.generate();
  process.env.ANCHOR_KEYPAIR_BASE64 = Buffer.from(kp.secretKey).toString("base64");
  const loaded = loadAnchorKeypair();
  assert.ok(loaded);
  assert.equal(loaded.publicKey.toBase58(), kp.publicKey.toBase58());
  delete process.env.ANCHOR_KEYPAIR_BASE64;
});

test("no anchor keypair configured returns null (anchoring skips, cycle continues)", () => {
  delete process.env.ANCHOR_KEYPAIR_BASE64;
  assert.equal(loadAnchorKeypair(), null);
});

test("malformed anchor keypair fails loudly instead of signing with garbage", () => {
  process.env.ANCHOR_KEYPAIR_BASE64 = Buffer.from("short").toString("base64");
  assert.throws(() => loadAnchorKeypair(), /64 bytes/);
  delete process.env.ANCHOR_KEYPAIR_BASE64;
});

test("anchorVerdict confirms over HTTP polling, never a websocket", async () => {
  // Regression: 8 Dec 2026 sendAndConfirmTransaction (ws) reported 8 txs
  // "block height exceeded" while all 8 were FINALIZED onchain. The new
  // path sends raw + polls getSignatureStatuses until confirmed.
  const statuses = [null, null, { confirmationStatus: "confirmed", err: null, slot: 1 }];
  let calls = 0;
  const fakeConn = {
    getLatestBlockhash: async () => ({
      blockhash: "11111111111111111111111111111111",
      lastValidBlockHeight: 999,
    }),
    sendRawTransaction: async () => "FakeSig1111111111111111111111111111111111111111111111111111111111",
    getSignatureStatuses: async () => ({ value: [statuses[Math.min(calls++, statuses.length - 1)]] }),
  } as unknown as Connection;
  const sig = await anchorVerdict(fakeConn, Keypair.generate(), VERDICT);
  assert.equal(sig, "FakeSig1111111111111111111111111111111111111111111111111111111111");
  assert.equal(calls, 3, "polls until the status flips to confirmed");
});

test("anchorVerdict throws when the tx errors onchain, naming the signature", async () => {
  const fakeConn = {
    getLatestBlockhash: async () => ({
      blockhash: "11111111111111111111111111111111",
      lastValidBlockHeight: 999,
    }),
    sendRawTransaction: async () => "BadSig11111111111111111111111111111111111111111111111111111111111",
    getSignatureStatuses: async () => ({
      value: [{ confirmationStatus: "finalized", err: { InstructionError: [0, "Custom"] }, slot: 1 }],
    }),
  } as unknown as Connection;
  await assert.rejects(() => anchorVerdict(fakeConn, Keypair.generate(), VERDICT), /BadSig/);
});
