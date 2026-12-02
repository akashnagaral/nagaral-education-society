"use client";

import { useEffect, useState } from "react";

// One request per page load, shared by every widget that asks.
let cached: Promise<boolean> | null = null;

function checkSignedIn(): Promise<boolean> {
  if (!cached) {
    cached = fetch("/api/portal/me", { cache: "no-store" })
      .then((res) => res.ok)
      .catch(() => false);
  }
  return cached;
}

/** true when a staff or student session is present, false when not, null while checking. */
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    checkSignedIn().then((value) => {
      if (!cancelled) setSignedIn(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return signedIn;
}

/** Staff pages where the public floating widgets get in the way. */
export function isStaffPath(pathname: string): boolean {
  return (
    pathname.startsWith("/portal") || pathname.startsWith("/login") || pathname.startsWith("/finance")
  );
}
