import { importPKCS8, SignJWT } from "jose";
import { exportEverything } from "@/lib/finance";

/**
 * One-way mirror of the fees data into a PRIVATE Google Sheet that only the CEO opens.
 * Supabase stays the real database; edits made in the sheet are overwritten by the next sync.
 *
 * Needs three env vars:
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_KEY (the private key), GOOGLE_SHEET_ID
 * and the sheet must be shared (Editor) with the service account email only.
 */

type Cell = string | number;
type Row = Record<string, unknown>;

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const TABS = ["Summary", "Students", "Payments", "Expenses", "Salaries", "Approvals", "Sync info"] as const;

export class SheetSyncError extends Error {}

export function sheetSyncConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      process.env.GOOGLE_SERVICE_ACCOUNT_KEY &&
      process.env.GOOGLE_SHEET_ID,
  );
}

function config() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  const sheetId = process.env.GOOGLE_SHEET_ID?.trim();
  if (!email || !rawKey || !sheetId) {
    throw new SheetSyncError(
      "Google Sheet copy is not set up yet (GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_KEY, GOOGLE_SHEET_ID).",
    );
  }
  // Env files often store the key on one line with literal \n
  const key = rawKey.replace(/\\n/g, "\n").replace(/^"|"$/g, "");
  return { email, key, sheetId };
}

async function accessToken(email: string, key: string): Promise<string> {
  const privateKey = await importPKCS8(key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/spreadsheets" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(email)
    .setSubject(email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3000)
    .sign(privateKey);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new SheetSyncError(`Google sign-in failed: ${data.error_description ?? res.status}`);
  }
  return data.access_token;
}

async function google<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    const reason = data.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 403 || res.status === 404) {
      throw new SheetSyncError(
        `Cannot open the Google Sheet (${reason}). Share it with the service account email as Editor.`,
      );
    }
    throw new SheetSyncError(`Google Sheets error: ${reason}`);
  }
  return data;
}

const money = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const str = (v: unknown) => String(v ?? "");
const collegeName = (c: unknown) =>
  c === "ntss" ? "NTSS Dharwad" : c === "nes" ? "NES Alnavar" : c === "common" ? "Both / common" : str(c);
const className = (c: unknown) => (c === "pu1" ? "PUC I" : c === "pu2" ? "PUC II" : str(c));

function build(data: Awaited<ReturnType<typeof exportEverything>>): Record<(typeof TABS)[number], Cell[][]> {
  const students = data.fee_students as Row[];
  const payments = data.fee_payments as Row[];
  const expenses = data.fee_expenses as Row[];
  const salaries = data.fee_salaries as Row[];
  const requests = data.fee_change_requests as Row[];

  const byId = new Map(students.map((s) => [str(s.id), s]));
  const paidBy = new Map<string, { sum: number; count: number; last: string }>();
  for (const p of payments) {
    const cur = paidBy.get(str(p.student_id)) ?? { sum: 0, count: 0, last: "" };
    cur.sum += Number(p.amount);
    cur.count += 1;
    const d = str(p.paid_on).slice(0, 10);
    if (d > cur.last) cur.last = d;
    paidBy.set(str(p.student_id), cur);
  }

  const cmp = (a: string, b: string) => a.localeCompare(b);

  const studentRows: Cell[][] = [...students]
    .sort(
      (a, b) =>
        cmp(str(a.academic_year), str(b.academic_year)) * -1 ||
        cmp(str(a.college), str(b.college)) ||
        cmp(str(a.class_level), str(b.class_level)) ||
        cmp(str(a.name), str(b.name)),
    )
    .map((s) => {
      const paid = paidBy.get(str(s.id));
      const total = money(s.total_fee);
      const sum = money(paid?.sum ?? 0);
      return [
        collegeName(s.college),
        str(s.academic_year),
        str(s.name),
        className(s.class_level),
        total,
        sum,
        Math.max(0, money(total - sum)),
        paid?.count ?? 0,
        paid?.last ?? "",
        str(s.created_by),
      ];
    });

  const paymentRows: Cell[][] = [...payments]
    .sort((a, b) => cmp(str(b.paid_on), str(a.paid_on)))
    .map((p) => {
      const s = byId.get(str(p.student_id));
      return [
        collegeName(p.college),
        str(p.academic_year),
        str(p.paid_on).slice(0, 10),
        str(s?.name),
        className(s?.class_level),
        money(p.amount),
        str(p.mode),
        str(p.receipt_no),
        str(p.note),
        str(p.created_by),
      ];
    });

  const expenseRows: Cell[][] = [...expenses]
    .sort((a, b) => cmp(str(b.spent_on), str(a.spent_on)))
    .map((e) => [
      collegeName(e.college),
      str(e.academic_year),
      str(e.spent_on).slice(0, 10),
      str(e.category),
      money(e.amount),
      str(e.description),
      str(e.created_by),
    ]);

  const salaryRows: Cell[][] = [...salaries]
    .sort((a, b) => cmp(str(b.salary_month), str(a.salary_month)) || cmp(str(a.staff_name), str(b.staff_name)))
    .map((s) => [
      collegeName(s.college),
      str(s.academic_year),
      str(s.salary_month),
      str(s.staff_name),
      str(s.designation),
      money(s.amount),
      str(s.paid_on).slice(0, 10),
      str(s.mode),
      str(s.note),
      str(s.created_by),
    ]);

  const approvalRows: Cell[][] = [...requests]
    .sort((a, b) => cmp(str(b.requested_at), str(a.requested_at)))
    .slice(0, 500)
    .map((r) => [
      str(r.requested_at).slice(0, 19).replace("T", " "),
      collegeName(r.college),
      str(r.academic_year),
      str(r.entity),
      str(r.action),
      str(r.summary),
      str(r.requested_by),
      str(r.status),
      str(r.decided_by),
      str(r.decision_note),
    ]);

  // Summary: one row per academic year and college
  type Agg = { students: number; fee: number; collected: number; expenses: number; salaries: number };
  const agg = new Map<string, Agg>();
  const get = (year: string, college: string) => {
    const key = `${year}|${college}`;
    let a = agg.get(key);
    if (!a) {
      a = { students: 0, fee: 0, collected: 0, expenses: 0, salaries: 0 };
      agg.set(key, a);
    }
    return a;
  };
  for (const s of students) {
    const a = get(str(s.academic_year), str(s.college));
    a.students += 1;
    a.fee += Number(s.total_fee);
  }
  for (const p of payments) get(str(p.academic_year), str(p.college)).collected += Number(p.amount);
  for (const e of expenses) get(str(e.academic_year), str(e.college)).expenses += Number(e.amount);
  for (const s of salaries) get(str(s.academic_year), str(s.college)).salaries += Number(s.amount);

  const summaryRows: Cell[][] = [...agg.entries()]
    .sort(([a], [b]) => cmp(b, a))
    .map(([key, a]) => {
      const [year, college] = key.split("|");
      return [
        year,
        collegeName(college),
        a.students,
        money(a.fee),
        money(a.collected),
        Math.max(0, money(a.fee - a.collected)),
        money(a.expenses),
        money(a.salaries),
        money(a.collected - a.expenses - a.salaries),
      ];
    });

  return {
    Summary: [
      ["Academic year", "College", "Students", "Total fee", "Collected", "Pending", "Expenses", "Salaries", "Collected minus spent"],
      ...summaryRows,
    ],
    Students: [
      ["College", "Academic year", "Student", "Class", "Total fee", "Paid", "Pending", "Payments", "Last payment", "Added by"],
      ...studentRows,
    ],
    Payments: [
      ["College", "Academic year", "Date", "Student", "Class", "Amount", "Mode", "Receipt no", "Note", "Added by"],
      ...paymentRows,
    ],
    Expenses: [
      ["College", "Academic year", "Date", "Category", "Amount", "Details", "Added by"],
      ...expenseRows,
    ],
    Salaries: [
      ["College", "Academic year", "Month", "Staff", "Designation", "Amount", "Paid on", "Mode", "Note", "Added by"],
      ...salaryRows,
    ],
    Approvals: [
      ["Requested", "College", "Academic year", "Type", "Action", "Summary", "Requested by", "Status", "Decided by", "Note"],
      ...approvalRows,
    ],
    "Sync info": [
      ["Read-only copy. The live data is on the website; changes made here are overwritten by the next sync."],
      ["Last synced (UTC)", new Date().toISOString().slice(0, 19).replace("T", " ")],
    ],
  };
}

type SheetMeta = {
  sheets?: { properties: { sheetId: number; title: string; gridProperties?: { rowCount?: number; columnCount?: number } } }[];
};

export type SheetSyncResult = {
  syncedAt: string;
  rows: Record<string, number>;
};

export async function syncFinanceToSheet(): Promise<SheetSyncResult> {
  const { email, key, sheetId } = config();
  const token = await accessToken(email, key);
  const base = `${SHEETS}/${encodeURIComponent(sheetId)}`;

  const tables = build(await exportEverything());

  // 1) make sure every tab exists and is big enough
  let meta = await google<SheetMeta>(
    token,
    `${base}?fields=sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`,
  );
  const existing = new Set((meta.sheets ?? []).map((s) => s.properties.title));
  const missing = TABS.filter((t) => !existing.has(t));
  if (missing.length) {
    await google(token, `${base}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
    });
    meta = await google<SheetMeta>(
      token,
      `${base}?fields=sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`,
    );
  }
  const props = new Map((meta.sheets ?? []).map((s) => [s.properties.title, s.properties]));

  const grow: object[] = [];
  const format: object[] = [];
  for (const tab of TABS) {
    const p = props.get(tab);
    if (!p) continue;
    const rows = tables[tab].length + 20;
    const cols = Math.max(...tables[tab].map((r) => r.length), 1) + 1;
    const haveRows = p.gridProperties?.rowCount ?? 1000;
    const haveCols = p.gridProperties?.columnCount ?? 26;
    if (rows > haveRows) grow.push({ appendDimension: { sheetId: p.sheetId, dimension: "ROWS", length: rows - haveRows } });
    if (cols > haveCols) grow.push({ appendDimension: { sheetId: p.sheetId, dimension: "COLUMNS", length: cols - haveCols } });
    if (tab !== "Sync info") {
      format.push({
        updateSheetProperties: {
          properties: { sheetId: p.sheetId, gridProperties: { frozenRowCount: 1 } },
          fields: "gridProperties.frozenRowCount",
        },
      });
      format.push({
        repeatCell: {
          range: { sheetId: p.sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: { userEnteredFormat: { textFormat: { bold: true } } },
          fields: "userEnteredFormat.textFormat.bold",
        },
      });
    }
  }
  if (grow.length) {
    await google(token, `${base}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: grow }) });
  }

  // 2) clear and rewrite every tab. RAW means text like "=1+1" is never treated as a formula.
  await google(token, `${base}/values:batchClear`, {
    method: "POST",
    body: JSON.stringify({ ranges: TABS.map((t) => `'${t}'`) }),
  });
  await google(token, `${base}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: TABS.map((t) => ({ range: `'${t}'!A1`, majorDimension: "ROWS", values: tables[t] })),
    }),
  });
  if (format.length) {
    await google(token, `${base}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: format }) });
  }

  const rows: Record<string, number> = {};
  for (const t of TABS) rows[t] = Math.max(0, tables[t].length - 1);
  return { syncedAt: new Date().toISOString(), rows };
}
