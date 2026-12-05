"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FIN_COLLEGES,
  formatDate,
  formatMonth,
  formatRupees,
  PAY_MODES,
  type FinCollege,
  type PayMode,
  type SalaryRow,
} from "@/lib/finance-types";
import {
  api,
  dangerBtn,
  Field,
  ghostBtn,
  inputClass,
  Notice,
  primaryBtn,
  Stat,
} from "@/components/finance/ui";

type ChangeResult = { applied: boolean; requestId?: string };

type Form = {
  staffName: string;
  designation: string;
  salaryMonth: string;
  amount: string;
  paidOn: string;
  mode: PayMode;
  note: string;
};

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const empty = (): Form => ({
  staffName: "",
  designation: "",
  salaryMonth: todayLocal().slice(0, 7),
  amount: "",
  paidOn: todayLocal(),
  mode: "bank",
  note: "",
});

export function Salaries({
  college,
  year,
  isCeo,
  onChanged,
}: {
  college: FinCollege;
  year: string;
  isCeo: boolean;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<SalaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState<Form>(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  const collegeLabel = FIN_COLLEGES.find((c) => c.id === college)?.label ?? college;

  useEffect(() => {
    let cancelled = false;
    api<{ salaries: SalaryRow[] }>(
      `/api/finance/salaries?college=${college}&year=${encodeURIComponent(year)}`,
    )
      .then((data) => {
        if (cancelled) return;
        setRows(data.salaries);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message || "Could not load salaries");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [college, year, reloadKey]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.staffName.toLowerCase().includes(q) || r.designation.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const total = useMemo(() => shown.reduce((s, r) => s + r.amount, 0), [shown]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (editingId) {
        const result = await api<ChangeResult>(`/api/finance/salaries/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(form),
        });
        setMessage(
          result.applied ? "Salary entry updated." : "Sent to the CEO for approval. It will change once approved.",
        );
      } else {
        await api("/api/finance/salaries", {
          method: "POST",
          body: JSON.stringify({ ...form, college, academicYear: year }),
        });
        setMessage("Salary entry added.");
      }
      setForm(empty());
      setEditingId(null);
      reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: SalaryRow) {
    const warning = isCeo
      ? `Delete ${row.staffName}'s ${formatMonth(row.salaryMonth)} salary entry? This cannot be undone.`
      : `Ask the CEO to delete ${row.staffName}'s ${formatMonth(row.salaryMonth)} salary entry?`;
    if (!confirm(warning)) return;
    setError("");
    setMessage("");
    try {
      const result = await api<ChangeResult>(`/api/finance/salaries/${row.id}`, { method: "DELETE" });
      setMessage(
        result.applied ? "Salary entry deleted." : "Sent to the CEO for approval. It will change once approved.",
      );
      reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  function startEdit(row: SalaryRow) {
    setEditingId(row.id);
    setForm({
      staffName: row.staffName,
      designation: row.designation,
      salaryMonth: row.salaryMonth,
      amount: String(row.amount),
      paidOn: row.paidOn,
      mode: row.mode,
      note: row.note,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-2xl text-cream">
          Staff salaries · {collegeLabel}
        </h2>
        <p className="text-sm text-muted">
          Optional. Record salaries only if you want them in the accounts.
          {!isCeo
            ? " You see only the entries you added in the last 7 days. Edits and deletes are sent to the CEO to approve. College totals stay with the CEO."
            : ""}
        </p>
      </div>

      {isCeo ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label={`Salaries paid · ${year}`}
            value={formatRupees(total)}
            hint={shown.length === rows.length ? `${rows.length} entries` : "filtered"}
          />
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-4 border border-line bg-ink-soft/50 p-5">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-gold">
          {editingId ? `Edit salary entry${!isCeo ? " (needs CEO approval)" : ""}` : "Add salary entry"}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Staff name">
            <input className={inputClass} value={form.staffName} onChange={(e) => setForm({ ...form, staffName: e.target.value })} required maxLength={120} />
          </Field>
          <Field label="Designation">
            <input className={inputClass} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} maxLength={60} placeholder="Lecturer, Lab assistant…" />
          </Field>
          <Field label="Salary for month">
            <input type="month" className={inputClass} value={form.salaryMonth} onChange={(e) => setForm({ ...form, salaryMonth: e.target.value })} required />
          </Field>
          <Field label="Amount (₹)">
            <input className={inputClass} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} inputMode="decimal" required />
          </Field>
          <Field label="Paid on">
            <input type="date" className={inputClass} value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} required />
          </Field>
          <Field label="Mode">
            <select className={inputClass} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as PayMode })}>
              {PAY_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note" className="sm:col-span-2">
            <input className={inputClass} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={300} />
          </Field>
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "Saving…" : editingId ? (isCeo ? "Save changes" : "Send for approval") : "Add entry"}
          </button>
          {editingId ? (
            <button
              type="button"
              className={ghostBtn}
              onClick={() => {
                setEditingId(null);
                setForm(empty());
              }}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </form>

      {error ? <Notice kind="error">{error}</Notice> : null}
      {message ? <Notice kind="ok">{message}</Notice> : null}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search staff"
        className="w-full max-w-xs border border-line bg-ink px-3 py-2 text-sm text-cream outline-none focus:border-gold"
        aria-label="Search staff"
      />

      {loading ? (
        <p className="text-sm text-muted">Loading salaries…</p>
      ) : shown.length === 0 ? (
        <p className="border border-line px-4 py-8 text-center text-sm text-muted">
          {rows.length === 0
            ? isCeo
              ? `No salary entries for ${year} yet.`
              : "No salaries you added in the last 7 days."
            : "No staff match your search."}
        </p>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-ink-soft/80 text-[11px] uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Month</th>
                <th className="px-3 py-3 font-medium">Staff</th>
                <th className="px-3 py-3 font-medium">Paid on</th>
                <th className="px-3 py-3 font-medium">Mode</th>
                <th className="px-3 py-3 text-right font-medium">Amount</th>
                <th className="px-3 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-line/70 align-top">
                  <td className="px-3 py-3 text-cream/85">{formatMonth(r.salaryMonth)}</td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-cream">{r.staffName}</p>
                    <p className="text-xs text-muted">{[r.designation, r.note].filter(Boolean).join(" · ") || "—"}</p>
                    {r.hasPendingRequest ? (
                      <p className="mt-1 inline-block bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
                        Awaiting CEO approval
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-cream/85">{formatDate(r.paidOn)}</td>
                  <td className="px-3 py-3 text-cream/85">{PAY_MODES.find((m) => m.id === r.mode)?.label}</td>
                  <td className="px-3 py-3 text-right text-cream">{formatRupees(r.amount)}</td>
                  <td className="px-3 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button type="button" className={ghostBtn} onClick={() => startEdit(r)} disabled={r.hasPendingRequest && !isCeo}>
                        Edit
                      </button>
                      <button type="button" className={dangerBtn} onClick={() => void remove(r)} disabled={r.hasPendingRequest && !isCeo}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
