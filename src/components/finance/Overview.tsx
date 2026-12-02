"use client";

import { useEffect, useState } from "react";
import {
  classLabel,
  FIN_COLLEGES,
  formatRupees,
  type FinanceSummary,
} from "@/lib/finance-types";
import { api, Notice, ProgressBar, Stat } from "@/components/finance/ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthLabel(key: string) {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y.slice(2)}`;
}

export function Overview({
  year,
  refreshKey,
  onOpenApprovals,
}: {
  year: string;
  refreshKey: number;
  onOpenApprovals: () => void;
}) {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<{ summary: FinanceSummary }>(`/api/finance/summary?year=${encodeURIComponent(year)}`)
      .then((d) => {
        if (cancelled) return;
        setSummary(d.summary);
        setError("");
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [year, refreshKey]);

  if (error) return <Notice kind="error">{error}</Notice>;
  if (!summary) return <p className="text-sm text-muted">Loading overview…</p>;

  const { totals } = summary;
  const rate = totals.totalFee > 0 ? (totals.collected / totals.totalFee) * 100 : 0;
  const maxMonth = Math.max(1, ...summary.monthly.flatMap((m) => [m.collected, m.expenses]));
  const maxCat = Math.max(1, ...summary.expensesByCategory.map((c) => c.amount));

  return (
    <div className="space-y-10">
      {summary.pendingRequests > 0 ? (
        <button
          type="button"
          onClick={onOpenApprovals}
          className="flex w-full items-center justify-between gap-3 border border-gold/60 bg-gold/10 px-4 py-3 text-left text-sm text-cream hover:bg-gold/15"
        >
          <span>
            <strong className="text-gold">{summary.pendingRequests}</strong> change
            {summary.pendingRequests === 1 ? "" : "s"} waiting for your approval
          </span>
          <span className="text-gold">Review →</span>
        </button>
      ) : null}

      <section>
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">
          Both colleges · {summary.academicYear}
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Total fees" value={formatRupees(totals.totalFee)} hint={`${totals.students} students`} />
          <Stat label="Collected" value={formatRupees(totals.collected)} tone="good" hint={`${rate.toFixed(0)}% of total`} />
          <Stat label="Pending" value={formatRupees(totals.pending)} tone="warn" />
          <Stat
            label="Spent"
            value={formatRupees(totals.expenses + totals.salaries)}
            hint={`Incl. salaries ${formatRupees(totals.salaries)} · Net ${formatRupees(totals.net)}`}
            tone={totals.net < 0 ? "bad" : "default"}
          />
        </div>
        <div className="mt-4">
          <ProgressBar percent={rate} />
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        {summary.colleges.map((c) => {
          const label = FIN_COLLEGES.find((f) => f.id === c.college)?.label ?? c.college;
          const pct = c.totalFee > 0 ? (c.collected / c.totalFee) * 100 : 0;
          return (
            <article key={c.college} className="border border-line bg-ink-soft/50 p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-[family-name:var(--font-display)] text-xl text-cream">{label}</h3>
                <span className="text-xs text-muted">{c.students} students</span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted">Total fees</dt>
                  <dd className="text-cream">{formatRupees(c.totalFee)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Collected</dt>
                  <dd className="text-emerald-500">{formatRupees(c.collected)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Pending</dt>
                  <dd className="text-gold">{formatRupees(c.pending)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Spent</dt>
                  <dd className="text-cream">{formatRupees(c.expenses + c.salaries)}</dd>
                  {c.salaries > 0 ? (
                    <dd className="text-xs text-muted">of which salaries {formatRupees(c.salaries)}</dd>
                  ) : null}
                </div>
              </dl>
              <div className="mt-4">
                <ProgressBar percent={pct} />
                <p className="mt-1 text-xs text-muted">{pct.toFixed(0)}% collected</p>
              </div>

              <div className="mt-5 space-y-1 border-t border-line pt-4 text-sm">
                {c.byClass.map((b) => (
                  <p key={b.classLevel} className="flex justify-between text-cream/85">
                    <span>
                      {classLabel(b.classLevel)} · {b.students} students
                    </span>
                    <span>
                      {formatRupees(b.collected)} / {formatRupees(b.totalFee)}
                    </span>
                  </p>
                ))}
              </div>

              {c.topPending.length > 0 ? (
                <div className="mt-5 border-t border-line pt-4">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Highest pending</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {c.topPending.map((s) => (
                      <li key={s.id} className="flex justify-between gap-3 text-cream/90">
                        <span className="truncate">
                          {s.name} <span className="text-muted">· {classLabel(s.classLevel)}</span>
                        </span>
                        <span className="shrink-0 text-gold">{formatRupees(s.pending)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="border border-line bg-ink-soft/50 p-5">
          <h3 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Month by month</h3>
          {summary.monthly.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No payments or expenses yet.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {summary.monthly.map((m) => (
                <li key={m.month}>
                  <div className="flex justify-between text-xs text-muted">
                    <span>{monthLabel(m.month)}</span>
                    <span>
                      <span className="text-emerald-500">{formatRupees(m.collected)}</span>
                      {" in · "}
                      <span className="text-cream">{formatRupees(m.expenses)}</span> out
                    </span>
                  </div>
                  <div className="mt-1 space-y-1">
                    <div className="h-1.5 bg-emerald-500/80" style={{ width: `${(m.collected / maxMonth) * 100}%` }} />
                    <div className="h-1.5 bg-gold/80" style={{ width: `${(m.expenses / maxMonth) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-[11px] text-muted">Green = fees collected · Gold = money spent</p>
        </div>

        <div className="border border-line bg-ink-soft/50 p-5">
          <h3 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Where money is spent</h3>
          {summary.expensesByCategory.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No expenses recorded for this year.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {summary.expensesByCategory.map((c) => (
                <li key={c.category}>
                  <div className="flex justify-between text-sm text-cream/90">
                    <span>{c.category}</span>
                    <span>{formatRupees(c.amount)}</span>
                  </div>
                  <div className="mt-1 h-1.5 bg-gold/80" style={{ width: `${(c.amount / maxCat) * 100}%` }} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
