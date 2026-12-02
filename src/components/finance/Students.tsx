"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  CLASS_LEVELS,
  classLabel,
  FIN_COLLEGES,
  formatDate,
  formatRupees,
  PAY_MODES,
  type ClassLevelFin,
  type FinCollege,
  type PayMode,
  type PaymentRow,
  type StudentRow,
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

function todayLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

type StudentForm = {
  name: string;
  classLevel: ClassLevelFin;
  combination: string;
  parentName: string;
  phone: string;
  totalFee: string;
  notes: string;
  paidNow: string;
  paidOn: string;
};

const emptyStudent = (): StudentForm => ({
  name: "",
  classLevel: "pu1",
  combination: "PCMB",
  parentName: "",
  phone: "",
  totalFee: "",
  notes: "",
  paidNow: "",
  paidOn: todayLocal(),
});

type PaymentForm = {
  amount: string;
  paidOn: string;
  mode: PayMode;
  receiptNo: string;
  note: string;
};

const emptyPayment = (): PaymentForm => ({
  amount: "",
  paidOn: todayLocal(),
  mode: "cash",
  receiptNo: "",
  note: "",
});

export function Students({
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
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<"all" | ClassLevelFin>("all");
  const [pendingOnly, setPendingOnly] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState<StudentForm>(emptyStudent);
  const [busy, setBusy] = useState(false);

  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<StudentForm>(emptyStudent);
  const [payForm, setPayForm] = useState<PaymentForm>(emptyPayment);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentEdit, setPaymentEdit] = useState<PaymentForm>(emptyPayment);

  const collegeLabel = FIN_COLLEGES.find((c) => c.id === college)?.label ?? college;

  // Buttons call reload(); the effect below does the fetching.
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    api<{ students: StudentRow[] }>(
      `/api/finance/students?college=${college}&year=${encodeURIComponent(year)}`,
    )
      .then((data) => {
        if (cancelled) return;
        setStudents(data.students);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message || "Could not load students");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [college, year, reloadKey]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== "all" && s.classLevel !== classFilter) return false;
      if (pendingOnly && s.pending <= 0) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.phone.includes(q) ||
        s.parentName.toLowerCase().includes(q)
      );
    });
  }, [students, search, classFilter, pendingOnly]);

  const totals = useMemo(
    () => ({
      fee: shown.reduce((sum, s) => sum + s.totalFee, 0),
      paid: shown.reduce((sum, s) => sum + s.paid, 0),
      pending: shown.reduce((sum, s) => sum + s.pending, 0),
    }),
    [shown],
  );

  function report(result: ChangeResult, doneText: string) {
    setMessage(result.applied ? doneText : "Sent to the CEO for approval. It will change once approved.");
  }

  async function guard(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function addStudent(e: React.FormEvent) {
    e.preventDefault();
    await guard(async () => {
      const created = await api<{ student: StudentRow }>("/api/finance/students", {
        method: "POST",
        body: JSON.stringify({
          college,
          academicYear: year,
          name: addForm.name,
          classLevel: addForm.classLevel,
          combination: addForm.combination,
          parentName: addForm.parentName,
          phone: addForm.phone,
          totalFee: addForm.totalFee,
          notes: addForm.notes,
        }),
      });
      if (Number(addForm.paidNow) > 0) {
        await api("/api/finance/payments", {
          method: "POST",
          body: JSON.stringify({
            studentId: created.student.id,
            amount: addForm.paidNow,
            paidOn: addForm.paidOn,
            mode: "cash",
          }),
        });
      }
      setAddForm(emptyStudent());
      setShowAdd(false);
      setMessage(`${created.student.name} added.`);
      reload();
      onChanged();
    });
  }

  function startEdit(s: StudentRow) {
    setEditingId(s.id);
    setEditForm({
      name: s.name,
      classLevel: s.classLevel,
      combination: s.combination,
      parentName: s.parentName,
      phone: s.phone,
      totalFee: String(s.totalFee),
      notes: s.notes,
      paidNow: "",
      paidOn: todayLocal(),
    });
  }

  async function saveEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    await guard(async () => {
      const result = await api<ChangeResult>(`/api/finance/students/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editForm.name,
          classLevel: editForm.classLevel,
          combination: editForm.combination,
          parentName: editForm.parentName,
          phone: editForm.phone,
          totalFee: editForm.totalFee,
          notes: editForm.notes,
        }),
      });
      setEditingId(null);
      report(result, "Student updated.");
      reload();
      onChanged();
    });
  }

  async function deleteStudent(s: StudentRow) {
    const warning = isCeo
      ? `Delete ${s.name} and all their payments? This cannot be undone.`
      : `Ask the CEO to delete ${s.name} and all their payments?`;
    if (!confirm(warning)) return;
    await guard(async () => {
      const result = await api<ChangeResult>(`/api/finance/students/${s.id}`, { method: "DELETE" });
      report(result, "Student deleted.");
      reload();
      onChanged();
    });
  }

  async function addPayment(e: React.FormEvent, studentId: string) {
    e.preventDefault();
    await guard(async () => {
      await api("/api/finance/payments", {
        method: "POST",
        body: JSON.stringify({ studentId, ...payForm }),
      });
      setPayForm(emptyPayment());
      setMessage("Payment recorded.");
      reload();
      onChanged();
    });
  }

  function startPaymentEdit(p: PaymentRow) {
    setEditingPaymentId(p.id);
    setPaymentEdit({
      amount: String(p.amount),
      paidOn: p.paidOn,
      mode: p.mode,
      receiptNo: p.receiptNo,
      note: p.note,
    });
  }

  async function savePaymentEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    await guard(async () => {
      const result = await api<ChangeResult>(`/api/finance/payments/${id}`, {
        method: "PATCH",
        body: JSON.stringify(paymentEdit),
      });
      setEditingPaymentId(null);
      report(result, "Payment updated.");
      reload();
      onChanged();
    });
  }

  async function deletePayment(p: PaymentRow) {
    const warning = isCeo
      ? `Delete this ${formatRupees(p.amount)} payment? This cannot be undone.`
      : `Ask the CEO to delete this ${formatRupees(p.amount)} payment?`;
    if (!confirm(warning)) return;
    await guard(async () => {
      const result = await api<ChangeResult>(`/api/finance/payments/${p.id}`, { method: "DELETE" });
      report(result, "Payment deleted.");
      reload();
      onChanged();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl text-cream">{collegeLabel}</h2>
          <p className="text-sm text-muted">
            Academic year {year} · {students.length} students
          </p>
        </div>
        <button type="button" className={primaryBtn} onClick={() => setShowAdd((v) => !v)}>
          {showAdd ? "Close" : "+ Add student"}
        </button>
      </div>

      {isCeo ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Total fees" value={formatRupees(totals.fee)} hint={shown.length === students.length ? undefined : "filtered"} />
          <Stat label="Collected" value={formatRupees(totals.paid)} tone="good" />
          <Stat label="Pending" value={formatRupees(totals.pending)} tone="warn" />
        </div>
      ) : null}

      {error ? <Notice kind="error">{error}</Notice> : null}
      {message ? <Notice kind="ok">{message}</Notice> : null}

      {showAdd ? (
        <form onSubmit={addStudent} className="space-y-4 border border-gold/40 bg-ink-soft/50 p-5">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-gold">New student</p>
          <StudentFields form={addForm} setForm={setAddForm} withPayment />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy ? "Saving…" : "Save student"}
            </button>
            <button type="button" className={ghostBtn} onClick={() => setShowAdd(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, parent or phone"
          className="w-full max-w-xs border border-line bg-ink px-3 py-2 text-sm text-cream outline-none focus:border-gold"
          aria-label="Search students"
        />
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value as "all" | ClassLevelFin)}
          className="border border-line bg-ink px-3 py-2 text-sm text-cream outline-none focus:border-gold"
          aria-label="Filter by class"
        >
          <option value="all">All classes</option>
          {CLASS_LEVELS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-cream/85">
          <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />
          Pending only
        </label>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading students…</p>
      ) : shown.length === 0 ? (
        <p className="border border-line px-4 py-8 text-center text-sm text-muted">
          {students.length === 0
            ? "No students for this year yet. Add the first one above."
            : "No students match your filters."}
        </p>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-ink-soft/80 text-[11px] uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Student</th>
                <th className="px-3 py-3 font-medium">Class</th>
                <th className="px-3 py-3 text-right font-medium">Total fee</th>
                <th className="px-3 py-3 text-right font-medium">Paid</th>
                <th className="px-3 py-3 text-right font-medium">Pending</th>
                <th className="px-3 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => {
                const open = openId === s.id;
                return (
                  <Fragment key={s.id}>
                    <tr className="border-t border-line/70 align-top hover:bg-ink-soft/40">
                      <td className="px-3 py-3">
                        <p className="font-medium text-cream">{s.name}</p>
                        <p className="text-xs text-muted">
                          {[s.parentName, s.phone].filter(Boolean).join(" · ") || "—"}
                        </p>
                        {s.hasPendingRequest ? (
                          <p className="mt-1 inline-block bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
                            Awaiting CEO approval
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-cream/85">
                        {classLabel(s.classLevel)}
                        {s.combination ? <span className="text-muted"> · {s.combination}</span> : null}
                      </td>
                      <td className="px-3 py-3 text-right text-cream">{formatRupees(s.totalFee)}</td>
                      <td className="px-3 py-3 text-right text-emerald-500">{formatRupees(s.paid)}</td>
                      <td className={`px-3 py-3 text-right ${s.pending > 0 ? "text-gold" : "text-muted"}`}>
                        {s.pending > 0 ? formatRupees(s.pending) : "Cleared"}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          className={ghostBtn}
                          onClick={() => {
                            setOpenId(open ? null : s.id);
                            setEditingId(null);
                            setEditingPaymentId(null);
                            setPayForm(emptyPayment());
                          }}
                          aria-expanded={open}
                        >
                          {open ? "Close" : "Open"}
                        </button>
                      </td>
                    </tr>

                    {open ? (
                      <tr className="border-t border-line/70 bg-ink-soft/30">
                        <td colSpan={6} className="px-3 py-5 sm:px-5">
                          <div className="space-y-6">
                            {editingId === s.id ? (
                              <form onSubmit={(e) => void saveEdit(e, s.id)} className="space-y-4 border border-line p-4">
                                <p className="text-xs font-medium uppercase tracking-[0.18em] text-gold">
                                  Edit student{!isCeo ? " (needs CEO approval)" : ""}
                                </p>
                                <StudentFields form={editForm} setForm={setEditForm} />
                                <div className="flex gap-2">
                                  <button type="submit" disabled={busy} className={primaryBtn}>
                                    {isCeo ? "Save changes" : "Send for approval"}
                                  </button>
                                  <button type="button" className={ghostBtn} onClick={() => setEditingId(null)}>
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <button type="button" className={ghostBtn} onClick={() => startEdit(s)} disabled={s.hasPendingRequest && !isCeo}>
                                  Edit details
                                </button>
                                <button type="button" className={dangerBtn} onClick={() => void deleteStudent(s)} disabled={s.hasPendingRequest && !isCeo}>
                                  Delete student
                                </button>
                                {!isCeo ? (
                                  <span className="text-xs text-muted">Edits and deletes are sent to the CEO to approve.</span>
                                ) : null}
                                {s.notes ? <span className="text-xs text-muted">Note: {s.notes}</span> : null}
                              </div>
                            )}

                            <div>
                              <p className="text-xs font-medium uppercase tracking-[0.18em] text-gold">Payments</p>
                              {s.payments.length === 0 ? (
                                <p className="mt-2 text-sm text-muted">No payments recorded yet.</p>
                              ) : (
                                <ul className="mt-3 divide-y divide-line/70 border border-line">
                                  {s.payments.map((p) =>
                                    editingPaymentId === p.id ? (
                                      <li key={p.id} className="p-4">
                                        <form onSubmit={(e) => void savePaymentEdit(e, p.id)} className="space-y-3">
                                          <PaymentFields form={paymentEdit} setForm={setPaymentEdit} />
                                          <div className="flex gap-2">
                                            <button type="submit" disabled={busy} className={primaryBtn}>
                                              {isCeo ? "Save" : "Send for approval"}
                                            </button>
                                            <button type="button" className={ghostBtn} onClick={() => setEditingPaymentId(null)}>
                                              Cancel
                                            </button>
                                          </div>
                                        </form>
                                      </li>
                                    ) : (
                                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                                        <div>
                                          <p className="text-cream">
                                            <span className="font-medium text-emerald-500">{formatRupees(p.amount)}</span>
                                            <span className="text-muted"> · {formatDate(p.paidOn)} · {PAY_MODES.find((m) => m.id === p.mode)?.label}</span>
                                          </p>
                                          {p.receiptNo || p.note ? (
                                            <p className="text-xs text-muted">
                                              {[p.receiptNo ? `Receipt ${p.receiptNo}` : "", p.note].filter(Boolean).join(" · ")}
                                            </p>
                                          ) : null}
                                        </div>
                                        <div className="flex gap-2">
                                          <button type="button" className={ghostBtn} onClick={() => startPaymentEdit(p)} disabled={s.hasPendingRequest && !isCeo}>
                                            Edit
                                          </button>
                                          <button type="button" className={dangerBtn} onClick={() => void deletePayment(p)} disabled={s.hasPendingRequest && !isCeo}>
                                            Delete
                                          </button>
                                        </div>
                                      </li>
                                    ),
                                  )}
                                </ul>
                              )}
                            </div>

                            <form onSubmit={(e) => void addPayment(e, s.id)} className="space-y-3 border border-line p-4">
                              <p className="text-xs font-medium uppercase tracking-[0.18em] text-gold">Record a payment</p>
                              <PaymentFields form={payForm} setForm={setPayForm} />
                              <button type="submit" disabled={busy} className={primaryBtn}>
                                {busy ? "Saving…" : "Add payment"}
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StudentFields({
  form,
  setForm,
  withPayment = false,
}: {
  form: StudentForm;
  setForm: (f: StudentForm) => void;
  withPayment?: boolean;
}) {
  const set = <K extends keyof StudentForm>(key: K, value: StudentForm[K]) =>
    setForm({ ...form, [key]: value });
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Student name">
        <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} />
      </Field>
      <Field label="Class">
        <select className={inputClass} value={form.classLevel} onChange={(e) => set("classLevel", e.target.value as ClassLevelFin)}>
          {CLASS_LEVELS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Combination">
        <input className={inputClass} value={form.combination} onChange={(e) => set("combination", e.target.value)} list="combos" maxLength={20} />
        <datalist id="combos">
          <option value="PCMB" />
          <option value="PCMCS" />
        </datalist>
      </Field>
      <Field label="Parent name">
        <input className={inputClass} value={form.parentName} onChange={(e) => set("parentName", e.target.value)} maxLength={120} />
      </Field>
      <Field label="Phone">
        <input className={inputClass} value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" maxLength={15} />
      </Field>
      <Field label="Total fee (₹)">
        <input className={inputClass} value={form.totalFee} onChange={(e) => set("totalFee", e.target.value)} inputMode="decimal" required />
      </Field>
      <Field label="Notes" className="sm:col-span-2 lg:col-span-3">
        <input className={inputClass} value={form.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
      </Field>
      {withPayment ? (
        <>
          <Field label="Paid so far (₹, optional)">
            <input className={inputClass} value={form.paidNow} onChange={(e) => set("paidNow", e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Payment date">
            <input type="date" className={inputClass} value={form.paidOn} onChange={(e) => set("paidOn", e.target.value)} />
          </Field>
        </>
      ) : null}
    </div>
  );
}

function PaymentFields({
  form,
  setForm,
}: {
  form: PaymentForm;
  setForm: (f: PaymentForm) => void;
}) {
  const set = <K extends keyof PaymentForm>(key: K, value: PaymentForm[K]) =>
    setForm({ ...form, [key]: value });
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label="Amount (₹)">
        <input className={inputClass} value={form.amount} onChange={(e) => set("amount", e.target.value)} inputMode="decimal" required />
      </Field>
      <Field label="Date">
        <input type="date" className={inputClass} value={form.paidOn} onChange={(e) => set("paidOn", e.target.value)} required />
      </Field>
      <Field label="Mode">
        <select className={inputClass} value={form.mode} onChange={(e) => set("mode", e.target.value as PayMode)}>
          {PAY_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Receipt no">
        <input className={inputClass} value={form.receiptNo} onChange={(e) => set("receiptNo", e.target.value)} maxLength={40} />
      </Field>
      <Field label="Note">
        <input className={inputClass} value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={300} />
      </Field>
    </div>
  );
}
