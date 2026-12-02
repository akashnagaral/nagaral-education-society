"use client";

import type { ReactNode } from "react";

export const inputClass =
  "mt-1 w-full border border-line bg-ink px-3 py-2 text-sm text-cream outline-none focus:border-gold";

export const labelClass = "text-[11px] uppercase tracking-[0.14em] text-muted";

export const primaryBtn =
  "bg-gold px-4 py-2 text-sm font-semibold text-on-gold hover:bg-gold-bright disabled:opacity-60";

export const ghostBtn =
  "border border-line px-3 py-1.5 text-sm text-cream hover:border-gold hover:text-gold disabled:opacity-60";

export const dangerBtn =
  "border border-red-400/50 px-3 py-1.5 text-sm text-red-300 hover:bg-red-400/10 disabled:opacity-60";

/** Calls a finance API route and throws an Error carrying the server's message. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  let data: unknown = {};
  try {
    data = await res.json();
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const message = (data as { error?: string }).error || "Something went wrong";
    throw new Error(message);
  }
  return data as T;
}

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  );
}

export function Stat({
  label,
  value,
  tone = "default",
  hint,
}: {
  label: string;
  value: string;
  tone?: "default" | "good" | "warn" | "bad";
  hint?: string;
}) {
  const color =
    tone === "good" ? "text-emerald-500" : tone === "warn" ? "text-gold" : tone === "bad" ? "text-red-400" : "text-cream";
  return (
    <div className="border border-line bg-ink-soft/60 px-4 py-4">
      <p className={labelClass}>{label}</p>
      <p className={`mt-2 font-[family-name:var(--font-display)] text-2xl sm:text-3xl ${color}`}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="h-2 w-full bg-line/60" role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-2 bg-gold" style={{ width: `${p}%` }} />
    </div>
  );
}

export function Notice({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return (
    <p className={`text-sm ${kind === "error" ? "text-red-300" : "text-gold"}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}
