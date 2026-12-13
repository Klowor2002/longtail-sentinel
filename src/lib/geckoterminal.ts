// Keyless data layer — GeckoTerminal public API (no key needed) + CoinGecko
// public v3 (no key needed). Pro onchain endpoints (top holders, token info,
// megafilter) switch on once COINGECKO_API_KEY (Analyst plan) is present.
// Every figure the agent reports keeps its source URL so verdicts stay grounded.

const GT_BASE = "https://api.geckoterminal.com/api/v2";
const CG_V3_BASE = "https://api.coingecko.com/api/v3";
const CG_PRO_BASE = "https://pro-api.coingecko.com/api/v3";

export interface NewPool {
  poolAddress: string;
  name: string;
  baseTokenAddress: string;
  baseTokenSymbol: string;
  quoteTokenSymbol: string;
  createdAt: string;
  reserveUsd: number;
  fdvUsd: number;
  priceUsd: number;
  h24VolumeUsd: number;
  h24Txns: number;
  sourceUrl: string;
}

interface GtPoolAttr {
  address: string;
  name: string;
  base_token_price_usd: string;
  fdv_usd: string;
  reserve_in_usd: string;
  pool_created_at: string;
  volume_usd: { h24: string };
  transactions: { h24: { buys: number; sells: number } };
}

function gtHeaders(): Record<string, string> {
  return { accept: "application/json", "user-agent": "LongTail-Sentinel/0.1 (hackathon)" };
}

/** fetch with a hard timeout — a hung upstream must never stall the cycle.
 * 120s, not 45s: VM egress is genuinely slow right now — measured 8 Dec
 * 10:30 WIB: GeckoTerminal new_pools 55s, CoinGecko price 76s for healthy
 * 200s. A 45s cap aborted good work instead of hangs. */
const FETCH_TIMEOUT_MS = 120_000;
async function fetchJson(url: string, headers: Record<string, string>): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { headers, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function fetchNewSolanaPools(limit = 20): Promise<NewPool[]> {
  const res = await fetchJson(`${GT_BASE}/networks/solana/new_pools?page=1`, gtHeaders());
  if (!res.ok) throw new Error(`GeckoTerminal new_pools HTTP ${res.status}`);
  const json = (await res.json()) as { data?: Array<{ id?: string; attributes?: GtPoolAttr }> };
  if (!Array.isArray(json.data)) {
    throw new Error("GeckoTerminal new_pools: response has no data array");
  }
  const pools: NewPool[] = [];
  for (const row of json.data.slice(0, limit)) {
    // Judge-proof audit (12 Dec): one malformed row (missing attributes/id)
    // must not abort the whole new-pools fetch — skip it and score the rest.
    const a = row?.attributes;
    if (!a || !row.id) continue;
    const poolName = typeof a.name === "string" ? a.name : "";
    const [baseSymbol, quoteSymbol] = poolName.split(" / ");
    const parts = row.id.split("_"); // solana_<poolAddress>
    const poolAddress = parts.slice(1).join("_");
    if (!poolAddress) continue;
    pools.push({
      poolAddress,
      name: poolName,
      baseTokenAddress: "", // filled by fetchPoolDetail when needed
      baseTokenSymbol: baseSymbol || "?",
      quoteTokenSymbol: quoteSymbol || "?",
      createdAt: a.pool_created_at,
      reserveUsd: Number(a.reserve_in_usd ?? 0),
      fdvUsd: Number(a.fdv_usd ?? 0),
      priceUsd: Number(a.base_token_price_usd ?? 0),
      h24VolumeUsd: Number(a.volume_usd?.h24 ?? 0),
      h24Txns: (a.transactions?.h24?.buys ?? 0) + (a.transactions?.h24?.sells ?? 0),
      sourceUrl: `https://www.geckoterminal.com/solana/pools/${poolAddress}`,
    });
  }
  return pools;
}

export interface PoolDetail extends NewPool {
  baseTokenAddress: string;
  topHoldersSharePct: number | null; // null until Pro key (top-holders endpoint) lands
  gtTokenUrl: string;
}

/** Resolve the base-token mint from a pool-detail payload. Preference:
 * relationship id, then included[].attributes.address, then included[].id —
 * every source is a bare mint or a "solana_<mint>" network id. Judge-proof
 * audit (12 Dec): the included[].id fallback used to keep its "solana_"
 * prefix, so `new PublicKey(...)` threw on every such pool (authority
 * check always failed, wrong token address stored/published, Pro
 * top-holders 404'd). "solana_" can never appear in a real base58 mint
 * (contains `_` and `l`, both outside the base58 alphabet), so stripping
 * the prefix is always safe. */
export function extractBaseTokenAddress(
  relId: string | undefined,
  included?: Array<{ id?: string; attributes?: { address?: string; symbol?: string } }> | null,
): string {
  const strip = (s: string | undefined): string =>
    s && s.startsWith("solana_") ? s.slice("solana_".length) : s ?? "";
  const fromRel = strip(relId);
  if (fromRel) return fromRel;
  const base = included?.find((i) => i?.attributes?.symbol) ?? null;
  return strip(base?.attributes?.address) || strip(base?.id);
}

export async function fetchPoolDetail(poolAddress: string): Promise<PoolDetail> {
  const res = await fetchJson(`${GT_BASE}/networks/solana/pools/${poolAddress}?include=base_token`, gtHeaders());
  if (!res.ok) throw new Error(`GeckoTerminal pool HTTP ${res.status}`);
  const json = (await res.json()) as {
    data?: {
      attributes?: GtPoolAttr;
      relationships?: { base_token?: { data?: { id?: string } } };
    };
    included?: Array<{ id: string; attributes: { address: string; symbol: string } }>;
  };
  const a = json.data?.attributes;
  if (!a) throw new Error(`GeckoTerminal pool ${poolAddress}: missing attributes`);
  // Prefer the relationship id ("solana_<mint>"); `included` is sometimes absent.
  const relId = json.data?.relationships?.base_token?.data?.id ?? "";
  const baseTokenAddress = extractBaseTokenAddress(relId, json.included);
  const poolName = typeof a.name === "string" ? a.name : "";
  const [baseSymbol, quoteSymbol] = poolName.split(" / ");
  return {
    poolAddress,
    name: poolName,
    baseTokenAddress,
    baseTokenSymbol: baseSymbol || "?",
    quoteTokenSymbol: quoteSymbol || "?",
    createdAt: a.pool_created_at,
    reserveUsd: Number(a.reserve_in_usd ?? 0),
    fdvUsd: Number(a.fdv_usd ?? 0),
    priceUsd: Number(a.base_token_price_usd ?? 0),
    h24VolumeUsd: Number(a.volume_usd?.h24 ?? 0),
    h24Txns: (a.transactions?.h24?.buys ?? 0) + (a.transactions?.h24?.sells ?? 0),
    sourceUrl: `https://www.geckoterminal.com/solana/pools/${poolAddress}`,
    topHoldersSharePct: null,
    gtTokenUrl: `https://www.geckoterminal.com/solana/pools/${poolAddress}`,
  };
}

export type TopHoldersStatus = "complete" | "partial" | "unavailable";

export interface TopHoldersResult {
  /** Top-holders share %. Non-null ONLY when status is "complete" — a
   * partial payload never yields a share the scorer could treat as grounded. */
  sharePct: number | null;
  status: TopHoldersStatus;
  usableRows: number;
  totalRows: number;
}

const UNAVAILABLE_TOP_HOLDERS: TopHoldersResult = {
  sharePct: null,
  status: "unavailable",
  usableRows: 0,
  totalRows: 0,
};

/** Parse a top_holders response, classifying completeness honestly.
 * Shape per CoinGecko docs: data.attributes.holders[].percentage (string).
 * Final judge-readiness audit (13 Dec): malformed payloads must never throw
 * — a null holder row used to crash on `.percentage` and a non-array
 * `holders` on `.reduce`.
 * Capy Review medium on PR #8 (13 Dec): the follow-up "sum the usable rows"
 * rule was still wrong — with 1 of 10 rows usable it returned that row's
 * percentage as the top-10 share, and the scorer presented it as grounded
 * "no concentration" data (a truncated payload flattered the score).
 * Completeness is now all-or-nothing over the returned rows: every row
 * must carry a usable percentage (a finite number or numeric string in
 * [0, 100]; booleans/objects/null/garbage/negatives are not coerced), at
 * most the 10 requested rows may be summed as the top-10 share, and the
 * total must not exceed 100%. Any shortfall is "partial" with a null
 * share — the scorer excludes it and marks the verdict ungrounded — while
 * a missing/non-array/empty payload is "unavailable". A genuine "0" row
 * is usable data and still sums as a complete 0. */
export function parseTopHolders(json: unknown): TopHoldersResult {
  const rows = (json as { data?: { attributes?: { holders?: unknown } } })
    ?.data?.attributes?.holders;
  if (!Array.isArray(rows) || rows.length === 0) return { ...UNAVAILABLE_TOP_HOLDERS };
  let total = 0;
  let usable = 0;
  for (const row of rows) {
    const pct = (row as { percentage?: unknown } | null)?.percentage;
    if (typeof pct !== "number" && typeof pct !== "string") continue;
    if (typeof pct === "string" && pct.trim() === "") continue;
    const n = Number(pct);
    if (!Number.isFinite(n) || n < 0 || n > 100) continue;
    total += n;
    usable++;
  }
  if (usable !== rows.length || rows.length > 10 || total > 100 + 1e-9) {
    return { sharePct: null, status: "partial", usableRows: usable, totalRows: rows.length };
  }
  return { sharePct: total, status: "complete", usableRows: usable, totalRows: rows.length };
}

/** Top-10 share % or null. Null covers BOTH unavailable and partial
 * payloads — callers that need the distinction use parseTopHolders. */
export function parseTopHoldersShare(json: unknown): number | null {
  return parseTopHolders(json).sharePct;
}

/** CoinGecko Pro onchain top-holders — Analyst-plan endpoint, key required.
 * Audit 11 Dec: the path is /top_holders?holders=10 (docs.coingecko.com
 * top-token-holders-token-address); the earlier /holders?limit=10 404s for
 * every token incl. BONK/WSOL, so holder data had never actually loaded. */
export async function fetchTopHoldersPro(
  network: "solana",
  tokenAddress: string,
  apiKey: string,
): Promise<TopHoldersResult> {
  const url = `${CG_PRO_BASE}/onchain/networks/${network}/tokens/${tokenAddress}/top_holders?holders=10`;
  // Best-effort by contract: a holders failure degrades the verdict to
  // grounded=false, it must never throw and skip the pool. Egress here is
  // flaky (11 Dec probe: ~40% UND_ERR_SOCKET on this endpoint while BONK
  // returned 200) — one retry, then unavailable. A truncated body fails
  // res.json() and lands in the same unavailable path via the catch.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchJson(url, { accept: "application/json", "x-cg-pro-api-key": apiKey });
      if (res.ok) return parseTopHolders(await res.json());
      console.log(`[sentinel] top_holders HTTP ${res.status} for ${tokenAddress.slice(0, 8)}…`);
      if (res.status === 404) return { ...UNAVAILABLE_TOP_HOLDERS }; // token not indexed yet — retry won't help
    } catch (err) {
      console.log(`[sentinel] top_holders fetch error for ${tokenAddress.slice(0, 8)}…: ${(err as Error).message}`);
      // fall through to retry
    }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 3_000));
  }
  return { ...UNAVAILABLE_TOP_HOLDERS };
}

/** Public v3 SOL price (keyless) — used as a sanity cross-check. */
export async function fetchSolPriceUsd(): Promise<number | null> {
  try {
    const res = await fetchJson(`${CG_V3_BASE}/simple/price?ids=solana&vs_currencies=usd`, gtHeaders());
    if (!res.ok) return null;
    const json = (await res.json()) as { solana?: { usd?: number } };
    return json.solana?.usd ?? null;
  } catch {
    return null;
  }
}
