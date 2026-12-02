import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { syncFinanceToSheet } from "@/lib/google-sheets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 24) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Nightly: refresh the CEO's private read-only Google Sheet copy. Needs `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: Request) {
  if (!authorised(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await syncFinanceToSheet();
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sheet sync failed";
    console.error("sheet sync failed:", message);
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
