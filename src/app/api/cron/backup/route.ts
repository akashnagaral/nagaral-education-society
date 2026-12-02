import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { exportEverything } from "@/lib/finance";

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

/**
 * Full copy of the fees data as JSON, for the nightly backup job that runs in the
 * private `nes-fees-backup` GitHub repo. Requires `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(request: Request) {
  if (!authorised(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const data = await exportEverything();
    return new NextResponse(JSON.stringify(data), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backup failed";
    console.error("backup export failed:", message);
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
