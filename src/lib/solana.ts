// Solana RPC checks: mint authority + freeze authority for a token mint.
// A live mint authority or freeze authority is a real, checkable risk signal
// no market API can provide — this is the "meaningful use of Solana" half.

import { Connection, PublicKey } from "@solana/web3.js";

export interface MintAuthorities {
  mintAddress: string;
  mintAuthority: string | null; // null = revoked (good)
  freezeAuthority: string | null; // null = revoked (good)
  supply: string;
  decimals: number;
  rpcUrl: string;
}

const MINT_LAYOUT_LEN = 82;

export async function checkMintAuthorities(
  mintAddress: string,
  rpcUrl: string,
): Promise<MintAuthorities> {
  const connection = new Connection(rpcUrl, "confirmed");
  const mint = new PublicKey(mintAddress);
  // Hard timeout: a hung RPC must not stall the whole cycle.
  const info = await Promise.race([
    connection.getAccountInfo(mint),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`RPC getAccountInfo timed out after 120s`)), 120_000), // pentest P-6: never echo RPC URL
    ),
  ]);
  if (!info || info.data.length < MINT_LAYOUT_LEN) {
    throw new Error(`mint account not found or too short: ${mintAddress}`);
  }
  const data = info.data;
  // SPL Token mint layout: mintAuthorityOption u32 @0, mintAuthority pubkey @4,
  // supply u64 @36, decimals u8 @44, isInitialized u8 @45,
  // freezeAuthorityOption u32 @46, freezeAuthority pubkey @50.
  const mintOpt = data.readUInt32LE(0);
  const mintAuthority = mintOpt === 1 ? new PublicKey(data.subarray(4, 36)).toBase58() : null;
  const supply = data.readBigUInt64LE(36).toString();
  const decimals = data[44];
  const freezeOpt = data.readUInt32LE(46);
  const freezeAuthority = freezeOpt === 1 ? new PublicKey(data.subarray(50, 82)).toBase58() : null;
  return { mintAddress, mintAuthority, freezeAuthority, supply, decimals, rpcUrl };
}
