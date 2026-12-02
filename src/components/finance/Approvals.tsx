"use client";

import { useEffect, useState } from "react";
import { FIN_COLLEGES, type ChangeRequestRow } from "@/lib/finance-types";
import { api, dangerBtn, ghostBtn, inputClass, Notice, primaryBtn } from "@/components/finance/ui";

function when(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function Approvals({
  isCeo,
  onChanged,
}: {
  isCeo: boolean;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<ChangeRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const load = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    api<{ requests: ChangeRequestRow[] }>("/api/finance/requests")
      .then((data) => {
        if (cancelled) return;
        setRows(data.requests);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message || "Could not load requests");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  async function decide(id: string, decision: "approve" | "reject") {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      const result = await api<{ status: string }>(`/api/finance/requests/${id}`, {
        method: "POST",
        body: JSON.stringify({ decision, note: notes[id] ?? "" }),
      });
      setMessage(result.status === "approved" ? "Approved and applied." : "Rejected. Nothing was changed.");
      load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save decision");
    } finally {
      setBusyId(null);
    }
  }

  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");

  if (loading) return <p className="text-sm text-muted">Loading requests…</p>;

  return (
    <div className="space-y-8">
      {error ? <Notice kind="error">{error}</Notice> : null}
      {message ? <Notice kind="ok">{message}</Notice> : null}

      <section>
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">
          {isCeo ? "Waiting for your approval" : "Waiting for CEO approval"} ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p className="mt-3 border border-line px-4 py-8 text-center text-sm text-muted">Nothing waiting.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {pending.map((r) => (
              <li key={r.id} className="border border-gold/40 bg-ink-soft/50 p-4">
                <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-muted">
                  <span className={r.action === "delete" ? "text-red-300" : "text-gold"}>
                    {r.action === "delete" ? "Delete" : "Edit"} {r.entity}
                  </span>
                  <span>· {FIN_COLLEGES.find((c) => c.id === r.college)?.label}</span>
                  <span>· {r.academicYear}</span>
                </div>
                <p className="mt-2 text-sm text-cream">{r.summary}</p>
                <p className="mt-1 text-xs text-muted">
                  Requested by {r.requestedBy} · {when(r.requestedAt)}
                </p>
                {isCeo ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <input
                      className={`${inputClass} !mt-0 max-w-xs`}
                      placeholder="Note (optional)"
                      value={notes[r.id] ?? ""}
                      onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                      maxLength={300}
                      aria-label="Decision note"
                    />
                    <button type="button" className={primaryBtn} disabled={busyId === r.id} onClick={() => void decide(r.id, "approve")}>
                      Approve
                    </button>
                    <button type="button" className={dangerBtn} disabled={busyId === r.id} onClick={() => void decide(r.id, "reject")}>
                      Reject
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Decided</h2>
          <button type="button" className={ghostBtn} onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {done.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No decided requests yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line/70 border border-line">
            {done.map((r) => (
              <li key={r.id} className="px-4 py-3 text-sm">
                <p className="text-cream">{r.summary}</p>
                <p className="mt-1 text-xs text-muted">
                  <span className={r.status === "approved" ? "text-emerald-500" : "text-red-300"}>
                    {r.status === "approved" ? "Approved" : "Rejected"}
                  </span>
                  {" by "}
                  {r.decidedBy} {r.decidedAt ? `· ${when(r.decidedAt)}` : ""} · requested by {r.requestedBy}
                  {r.decisionNote ? ` · “${r.decisionNote}”` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
