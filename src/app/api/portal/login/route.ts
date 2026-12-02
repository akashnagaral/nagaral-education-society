import { NextResponse } from "next/server";
import { applySessionCookie } from "@/lib/portal-session";
import { findUser, toSessionUser } from "@/lib/portal-users";

// Light brute-force guard (per server instance). 8 wrong tries / 15 min per IP + email.
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 8;

function throttleKey(request: Request, username: string) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return `${ip}|${username}`;
}

function isBlocked(key: string) {
  const entry = attempts.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    attempts.delete(key);
    return false;
  }
  return entry.count >= MAX_TRIES;
}

function recordFailure(key: string) {
  const entry = attempts.get(key);
  if (!entry || Date.now() - entry.first > WINDOW_MS) {
    attempts.set(key, { count: 1, first: Date.now() });
  } else {
    entry.count += 1;
  }
}

export async function POST(request: Request) {
  let body: { username?: string; password?: string } = {};
  try {
    body = (await request.json()) as { username?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const username = (body.username ?? "").trim().toLowerCase();
  const password = body.password ?? "";

  const key = throttleKey(request, username);
  if (isBlocked(key)) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait 15 minutes and try again." },
      { status: 429 },
    );
  }

  const user = findUser(username, password);
  if (!user) {
    recordFailure(key);
    return NextResponse.json({ error: "Invalid username or password" }, { status: 401 });
  }
  attempts.delete(key);

  const session = toSessionUser(user);
  const redirect = session.role === "ceo" ? "/finance" : "/portal";
  const response = NextResponse.json({ redirect, user: session });
  return applySessionCookie(response, session, request);
}
