import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "LongTail Sentinel — autonomous watchdog for new Solana tokens",
  description:
    "A 24/7 AI agent that watches newly-minted Solana tokens, scores rug risk from live CoinGecko data + onchain authority checks, and timestamps verdict hashes on Solana devnet via memo (when an anchor keypair is configured).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, background: "#0b0f14", color: "#e6edf3" }}>
        {children}
      </body>
    </html>
  );
}
