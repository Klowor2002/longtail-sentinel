import { NextResponse } from "next/server";
import { loadDecisions } from "../../../src/lib/decisionlog";

export const dynamic = "force-dynamic";

export async function GET() {
  const decisions = await loadDecisions(100);
  return NextResponse.json({ count: decisions.length, decisions });
}
