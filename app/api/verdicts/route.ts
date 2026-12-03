import { NextResponse } from "next/server";
import { loadVerdicts } from "../../../src/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const verdicts = await loadVerdicts();
  return NextResponse.json({ count: verdicts.length, verdicts });
}
