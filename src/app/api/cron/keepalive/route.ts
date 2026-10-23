import { NextResponse } from "next/server";
import { pingSupabase } from "@/lib/keepalive";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function allowed(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (secret && auth === `Bearer ${secret}`) return true;
  const agent = request.headers.get("user-agent") || "";
  return agent.toLowerCase().includes("vercel-cron");
}

export async function GET(request: Request) {
  if (!allowed(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await pingSupabase();
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
