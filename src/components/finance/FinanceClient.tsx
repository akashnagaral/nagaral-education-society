"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import {
  FIN_COLLEGES,
  isValidAcademicYear,
  type ChangeRequestRow,
  type FinCollege,
} from "@/lib/finance-types";
import { Approvals } from "@/components/finance/Approvals";
import { Expenses } from "@/components/finance/Expenses";
import { Overview } from "@/components/finance/Overview";
import { Salaries } from "@/components/finance/Salaries";
import { Students } from "@/components/finance/Students";
import { Tools } from "@/components/finance/Tools";
import { api, ghostBtn, inputClass, Notice } from "@/components/finance/ui";

type Meta = {
  user: { username: string; displayName: string; role: "ceo" | "admin"; college: FinCollege | null };
  years: string[];
  currentYear: string;
};

type TabId =
  | "overview"
  | "ntss"
  | "nes"
  | "expenses"
  | "salaries"
  | "approvals"
  | "tools"
  | "students";

export function FinanceClient() {
  const router = useRouter();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState("");
  const [year, setYear] = useState("");
  const [extraYears, setExtraYears] = useState<string[]>([]);
  const [newYear, setNewYear] = useState("");
  const [yearError, setYearError] = useState("");
  const [tab, setTab] = useState<TabId>("overview");
  const [salaryCollege, setSalaryCollege] = useState<FinCollege>("ntss");
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    api<Meta>("/api/finance/meta")
      .then((m) => {
        setMeta(m);
        setYear(m.currentYear);
        setTab(m.user.role === "ceo" ? "overview" : "students");
      })
      .catch((e: Error) => {
        if (/sign in|not allowed/i.test(e.message)) router.replace("/login");
        else setError(e.message);
      });
  }, [router]);

  useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    api<{ requests: ChangeRequestRow[] }>("/api/finance/requests")
      .then((data) => {
        if (!cancelled) setPendingCount(data.requests.filter((r) => r.status === "pending").length);
      })
      .catch(() => {
        // the badge is optional
      });
    return () => {
      cancelled = true;
    };
  }, [meta, refreshKey]);

  const changed = useCallback(() => setRefreshKey((k) => k + 1), []);

  async function logout() {
    await fetch("/api/portal/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  function addYear(e: React.FormEvent) {
    e.preventDefault();
    const value = newYear.trim();
    if (!isValidAcademicYear(value)) {
      setYearError('Use a format like "2026-27"');
      return;
    }
    setYearError("");
    setExtraYears((prev) => (prev.includes(value) ? prev : [...prev, value]));
    setYear(value);
    setNewYear("");
  }

  if (error) {
    return (
      <div className="section-pad py-20">
        <div className="mx-auto max-w-xl space-y-3">
          <Notice kind="error">{error}</Notice>
          <Link href="/login" className="text-sm text-gold hover:underline">
            Back to login
          </Link>
        </div>
      </div>
    );
  }
  if (!meta) {
    return <div className="section-pad py-20 text-center text-muted">Loading…</div>;
  }

  const isCeo = meta.user.role === "ceo";
  const allYears = [...new Set([...meta.years, ...extraYears])].sort().reverse();
  const adminCollege = meta.user.college;

  const tabs: { id: TabId; label: string; badge?: number }[] = isCeo
    ? [
        { id: "overview", label: "Overview" },
        { id: "ntss", label: "NTSS Dharwad" },
        { id: "nes", label: "NES Alnavar" },
        { id: "expenses", label: "Expenses" },
        { id: "salaries", label: "Salaries" },
        { id: "approvals", label: "Approvals", badge: pendingCount },
        { id: "tools", label: "Import & backup" },
      ]
    : [
        { id: "students", label: "Students & fees" },
        { id: "expenses", label: "Expenses (last 7 days)" },
        { id: "salaries", label: "Salaries (last 7 days)" },
        { id: "approvals", label: "My requests", badge: pendingCount },
      ];

  return (
    <div className="section-pad section-y">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-gold">
              {isCeo ? "Accounts · confidential" : "Fees & students"}
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl text-cream">
              {meta.user.displayName}
            </h1>
            {!isCeo && adminCollege ? (
              <p className="mt-1 text-sm text-muted">
                {FIN_COLLEGES.find((c) => c.id === adminCollege)?.label}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isCeo ? (
              <Link href="/portal" className={ghostBtn}>
                Documents portal
              </Link>
            ) : null}
            <Link href="/" className={ghostBtn}>
              Website
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="bg-gold px-3 py-2 text-sm font-semibold text-on-gold hover:bg-gold-bright"
            >
              Log out
            </button>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-end gap-4 border border-line bg-ink-soft/40 px-4 py-3">
          <label className="block">
            <span className="text-[11px] uppercase tracking-[0.14em] text-muted">Academic year</span>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="mt-1 block border border-line bg-ink px-3 py-2 text-sm text-cream outline-none focus:border-gold"
            >
              {allYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <form onSubmit={addYear} className="flex items-end gap-2">
            <label className="block">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted">New year</span>
              <input
                value={newYear}
                onChange={(e) => setNewYear(e.target.value)}
                placeholder="2027-28"
                className={`${inputClass} w-28`}
                maxLength={7}
              />
            </label>
            <button type="submit" className={ghostBtn}>
              Add
            </button>
          </form>
          {yearError ? <Notice kind="error">{yearError}</Notice> : null}
        </div>

        <div role="tablist" className="mt-6 flex flex-wrap gap-2 border-b border-line pb-px">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm ${
                tab === t.id ? "border-b-2 border-gold text-gold" : "text-cream/70 hover:text-cream"
              }`}
            >
              {t.label}
              {t.badge ? (
                <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-sm bg-gold px-1.5 text-[10px] font-bold text-on-gold">
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <div className="mt-8">
          {isCeo && tab === "overview" ? (
            <Overview key={year} year={year} refreshKey={refreshKey} onOpenApprovals={() => setTab("approvals")} />
          ) : null}
          {isCeo && (tab === "ntss" || tab === "nes") ? (
            <Students key={`${tab}-${year}`} college={tab} year={year} isCeo onChanged={changed} />
          ) : null}
          {tab === "expenses" ? <Expenses key={`${isCeo}-${year}`} year={year} isCeo={isCeo} onChanged={changed} /> : null}
          {isCeo && tab === "tools" ? <Tools onChanged={changed} /> : null}
          {isCeo && tab === "salaries" ? (
            <div className="space-y-6">
              <div className="flex gap-2" role="group" aria-label="College">
                {FIN_COLLEGES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSalaryCollege(c.id)}
                    aria-pressed={salaryCollege === c.id}
                    className={`px-3 py-1.5 text-sm ${
                      salaryCollege === c.id
                        ? "border border-gold bg-gold/10 text-gold"
                        : "border border-line text-cream/80 hover:border-gold"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <Salaries key={`${salaryCollege}-${year}`} college={salaryCollege} year={year} isCeo onChanged={changed} />
            </div>
          ) : null}
          {!isCeo && tab === "salaries" && adminCollege ? (
            <Salaries
              key={`${adminCollege}-${year}`}
              college={adminCollege}
              year={year}
              isCeo={false}
              onChanged={changed}
            />
          ) : null}
          {!isCeo && tab === "students" && adminCollege ? (
            <Students key={`${adminCollege}-${year}`} college={adminCollege} year={year} isCeo={false} onChanged={changed} />
          ) : null}
          {tab === "approvals" ? <Approvals isCeo={isCeo} onChanged={changed} /> : null}
        </div>
      </div>
    </div>
  );
}
