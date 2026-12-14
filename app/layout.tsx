import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LongTail Sentinel — autonomous watchdog for new Solana tokens",
  description:
    "A 24/7 AI agent that watches newly-minted Solana tokens, scores rug risk from live CoinGecko data + onchain authority checks, and anchors every verdict onchain.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
