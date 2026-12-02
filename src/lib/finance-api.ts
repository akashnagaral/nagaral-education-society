import { NextResponse } from "next/server";
import { assertCeo, assertFinanceUser, FinanceError } from "@/lib/finance";
import { getVerifiedSessionUser } from "@/lib/portal-session";
import type { SessionUser } from "@/lib/portal-users";

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function unreachable(message: string) {
  return /fetch failed|ECONNREFUSED|ENOTFOUND|network|timeout|paused|unreachable/i.test(message);
}

/** Block cross-site writes even if a browser sends the cookie. */
function sameOrigin(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new FinanceError("Invalid request");
}

export async function financeRoute(
  request: Request,
  handler: (user: SessionUser) => Promise<unknown>,
  options: { ceoOnly?: boolean } = {},
): Promise<NextResponse> {
  try {
    if (!sameOrigin(request)) throw new FinanceError("Blocked request", 403);
    const session = await getVerifiedSessionUser();
    const user = options.ceoOnly ? assertCeo(session) : assertFinanceUser(session);
    const data = await handler(user);
    if (data instanceof NextResponse) return data;
    return jsonNoStore(data ?? { ok: true });
  } catch (error) {
    if (error instanceof FinanceError) {
      return jsonNoStore({ error: error.message }, error.status);
    }
    const message = error instanceof Error ? error.message : "Something went wrong";
    console.error("finance route error:", message);
    return jsonNoStore(
      {
        error: unreachable(message)
          ? "The database is unreachable. If your Supabase project is paused, open the Supabase dashboard and click Resume."
          : "Something went wrong. Please try again.",
      },
      503,
    );
  }
}
