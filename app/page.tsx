import { loadVerdicts, type Verdict } from "../src/lib/store";
import { loadDecisions, type Decision } from "../src/lib/decisionlog";
import { formatCount, formatPrice, formatTimestamp, formatUsd } from "../src/lib/format";

export const dynamic = "force-dynamic";

const BAND_COLOR: Record<Verdict["band"], string> = {
  HIGH: "#f26d6d",
  MEDIUM: "#e3b341",
  LOW: "#3fb97f",
};

const DECISION_LABEL: Record<Decision["type"], string> = {
  verdict_new: "NEW VERDICT",
  band_change: "BAND CHANGE",
  alert_high: "⚠ HIGH ALERT",
  cycle_summary: "CYCLE",
  anchor: "⛓ ANCHORED",
  anchor_failed: "ANCHOR FAILED",
};

// The published rubric (src/lib/scorer.ts) — max points per signal.
const SIGNALS = [
  { name: "Liquidity depth", source: "CoinGecko onchain data", pts: "up to 25 pts", w: 25,
    desc: "Thin pools are the classic rug setup — below $1k of liquidity, exit is nearly impossible." },
  { name: "Mint authority", source: "Solana RPC, live", pts: "25 pts if live", w: 25,
    desc: "If mint authority is still live, supply can be inflated after you buy. Revoked means fixed." },
  { name: "Freeze authority", source: "Solana RPC, live", pts: "20 pts if live", w: 20,
    desc: "A live freeze authority can freeze holder balances. Sentinel checks it onchain, per token." },
  { name: "Top-10 holder concentration", source: "CoinGecko Pro top-holders", pts: "up to 15 pts", w: 15,
    desc: "When the top ten wallets own most of the supply, one sell can end the market." },
  { name: "Volume vs liquidity", source: "CoinGecko onchain data", pts: "10 pts", w: 10,
    desc: "24h volume more than 20x liquidity smells like wash trading, not real demand." },
  { name: "Pool age", source: "CoinGecko onchain data", pts: "5 pts", w: 5,
    desc: "A pool minted minutes ago is inherently unverified — scored as such, never hidden." },
];

function isOkReason(r: string) {
  return /revoked|fixed/i.test(r);
}

function Gauge({ score, band }: { score: number; band: Verdict["band"] }) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  const r = 84;
  const arc = Math.PI * r;
  const filled = (clamped / 100) * arc;
  return (
    <svg viewBox="0 0 220 132" width="100%" style={{ maxWidth: 300 }} role="img"
      aria-label={`Risk score ${clamped} of 100, ${band}`}>
      <path d="M 26 118 A 84 84 0 0 1 194 118" fill="none" stroke="#1e2124"
        strokeWidth="11" strokeLinecap="round" />
      <path d="M 26 118 A 84 84 0 0 1 194 118" fill="none" stroke={BAND_COLOR[band]}
        strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${filled} ${arc}`} />
      <text x="110" y="96" textAnchor="middle" fill="#f2f3f5"
        fontSize="46" fontWeight="600" letterSpacing="-1.5">{clamped}</text>
      <text x="110" y="122" textAnchor="middle" fill={BAND_COLOR[band]}
        fontSize="10.5" fontWeight="650" letterSpacing="1.6">{band} RISK · /100</text>
    </svg>
  );
}

export default async function Home() {
  const verdicts = await loadVerdicts();
  const decisions = await loadDecisions(15);
  const counts: Record<Verdict["band"], number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  // Judge-proof audit (12 Dec): a stored record with an unexpected band
  // must not corrupt the counts, and field-level gaps render as "—".
  for (const v of verdicts) {
    if (v.band === "HIGH" || v.band === "MEDIUM" || v.band === "LOW") counts[v.band]++;
  }
  const anchored = verdicts.filter((v) => v.anchorSignature).length;
  const lastCycle = decisions.find((d) => d.type === "cycle_summary");
  const spotlight = verdicts.reduce<Verdict | null>(
    (best, v) => (best === null || (v.score ?? 0) > (best.score ?? 0) ? v : best),
    null,
  );
  const hist = Array.from({ length: 10 }, (_, i) =>
    verdicts.filter((v) => Math.min(9, Math.floor((v.score ?? 0) / 10)) === i).length,
  );
  const histMax = Math.max(1, ...hist);
  const pct = (n: number) => (verdicts.length ? Math.round((n / verdicts.length) * 100) : 0);

  return (
    <>
      <div className="topbar">
        <div className="topbar-in">
          <a className="logo" href="#top">
            <span className="logo-mark"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.5 20 6v6c0 5-3.4 8.1-8 9.5C7.4 20.1 4 17 4 12V6l8-3.5Z" stroke="#2fd68f" strokeWidth="1.8" strokeLinejoin="round"/><circle cx="12" cy="11" r="3.2" stroke="#f2f3f5" strokeWidth="1.8"/></svg></span>
            <span>LongTail Sentinel<small>Solana token watchdog</small></span>
          </a>
          <nav className="nav">
            <a href="#feed">Verdict feed</a>
            <a href="#signals">How it scores</a>
            <a href="#log">Decision log</a>
          </nav>
          <span className="live"><i /> AGENT LIVE</span>
        </div>
      </div>

      <main className="wrap" id="top">
        <header className="hero">
          <div>
            <p className="kicker">Autonomous AI agent · Solana</p>
            <h1>Don&apos;t buy a scam token.<br /><span className="grad">Sentinel checked it first.</span></h1>
            <p className="lede">
              A 24/7 watchdog for newly-minted Solana tokens. It polls CoinGecko&apos;s
              new-pool stream, scores rug risk from live market data plus onchain
              authority checks, and anchors every verdict onchain — every number
              traceable to its source.
            </p>
            <p className="hero-meta">
              Data by CoinGecko API · Solana mainnet authority checks · Built for the
              Solana Long Tail Hackathon, AI Agents track (1–15 Dec 2026)
              {lastCycle && formatTimestamp(lastCycle.ts) && (
                <> · Last cycle {formatTimestamp(lastCycle.ts)}</>
              )}
            </p>
          </div>
          <aside className="hero-card">
            <h3>Rug-risk score · 0–100</h3>
            <div className="scale" aria-hidden="true" />
            <div className="scale-lbl">
              <span><b style={{ color: BAND_COLOR.LOW }}>LOW</b> 0–29</span>
              <span><b style={{ color: BAND_COLOR.MEDIUM }}>MEDIUM</b> 30–59</span>
              <span><b style={{ color: BAND_COLOR.HIGH }}>HIGH</b> 60+</span>
            </div>
            <p>
              Higher is riskier. Every verdict lists its reasons, links its
              CoinGecko source, and carries an onchain memo anchor. Missing
              data is flagged — never invented.
            </p>
          </aside>
        </header>

        {verdicts.length > 0 && (
          <section className="stats" aria-label="Agent statistics">
            <div className="stat" style={{ ["--accent" as string]: "#8b7cf6" }}>
              <div className="num">{verdicts.length}</div>
              <div className="lbl"><span className="dot" />Tokens scored</div>
              <div className="sub">from the new-pool stream</div>
            </div>
            <div className="stat" style={{ ["--accent" as string]: BAND_COLOR.HIGH }}>
              <div className="num">{counts.HIGH}</div>
              <div className="lbl"><span className="dot" />HIGH: {counts.HIGH}</div>
              <div className="sub">score 60–100</div>
            </div>
            <div className="stat" style={{ ["--accent" as string]: BAND_COLOR.MEDIUM }}>
              <div className="num">{counts.MEDIUM}</div>
              <div className="lbl"><span className="dot" />MEDIUM: {counts.MEDIUM}</div>
              <div className="sub">score 30–59</div>
            </div>
            <div className="stat" style={{ ["--accent" as string]: BAND_COLOR.LOW }}>
              <div className="num">{counts.LOW}</div>
              <div className="lbl"><span className="dot" />LOW: {counts.LOW}</div>
              <div className="sub">score 0–29</div>
            </div>
            <div className="stat" style={{ ["--accent" as string]: "#2fd68f" }}>
              <div className="num">{anchored}<span style={{ color: "#62676d", fontSize: 18, fontWeight: 500 }}>/{verdicts.length}</span></div>
              <div className="lbl"><span className="dot" />Anchored onchain</div>
              <div className="sub">Solana memo · devnet</div>
            </div>
          </section>
        )}

        {verdicts.length === 0 && (
          <section className="empty">
            No verdicts yet — the agent runs its first cycle with{" "}
            <code>npm run agent</code>. Verdicts appear here as new Solana pools are scored.
          </section>
        )}

        {spotlight && (
          <>
            <div className="section-head">
              <h2>Highest risk right now</h2>
              <p>The riskiest verdict in the feed, with its evidence.</p>
            </div>
            <section className="overview">
              <div className="card spot">
              <div className="gauge">
                <Gauge score={spotlight.score} band={spotlight.band} />
                <p className="sym">{spotlight.tokenSymbol || "?"}</p>
                <p className="cap">
                  {spotlight.tokenAddress
                    ? `${spotlight.tokenAddress.slice(0, 8)}…${spotlight.tokenAddress.slice(-4)}`
                    : "address unavailable"}
                  {formatTimestamp(spotlight.createdAt) && <> · {formatTimestamp(spotlight.createdAt)}</>}
                </p>
              </div>
              <div className="spot-main">
                <h3>Why Sentinel flagged {spotlight.tokenSymbol || "this token"}</h3>
                <div className="spot-metrics">
                  <div><div className="k">Liquidity</div><div className="v">${formatUsd(spotlight.liquidityUsd)}</div></div>
                  <div><div className="k">FDV</div><div className="v">${formatUsd(spotlight.fdvUsd)}</div></div>
                  <div><div className="k">24h volume</div><div className="v">${formatUsd(spotlight.h24VolumeUsd)}</div></div>
                  <div><div className="k">24h txns</div><div className="v">{formatCount(spotlight.h24Txns)}</div></div>
                </div>
                <ul className="reasons">
                  {(Array.isArray(spotlight.reasons) ? spotlight.reasons : []).map((r, ri) => (
                    <li key={`${ri}-${r}`} className={isOkReason(r) ? "ok" : undefined}>{r}</li>
                  ))}
                </ul>
                <p className="v-foot">
                  {spotlight.sourceUrl ? (
                    <a href={spotlight.sourceUrl} target="_blank" rel="noreferrer">Verify on GeckoTerminal</a>
                  ) : "Source unavailable"}
                  {spotlight.anchorSignature && (
                    <> · Anchored onchain:{" "}
                      <a href={`https://explorer.solana.com/tx/${spotlight.anchorSignature}?cluster=devnet`}
                        target="_blank" rel="noreferrer">
                        <code>{spotlight.anchorSignature.slice(0, 16)}…</code>
                      </a>
                    </>
                  )}
                </p>
              </div>
              </div>
              <aside className="card dist">
                <h3>Risk distribution</h3>
                <p className="hint">Every scored token by band, and where scores cluster.</p>
                <div className="dist-bar" aria-hidden="true">
                  {(["LOW", "MEDIUM", "HIGH"] as const).map((b) => (
                    <i key={b} style={{ width: `${pct(counts[b])}%`, background: BAND_COLOR[b] }} />
                  ))}
                </div>
                <div className="dist-rows">
                  {(["LOW", "MEDIUM", "HIGH"] as const).map((b) => (
                    <div className="dist-row" key={b}>
                      <span className="sw" style={{ background: BAND_COLOR[b] }} />
                      {b}<b>{counts[b]}</b><span>{pct(counts[b])}%</span>
                    </div>
                  ))}
                </div>
                <div className="hist" aria-hidden="true">
                  {hist.map((n, i) => (
                    <i key={i} style={{ height: `${Math.max(3, (n / histMax) * 100)}%` }} />
                  ))}
                </div>
                <div className="hist-lbl"><span>score 0</span><span>50</span><span>100</span></div>
                <p className="anchor-line">
                  <b>{anchored} of {verdicts.length}</b> verdicts anchored onchain
                  as Solana memo transactions — timestamped and auditable.
                </p>
              </aside>
            </section>
          </>
        )}

        <div className="section-head" id="signals">
          <h2>How it scores</h2>
          <p>Six live signals, a published rubric, no LLM vibes.</p>
        </div>
        <section className="signals">
          {SIGNALS.map((s, i) => (
            <div className="signal" key={s.name}>
              <div className="n">{i + 1}</div>
              <h3>{s.name}</h3>
              <p>{s.desc}</p>
              <div className="pts"><b>{s.pts}</b>{s.source}<div className="weight"><i style={{ width: `${(s.w / 25) * 100}%` }} /></div></div>
            </div>
          ))}
        </section>

        {verdicts.length > 0 && (
          <>
            <div className="section-head" id="feed">
              <h2>Live verdict feed</h2>
              <p>Newest first. Every figure links back to its source.</p>
            </div>
            <section className="feed">
              {verdicts.map((v, i) => (
                <article
                  key={v.id ?? `${v.poolAddress ?? "unknown"}-${i}`}
                  className="verdict"
                  style={{ ["--band" as string]: BAND_COLOR[v.band] ?? "#8b949e" }}
                >
                  <div className="v-head">
                    <div>
                      <h3>{v.tokenSymbol || "?"}</h3>
                      {v.tokenAddress && (
                        <div className="addr">{v.tokenAddress.slice(0, 8)}…{v.tokenAddress.slice(-4)}</div>
                      )}
                    </div>
                    <span className="chip">{v.band} · {v.score}/100</span>
                  </div>
                  <div className="meter">
                    <i style={{ width: `${Math.max(0, Math.min(100, v.score ?? 0))}%` }} />
                  </div>
                  <div className="meter-lbl"><span>LOW</span><span>MEDIUM</span><span>HIGH</span></div>
                  <div className="metrics">
                    <div className="metric"><div className="k">Price</div><div className="v">${formatPrice(v.priceUsd)}</div></div>
                    <div className="metric"><div className="k">Liquidity</div><div className="v">${formatUsd(v.liquidityUsd)}</div></div>
                    <div className="metric"><div className="k">FDV</div><div className="v">${formatUsd(v.fdvUsd)}</div></div>
                    <div className="metric"><div className="k">24h vol · txns</div><div className="v">${formatUsd(v.h24VolumeUsd)} · {formatCount(v.h24Txns)}</div></div>
                  </div>
                  <ul className="v-reasons">
                    {(Array.isArray(v.reasons) ? v.reasons : []).map((r, ri) => (
                      <li key={`${ri}-${r}`}>{r}</li>
                    ))}
                  </ul>
                  <p className="v-foot">
                    {v.sourceUrl ? (
                      <a href={v.sourceUrl} target="_blank" rel="noreferrer">Verify on GeckoTerminal</a>
                    ) : "Source unavailable"}
                    {v.verdictHash && <> · Verdict hash <code>{v.verdictHash.slice(0, 16)}…</code></>}
                    {v.anchorSignature ? (
                      <> · Anchored onchain:{" "}
                        <a href={`https://explorer.solana.com/tx/${v.anchorSignature}?cluster=devnet`}
                          target="_blank" rel="noreferrer">
                          <code>{v.anchorSignature.slice(0, 16)}…</code>
                        </a>
                      </>
                    ) : (
                      <> · Onchain anchoring pending (devnet) — retries each cycle until the memo tx confirms</>
                    )}
                    {formatTimestamp(v.createdAt) && <> · {formatTimestamp(v.createdAt)}</>}
                  </p>
                </article>
              ))}
            </section>
          </>
        )}

        {decisions.length > 0 && (
          <>
            <div className="section-head" id="log">
              <h2>Decision log</h2>
              <p>The agent&apos;s own audit trail — no editing history after the fact.</p>
            </div>
            <section className="log">
              {decisions.map((d, i) => (
                <div className="log-row" key={`${d.ts}-${i}`}>
                  <span className={`log-tag${d.type === "alert_high" ? " alert" : d.type === "anchor" ? " anchor" : ""}`}>
                    {DECISION_LABEL[d.type] ?? "DECISION"}
                  </span>
                  <span className="log-detail">{d.detail}</span>
                  {formatTimestamp(d.ts) && <span className="log-ts">{formatTimestamp(d.ts)}</span>}
                </div>
              ))}
            </section>
          </>
        )}

        <footer>
          <span>Data by CoinGecko API. Scores are a transparent, rule-based rubric — see the README for the full scoring rules. Not financial advice.</span>
          <span>LongTail Sentinel · Solana Long Tail Hackathon, AI Agents track</span>
        </footer>
      </main>
    </>
  );
}
