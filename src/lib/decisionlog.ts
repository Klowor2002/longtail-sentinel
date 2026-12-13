// Decision log — the agent's append-only audit trail. Every cycle appends
// what it decided and why: first verdicts, band changes, HIGH-risk alerts and
// a per-cycle summary. Stored as JSONL so it survives restarts and can be
// tailed/grepped; the dashboard reads the newest entries.

import { promises as fs } from "node:fs";
import path from "node:path";
import type { Verdict } from "./store";

export type DecisionType = "verdict_new" | "band_change" | "alert_high" | "cycle_summary" | "anchor" | "anchor_failed";

const DECISION_TYPES: ReadonlySet<string> = new Set([
  "verdict_new",
  "band_change",
  "alert_high",
  "cycle_summary",
  "anchor",
  "anchor_failed",
]);

export interface Decision {
  ts: string;
  type: DecisionType;
  poolAddress?: string;
  tokenSymbol?: string;
  score?: number;
  band?: Verdict["band"];
  prevBand?: Verdict["band"];
  verdictHash?: string;
  detail: string;
}

const DEFAULT_PATH = path.join(process.cwd(), "data", "decisions.jsonl");

export function decisionsPath(): string {
  return process.env.SENTINEL_DECISIONS_PATH ?? DEFAULT_PATH;
}

export async function appendDecision(d: Decision, filePath: string = decisionsPath()): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, JSON.stringify(d) + "\n", "utf8");
}

/** Append that never throws: a decision-log write failure (unwritable
 * path, disk full) must not fail a scored verdict, skip its anchor, or
 * kill a watch-mode cycle. Logs to stderr and reports false instead. */
export async function appendDecisionSafe(
  d: Decision,
  filePath: string = decisionsPath(),
): Promise<boolean> {
  try {
    await appendDecision(d, filePath);
    return true;
  } catch (err) {
    console.error(`[sentinel] decision log write failed: ${(err as Error).message}`);
    return false;
  }
}

/** Newest-first. Malformed lines are skipped, never fatal. */
export async function loadDecisions(limit = 100, filePath: string = decisionsPath()): Promise<Decision[]> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch {
    return [];
  }
  const out: Decision[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      // Judge-proof audit (12 Dec): valid-JSON-but-not-a-decision lines
      // (`123`, `"x"`, a nested-object detail from corruption) used to
      // reach the dashboard and 500 the page. Keep only real decisions.
      // The type must also be a known DecisionType (13 Dec judge-probe
      // review): "__proto__"/"constructor" types survived the detail
      // check and resolved through Object.prototype in the dashboard's
      // label lookup, 500ing the page — unknown types are not decisions.
      if (
        !!parsed &&
        typeof parsed === "object" &&
        typeof (parsed as Decision).detail === "string" &&
        DECISION_TYPES.has((parsed as Decision).type)
      ) {
        out.push(parsed as Decision);
      }
    } catch {
      // skip a torn final line from a killed process
    }
  }
  return out.reverse().slice(0, limit);
}
