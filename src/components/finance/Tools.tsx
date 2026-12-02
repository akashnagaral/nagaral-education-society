"use client";

import { useState } from "react";
import { csvToImportRows, IMPORT_TEMPLATE, type ImportPreviewRow } from "@/lib/finance-csv";
import { api, ghostBtn, Notice, primaryBtn } from "@/components/finance/ui";

type ImportResult = {
  created: number;
  skipped: number;
  paymentsAdded: number;
  errors: { row: number; message: string }[];
};

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

type FullResult = {
  students: { added: number; skipped: number };
  payments: { added: number; skipped: number };
  expenses: { added: number; skipped: number };
  salaries: { added: number; skipped: number };
  errors: string[];
};

type FullFile = {
  students?: unknown[];
  payments?: unknown[];
  expenses?: unknown[];
  salaries?: unknown[];
};

function FullImport({ onChanged }: { onChanged: () => void }) {
  const [file, setFile] = useState<FullFile | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<FullResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | undefined) {
    setError("");
    setResult(null);
    setFile(null);
    if (!f) return;
    setFileName(f.name);
    try {
      const parsed = JSON.parse(await f.text()) as FullFile;
      if (!parsed || typeof parsed !== "object") throw new Error("bad");
      setFile(parsed);
    } catch {
      setError("This is not a valid records file (.json).");
    }
  }

  async function run() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<{ result: FullResult }>("/api/finance/import-records", {
        method: "POST",
        body: JSON.stringify(file),
      });
      setResult(data.result);
      setFile(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  const count = (list?: unknown[]) => (Array.isArray(list) ? list.length : 0);

  return (
    <section className="space-y-4 border border-line bg-ink-soft/50 p-5">
      <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Import complete records</h2>
      <p className="max-w-2xl text-sm text-cream/85">
        For the full history from the old sheet: students, every dated payment, expenses and salaries in one
        <code className="mx-1">.json</code> file. Importing the same file twice will not create duplicates.
      </p>
      <label className={`${ghostBtn} inline-block cursor-pointer`}>
        Choose records file
        <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
      </label>
      {fileName ? <span className="ml-3 text-sm text-muted">{fileName}</span> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {file ? (
        <div className="space-y-3">
          <p className="text-sm text-cream">
            Ready: <strong className="text-gold">{count(file.students)}</strong> students,{" "}
            <strong className="text-gold">{count(file.payments)}</strong> payments,{" "}
            <strong className="text-gold">{count(file.expenses)}</strong> expenses,{" "}
            <strong className="text-gold">{count(file.salaries)}</strong> salary payments.
          </p>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void run()}>
            {busy ? "Importing…" : "Import everything"}
          </button>
        </div>
      ) : null}
      {result ? (
        <div className="space-y-2 border border-gold/40 p-4 text-sm text-cream">
          <p>
            Students: <strong className="text-gold">{result.students.added}</strong> added, {result.students.skipped} already present.
          </p>
          <p>
            Payments: <strong className="text-gold">{result.payments.added}</strong> added, {result.payments.skipped} already present.
          </p>
          <p>
            Expenses: <strong className="text-gold">{result.expenses.added}</strong> added, {result.expenses.skipped} already present.
          </p>
          <p>
            Salaries: <strong className="text-gold">{result.salaries.added}</strong> added, {result.salaries.skipped} already present.
          </p>
          {result.errors.length > 0 ? (
            <ul className="max-h-48 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs text-red-300">
              {result.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SheetCopy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await api<{ result: { syncedAt: string; rows: Record<string, number> } }>(
        "/api/finance/sheet-sync",
        { method: "POST", body: "{}" },
      );
      const r = data.result.rows;
      setMessage(
        `Google Sheet updated: ${r.Students} students, ${r.Payments} payments, ${r.Expenses} expenses, ${r.Salaries} salary entries.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the sheet");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 border border-line bg-ink-soft/50 p-5">
      <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Google Sheet copy</h2>
      <p className="max-w-2xl text-sm text-cream/85">
        A private, read-only copy of everything is refreshed in your Google Sheet every night. Use this to refresh it
        right now. Changes made inside that sheet do not come back here and are overwritten by the next refresh.
      </p>
      <button type="button" className={primaryBtn} disabled={busy} onClick={() => void run()}>
        {busy ? "Updating…" : "Update Google Sheet now"}
      </button>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {message ? <Notice kind="ok">{message}</Notice> : null}
    </section>
  );
}

export function Tools({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    setError("");
    setResult(null);
    setRows([]);
    if (!file) return;
    setFileName(file.name);
    const parsed = csvToImportRows(await file.text());
    if (parsed.missing.length) {
      setError(`Missing column${parsed.missing.length === 1 ? "" : "s"}: ${parsed.missing.join(", ")}. Download the template to see the layout.`);
      return;
    }
    setRows(parsed.rows);
  }

  async function runImport() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ result: ImportResult }>("/api/finance/import", {
        method: "POST",
        body: JSON.stringify({ rows }),
      });
      setResult(data.result);
      setRows([]);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-10">
      <FullImport onChanged={onChanged} />
      <section className="space-y-4 border border-line bg-ink-soft/50 p-5">
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Import students from CSV</h2>
        <p className="max-w-2xl text-sm text-cream/85">
          In Google Sheets use <strong>File → Download → Comma-separated values (.csv)</strong>, then choose the file
          here. Each student becomes one record, and “paid amount” is saved as one payment on the “paid on” date.
          Importing the same file twice will not create duplicates.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={ghostBtn} onClick={() => download("nes-fees-import-template.csv", IMPORT_TEMPLATE, "text/csv")}>
            Download template
          </button>
          <label className={`${ghostBtn} cursor-pointer`}>
            Choose CSV file
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
          {fileName ? <span className="text-sm text-muted">{fileName}</span> : null}
        </div>

        {error ? <Notice kind="error">{error}</Notice> : null}

        {rows.length > 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-cream">
              <strong className="text-gold">{rows.length}</strong> rows ready. First few:
            </p>
            <div className="overflow-x-auto border border-line">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-ink-soft/80 text-muted">
                  <tr>
                    {["College", "Year", "Name", "Class", "Total fee", "Paid", "Paid on"].map((h) => (
                      <th key={h} className="px-3 py-2 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 5).map((r, i) => (
                    <tr key={i} className="border-t border-line/70 text-cream/90">
                      <td className="px-3 py-2">{r.college}</td>
                      <td className="px-3 py-2">{r.academicYear}</td>
                      <td className="px-3 py-2">{r.name}</td>
                      <td className="px-3 py-2">{r.classLevel}</td>
                      <td className="px-3 py-2">{r.totalFee}</td>
                      <td className="px-3 py-2">{r.paidAmount}</td>
                      <td className="px-3 py-2">{r.paidOn}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => void runImport()}>
              {busy ? "Importing…" : `Import ${rows.length} rows`}
            </button>
          </div>
        ) : null}

        {result ? (
          <div className="space-y-2 border border-gold/40 p-4 text-sm">
            <p className="text-cream">
              Added <strong className="text-gold">{result.created}</strong> students and{" "}
              <strong className="text-gold">{result.paymentsAdded}</strong> payments. Skipped{" "}
              {result.skipped} already present.
            </p>
            {result.errors.length > 0 ? (
              <div>
                <p className="text-red-300">{result.errors.length} rows had problems and were not imported:</p>
                <ul className="mt-1 max-h-48 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs text-cream/85">
                  {result.errors.slice(0, 50).map((e) => (
                    <li key={e.row}>Row {e.row}: {e.message}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="space-y-3 border border-line bg-ink-soft/50 p-5">
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-gold">Backup</h2>
        <p className="max-w-2xl text-sm text-cream/85">
          Download every student, payment, expense, approval and activity record. Keep a copy somewhere safe now and
          then — the free Supabase plan does not keep its own backups.
        </p>
        <a href="/api/finance/backup" className={`${primaryBtn} inline-block`}>
          Download backup
        </a>
      </section>

      <SheetCopy />
    </div>
  );
}
