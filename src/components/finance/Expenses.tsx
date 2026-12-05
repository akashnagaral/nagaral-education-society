"use client";

import { useEffect, useMemo, useState } from "react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_OTHER,
  formatDate,
  formatRupees,
  FIN_COLLEGES,
  type ExpenseRow,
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

type Form = {
  college: string;
  spentOn: string;
  /** One of the fixed dropdown values (including Others) */
  categoryPick: string;
  /** Required when categoryPick is Others */
  otherFor: string;
  amount: string;
  description: string;
};

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const empty = (): Form => ({
  college: "common",
  spentOn: todayLocal(),
  categoryPick: EXPENSE_CATEGORIES[0],
  otherFor: "",
  amount: "",
  description: "",
});

function collegeName(id: string) {
  if (id === "common") return "Both / common";
  return FIN_COLLEGES.find((c) => c.id === id)?.label ?? id;
}

function formFromRow(row: ExpenseRow): Form {
  const known = (EXPENSE_CATEGORIES as readonly string[]).includes(row.category);
  return {
    college: row.college,
    spentOn: row.spentOn,
    categoryPick: known ? row.category : EXPENSE_OTHER,
    otherFor: known ? "" : row.category,
    amount: String(row.amount),
    description: row.description,
  };
}

function payloadFromForm(form: Form, year: string) {
  const isOther = form.categoryPick === EXPENSE_OTHER;
  return {
    college: form.college,
    spentOn: form.spentOn,
    category: isOther ? EXPENSE_OTHER : form.categoryPick,
    otherFor: isOther ? form.otherFor : undefined,
    amount: form.amount,
    description: form.description,
    academicYear: year,
  };
}

type ChangeResult = { applied: boolean; requestId?: string };

const SENT = "Sent to the CEO for approval. It will change once approved.";

export function Expenses({
  year,
  isCeo,
  onChanged,
}: {
  year: string;
  isCeo: boolean;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState<Form>(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    api<{ expenses: ExpenseRow[] }>(`/api/finance/expenses?year=${encodeURIComponent(year)}`)
      .then((data) => {
        if (cancelled) return;
        setRows(data.expenses);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message || "Could not load expenses");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, reloadKey]);

  const total = useMemo(() => rows.reduce((s, r) => s + r.amount, 0), [rows]);
  const isOther = form.categoryPick === EXPENSE_OTHER;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (editingId) {
        const result = await api<ChangeResult>(`/api/finance/expenses/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payloadFromForm(form, year)),
        });
        setMessage(result.applied ? "Expense updated." : SENT);
      } else {
        await api("/api/finance/expenses", {
          method: "POST",
          body: JSON.stringify(payloadFromForm(form, year)),
        });
        setMessage("Expense added.");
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

  async function remove(row: ExpenseRow) {
    const warning = isCeo
      ? `Delete this ${formatRupees(row.amount)} expense? This cannot be undone.`
      : `Ask the CEO to delete this ${formatRupees(row.amount)} expense?`;
    if (!confirm(warning)) return;
    setError("");
    setMessage("");
    try {
      const result = await api<ChangeResult>(`/api/finance/expenses/${row.id}`, { method: "DELETE" });
      setMessage(result.applied ? "Expense deleted." : SENT);
      reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  function startEdit(row: ExpenseRow) {
    setEditingId(row.id);
    setForm(formFromRow(row));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-6">
      {isCeo ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label={`Spent in ${year}`} value={formatRupees(total)} />
        </div>
      ) : (
        <p className="text-sm text-muted">
          Add money spent for your college. You see only the entries you added in the last 7 days.
          Edits and deletes are sent to the CEO to approve. College totals stay with the CEO.
        </p>
      )}

      <form onSubmit={submit} className="space-y-4 border border-line bg-ink-soft/50 p-5">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-gold">
          {editingId ? `Edit expense${!isCeo ? " (needs CEO approval)" : ""}` : "Add expense"}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {isCeo ? (
            <Field label="For">
              <select
                className={inputClass}
                value={form.college}
                onChange={(e) => setForm({ ...form, college: e.target.value })}
              >
                <option value="common">Both / common</option>
                {FIN_COLLEGES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Date">
            <input
              type="date"
              className={inputClass}
              value={form.spentOn}
              onChange={(e) => setForm({ ...form, spentOn: e.target.value })}
              required
            />
          </Field>
          <Field label="Expense type">
            <select
              className={inputClass}
              value={form.categoryPick}
              onChange={(e) => setForm({ ...form, categoryPick: e.target.value, otherFor: "" })}
              required
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          {isOther ? (
            <Field label="Expense for">
              <input
                className={inputClass}
                value={form.otherFor}
                onChange={(e) => setForm({ ...form, otherFor: e.target.value })}
                placeholder="What was this spent on?"
                required
                maxLength={60}
              />
            </Field>
          ) : null}
          <Field label="Amount (₹)">
            <input
              className={inputClass}
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              inputMode="decimal"
              required
            />
          </Field>
          <Field label="Details (optional)" className={isOther ? "sm:col-span-2" : undefined}>
            <input
              className={inputClass}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              maxLength={300}
              placeholder="Paid to, receipt no…"
            />
          </Field>
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "Saving…" : editingId ? (isCeo ? "Save changes" : "Send for approval") : "Add expense"}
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

      {loading ? (
        <p className="text-sm text-muted">Loading expenses…</p>
      ) : rows.length === 0 ? (
        <p className="border border-line px-4 py-8 text-center text-sm text-muted">
          {isCeo ? `No expenses recorded for ${year}.` : "No expenses you added in the last 7 days."}
        </p>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-ink-soft/80 text-[11px] uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Date</th>
                {isCeo ? <th className="px-3 py-3 font-medium">For</th> : null}
                <th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 font-medium">Details</th>
                <th className="px-3 py-3 text-right font-medium">Amount</th>
                <th className="px-3 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line/70">
                  <td className="px-3 py-3 text-cream/85">{formatDate(r.spentOn)}</td>
                  {isCeo ? <td className="px-3 py-3 text-cream/85">{collegeName(r.college)}</td> : null}
                  <td className="px-3 py-3 text-cream">{r.category}</td>
                  <td className="px-3 py-3 text-muted">
                    {r.description || "—"}
                    {r.hasPendingRequest ? (
                      <p className="mt-1 inline-block bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
                        Awaiting CEO approval
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-right text-cream">{formatRupees(r.amount)}</td>
                  <td className="px-3 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        className={ghostBtn}
                        onClick={() => startEdit(r)}
                        disabled={r.hasPendingRequest && !isCeo}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={dangerBtn}
                        onClick={() => void remove(r)}
                        disabled={r.hasPendingRequest && !isCeo}
                      >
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
