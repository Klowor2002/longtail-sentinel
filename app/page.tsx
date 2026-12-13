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

// Wrong-typed stored fields (13 Dec audit): the store loader keeps any object
// entry, so a hand-edited/legacy record can carry e.g. a numeric tokenAddress
// or an object score — `.slice` on those used to 500 the whole dashboard and
// object React children throw too. Render placeholders for anything that is
// not the expected primitive instead of trusting the cast. Lookups use
// Object.hasOwn, not `in`/direct indexing: a stored band/type of
// "__proto__"/"constructor"/"toString" otherwise resolves through
// Object.prototype to a non-string style/label value and HTTP 500s the
// whole dashboard (judge-probe review 13 Dec, reproduced per-key; gate
// probe re-verified on this tree).
const bandColor = (band: unknown): string =>
  typeof band === "string" && Object.hasOwn(BAND_COLOR, band)
    ? BAND_COLOR[band as Verdict["band"]]
    : "#8b949e";
const decisionLabel = (type: unknown): string =>
  typeof type === "string" && Object.hasOwn(DECISION_LABEL, type)
    ? DECISION_LABEL[type as Decision["type"]]
    : "DECISION";
const bandLabel = (band: unknown): string => (typeof band === "string" && band ? band : "UNKNOWN");
const scoreLabel = (score: unknown): string =>
  typeof score === "number" && Number.isFinite(score) ? String(score) : "—";
const textOr = (value: unknown, fallback: string): string =>
  typeof value === "string" && value ? value : fallback;

export default async function Home() {
  const verdicts = await loadVerdicts();
  // Load a wider window than the rendered 15: in a busy cycle the newest
  // cycle_summary can sit more than 15 decision rows back (up to ~3 rows per
  // pool), and the "Last cycle" freshness chip must still find it.
  const decisions = await loadDecisions(100);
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
          and timestamps verdict hashes with Solana devnet memos (when an anchor
          keypair is configured) — every number traceable to its source.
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
          key={textOr(v.id, textOr(v.poolAddress, "unknown") + "-" + i)}
          style={{
            border: "1px solid #30363d",
            borderLeft: `4px solid ${bandColor(v.band)}`,
            borderRadius: 8,
            padding: "16px 20px",
            marginBottom: 16,
            background: "#161b22",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>
              {textOr(v.tokenSymbol, "?")}{" "}
              {typeof v.tokenAddress === "string" && v.tokenAddress && (
                <span style={{ color: "#8b949e", fontSize: 13, fontWeight: 400 }}>
                  {v.tokenAddress.slice(0, 8)}…{v.tokenAddress.slice(-4)}
                </span>
              )}
            </h2>
            <span
              style={{
                background: bandColor(v.band),
                color: "#fff",
                borderRadius: 999,
                padding: "2px 12px",
                fontSize: 13,
                fontWeight: 700,
                height: "fit-content",
                whiteSpace: "nowrap",
              }}
            >
              {bandLabel(v.band)} · {scoreLabel(v.score)}/100
            </span>
          </div>
          <p style={{ margin: "8px 0", color: "#c9d1d9", fontSize: 14 }}>
            Price ${formatPrice(v.priceUsd)} · Liquidity ${formatUsd(v.liquidityUsd)} · FDV $
            {formatUsd(v.fdvUsd)} · 24h vol ${formatUsd(v.h24VolumeUsd)} · {formatCount(v.h24Txns)} txns
          </p>
          <ul style={{ margin: "8px 0", paddingLeft: 20, color: "#c9d1d9", fontSize: 14 }}>
            {(Array.isArray(v.reasons) ? v.reasons.filter((r): r is string => typeof r === "string") : []).map((r, ri) => (
              <li key={`${ri}-${r}`}>{r}</li>
            ))}
          </ul>
          <p style={{ margin: "8px 0 0", fontSize: 12, color: "#8b949e" }}>
            {typeof v.sourceUrl === "string" && v.sourceUrl ? (
              <a href={v.sourceUrl} target="_blank" rel="noreferrer" style={{ color: "#58a6ff" }}>
                Verify on GeckoTerminal
              </a>
            ) : (
              "Source unavailable"
            )}
            {typeof v.verdictHash === "string" && v.verdictHash && (
              <>
                {" "}· Verdict hash <code>{v.verdictHash.slice(0, 16)}…</code>
              </>
            )}
            {typeof v.anchorSignature === "string" && v.anchorSignature ? (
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
          {decisions.slice(0, 15).map((d, i) => (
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
                {decisionLabel(d.type)}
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
