import { NextResponse } from "next/server";
import { getVerifiedSessionUser } from "@/lib/portal-session";

export async function GET() {
  const user = await getVerifiedSessionUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user });
}
