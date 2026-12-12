import { loadVerdicts, type Verdict } from "../src/lib/store";
import { loadDecisions, type Decision } from "../src/lib/decisionlog";
import { formatCount, formatPrice, formatTimestamp, formatUsd } from "../src/lib/format";

export const dynamic = "force-dynamic";

const BAND_COLOR: Record<Verdict["band"], string> = {
  HIGH: "#f85149",
  MEDIUM: "#d29922",
  LOW: "#3fb950",
};

const DECISION_LABEL: Record<Decision["type"], string> = {
  verdict_new: "NEW VERDICT",
  band_change: "BAND CHANGE",
  alert_high: "⚠ HIGH ALERT",
  cycle_summary: "CYCLE",
  anchor: "⛓ ANCHORED",
  anchor_failed: "ANCHOR FAILED",
};

export default async function Home() {
  const verdicts = await loadVerdicts();
  const decisions = await loadDecisions(15);
  const counts: Record<Verdict["band"], number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  // Judge-proof audit (12 Dec): a stored record with an unexpected band
  // must not corrupt the counts (`counts[undefined]++` -> NaN key) — and
  // field-level gaps in a record (null numbers from JSON NaN, missing
  // hash/reasons/address in a legacy entry) render as "—"/omitted below
  // instead of 500ing the whole page.
  for (const v of verdicts) {
    if (v.band === "HIGH" || v.band === "MEDIUM" || v.band === "LOW") counts[v.band]++;
  }
  const lastCycle = decisions.find((d) => d.type === "cycle_summary");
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

      {verdicts.length > 0 && (
        <section
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 24,
            fontSize: 14,
            color: "#c9d1d9",
          }}
        >
          <span style={{ border: "1px solid #30363d", borderRadius: 8, padding: "8px 14px", background: "#161b22" }}>
            <strong>{verdicts.length}</strong> tokens scored
          </span>
          {(Object.keys(counts) as Array<Verdict["band"]>).map((b) => (
            <span
              key={b}
              style={{ border: "1px solid #30363d", borderRadius: 8, padding: "8px 14px", background: "#161b22" }}
            >
              <span style={{ color: BAND_COLOR[b], fontWeight: 700 }}>{b}</span>: {counts[b]}
            </span>
          ))}
          {lastCycle && formatTimestamp(lastCycle.ts) && (
            <span style={{ border: "1px solid #30363d", borderRadius: 8, padding: "8px 14px", background: "#161b22" }}>
              Last cycle {formatTimestamp(lastCycle.ts)}
            </span>
          )}
        </section>
      )}

      {verdicts.length === 0 && (
        <section
          style={{ border: "1px dashed #30363d", borderRadius: 8, padding: 24, color: "#8b949e" }}
        >
          No verdicts yet — the agent runs its first cycle with{" "}
          <code>npm run agent</code>. Verdicts appear here as new Solana pools are
          scored.
        </section>
      )}

      {verdicts.map((v, i) => (
        <article
          key={v.id ?? `${v.poolAddress ?? "unknown"}-${i}`}
          style={{
            border: "1px solid #30363d",
            borderLeft: `4px solid ${BAND_COLOR[v.band] ?? "#8b949e"}`,
            borderRadius: 8,
            padding: "16px 20px",
            marginBottom: 16,
            background: "#161b22",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>
              {v.tokenSymbol || "?"}{" "}
              {v.tokenAddress && (
                <span style={{ color: "#8b949e", fontSize: 13, fontWeight: 400 }}>
                  {v.tokenAddress.slice(0, 8)}…{v.tokenAddress.slice(-4)}
                </span>
              )}
            </h2>
            <span
              style={{
                background: BAND_COLOR[v.band] ?? "#8b949e",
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
            Price ${formatPrice(v.priceUsd)} · Liquidity ${formatUsd(v.liquidityUsd)} · FDV $
            {formatUsd(v.fdvUsd)} · 24h vol ${formatUsd(v.h24VolumeUsd)} · {formatCount(v.h24Txns)} txns
          </p>
          <ul style={{ margin: "8px 0", paddingLeft: 20, color: "#c9d1d9", fontSize: 14 }}>
            {(Array.isArray(v.reasons) ? v.reasons : []).map((r, ri) => (
              <li key={`${ri}-${r}`}>{r}</li>
            ))}
          </ul>
          <p style={{ margin: "8px 0 0", fontSize: 12, color: "#8b949e" }}>
            {v.sourceUrl ? (
              <a href={v.sourceUrl} target="_blank" rel="noreferrer" style={{ color: "#58a6ff" }}>
                Verify on GeckoTerminal
              </a>
            ) : (
              "Source unavailable"
            )}
            {v.verdictHash && (
              <>
                {" "}· Verdict hash <code>{v.verdictHash.slice(0, 16)}…</code>
              </>
            )}
            {v.anchorSignature ? (
              <>
                {" "}· Anchored onchain:{" "}
                <a
                  href={`https://explorer.solana.com/tx/${v.anchorSignature}?cluster=devnet`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "#58a6ff" }}
                >
                  <code>{v.anchorSignature.slice(0, 16)}…</code>
                </a>
              </>
            ) : (
              <> · Onchain anchoring pending (devnet) — retries each cycle until the memo tx confirms</>
            )}
            {formatTimestamp(v.createdAt) && (
              <>
                {" · "}
                {formatTimestamp(v.createdAt)}
              </>
            )}
          </p>
        </article>
      ))}

      {decisions.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <h2 style={{ fontSize: 22, margin: "0 0 12px" }}>Decision log</h2>
          <p style={{ margin: "0 0 16px", color: "#8b949e", fontSize: 13 }}>
            The agent&apos;s own audit trail — every first verdict, band change and
            HIGH-risk alert, in the order it decided them.
          </p>
          {decisions.map((d, i) => (
            <div
              key={`${d.ts}-${i}`}
              style={{
                border: "1px solid #30363d",
                borderRadius: 8,
                padding: "10px 16px",
                marginBottom: 8,
                background: "#161b22",
                fontSize: 14,
                color: "#c9d1d9",
              }}
            >
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 12,
                  color: d.type === "alert_high" ? "#f85149" : "#8b949e",
                  marginRight: 10,
                }}
              >
                {DECISION_LABEL[d.type] ?? "DECISION"}
              </span>
              {d.detail}
              {formatTimestamp(d.ts) && (
                <span style={{ color: "#8b949e", fontSize: 12 }}>
                  {" "}· {formatTimestamp(d.ts)}
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      <footer style={{ marginTop: 32, fontSize: 12, color: "#8b949e" }}>
        Data by CoinGecko API. Scores are a transparent, rule-based rubric — see
        the README for the full scoring rules. Not financial advice.
      </footer>
    </main>
  );
}
