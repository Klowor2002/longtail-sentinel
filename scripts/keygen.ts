// Generate the devnet-only anchor keypair and store it in .env.
// The keypair is a throwaway devnet identity (valueless test SOL only) —
// the secret is written straight into .env and NEVER printed.
// Run: npm run anchor:keygen   (prints only the public key)

import { Keypair } from "@solana/web3.js";
import { promises as fs } from "node:fs";
import path from "node:path";

const ENV_PATH = path.join(process.cwd(), ".env");

async function main(): Promise<void> {
  const kp = Keypair.generate();
  const b64 = Buffer.from(kp.secretKey).toString("base64");
  let env = "";
  try {
    env = await fs.readFile(ENV_PATH, "utf8");
  } catch {
    // no .env yet — create it
  }
  const line = `ANCHOR_KEYPAIR_BASE64=${b64}`;
  if (/^ANCHOR_KEYPAIR_BASE64=/m.test(env)) {
    env = env.replace(/^ANCHOR_KEYPAIR_BASE64=.*$/m, line);
  } else {
    if (env && !env.endsWith("\n")) env += "\n";
    env += line + "\n";
  }
  await fs.writeFile(ENV_PATH, env, { mode: 0o600 });
  // `mode` only applies on creation; tighten a pre-existing .env (e.g. one
  // just copied from .env.example at 644) now that it holds a secret.
  await fs.chmod(ENV_PATH, 0o600).catch(() => {});
  console.log(`anchor keypair generated (devnet-only). pubkey: ${kp.publicKey.toBase58()}`);
  console.log(`secret stored in .env as ANCHOR_KEYPAIR_BASE64 (never committed).`);
}

void main().catch((err) => {
  console.error(`anchor:keygen failed: ${(err as Error).message}`);
  process.exit(1);
});
