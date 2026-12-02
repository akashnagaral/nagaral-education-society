import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** True when the value is a public (publishable / anon) key, not a secret key. */
export function isPublicKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  if (key === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return true;
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: string };
      if (payload.role === "anon") return true;
    } catch {
      // not a readable JWT; treat as a normal key
    }
  }
  return false;
}

/**
 * Service-role client for finance data. Unlike getSupabaseAdmin it NEVER falls back
 * to the public anon key, because finance tables are locked to the service role.
 */
export function getSupabaseService(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^"|"$/g, "");
  if (!url || !key) return null;
  if (isPublicKey(key)) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
