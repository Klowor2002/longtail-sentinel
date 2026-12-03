import { loadVerdicts, type Verdict } from "../src/lib/store";

export const dynamic = "force-dynamic";

const BAND_COLOR: Record<Verdict["band"], string> = {
  HIGH: "#f85149",
  MEDIUM: "#d29922",
  LOW: "#3fb950",
};

export default async function Home() {
  const verdicts = await loadVerdicts();
  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "32px 20px 64px" }}>
      <header>
        <h1 style={{ margin: "0 0 4px", fontSize: 32 }}>LongTail Sentinel</h1>
        <p style={{ margin: "0 0 4px", color: "#8b949e" }}>
          A 24/7 autonomous watchdog for newly-minted Solana tokens. It watches new
          pools, scores rug risk from live market data + onchain authority checks,
          and anchors every verdict onchain — every number traceable to its source.
        </p>
        <p style={{ margin: "0 0 24px", color: "#8b949e", fontSize: 13 }}>
          Data by CoinGecko API · Solana mainnet authority checks · Built for the
          Solana Long Tail Hackathon, AI Agents track (1–15 Dec 2026)
        </p>
      </header>

      {verdicts.length === 0 && (
        <section
          style={{ border: "1px dashed #30363d", borderRadius: 8, padding: 24, color: "#8b949e" }}
        >
          No verdicts yet — the agent runs its first cycle with{" "}
          <code>npm run agent</code>. Verdicts appear here as new Solana pools are
          scored.
        </section>
      )}

      {verdicts.map((v) => (
        <article
          key={v.id}
          style={{
            border: "1px solid #30363d",
            borderLeft: `4px solid ${BAND_COLOR[v.band]}`,
            borderRadius: 8,
            padding: "16px 20px",
            marginBottom: 16,
            background: "#161b22",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>
              {v.tokenSymbol}{" "}
              <span style={{ color: "#8b949e", fontSize: 13, fontWeight: 400 }}>
                {v.tokenAddress.slice(0, 8)}…{v.tokenAddress.slice(-4)}
              </span>
            </h2>
            <span
              style={{
                background: BAND_COLOR[v.band],
                color: "#fff",
                borderRadius: 999,
                padding: "2px 12px",
                fontSize: 13,
                fontWeight: 700,
                height: "fit-content",
                whiteSpace: "nowrap",
              }}
            >
              {v.band} · {v.score}/100
            </span>
          </div>
          <p style={{ margin: "8px 0", color: "#c9d1d9", fontSize: 14 }}>
            Price ${v.priceUsd.toLocaleString(undefined, { maximumSignificantDigits: 4 })} · Liquidity $
            {v.liquidityUsd.toLocaleString()} · FDV ${v.fdvUsd.toLocaleString()} · 24h vol $
            {v.h24VolumeUsd.toLocaleString()} · {v.h24Txns.toLocaleString()} txns
          </p>
          <ul style={{ margin: "8px 0", paddingLeft: 20, color: "#c9d1d9", fontSize: 14 }}>
            {v.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p style={{ margin: "8px 0 0", fontSize: 12, color: "#8b949e" }}>
            <a href={v.sourceUrl} target="_blank" rel="noreferrer" style={{ color: "#58a6ff" }}>
              Verify on GeckoTerminal
            </a>{" "}
            · Verdict hash <code>{v.verdictHash.slice(0, 16)}…</code>
            {v.anchorSignature ? (
              <>
                {" "}· Anchored onchain: <code>{v.anchorSignature.slice(0, 16)}…</code>
              </>
            ) : (
              <> · Onchain anchoring: pending (devnet, lands 6–8 Dec)</>
            )}
            {" · "}
            {new Date(v.createdAt).toLocaleString()}
          </p>
        </article>
      ))}

      <footer style={{ marginTop: 32, fontSize: 12, color: "#8b949e" }}>
        Data by CoinGecko API. Scores are a transparent, rule-based rubric — see
        the README for the full scoring rules. Not financial advice.
      </footer>
    </main>
  );
}
