import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "@/lib/portal-users";
import {
  currentAcademicYear,
  formatDate,
  formatMonth,
  formatRupees,
  isValidAcademicYear,
  type ChangeRequestRow,
  type ClassLevelFin,
  type CollegeSummary,
  type ExpenseRow,
  type FinCollege,
  type FinanceSummary,
  type PayMode,
  type PaymentRow,
  type SalaryRow,
  type StudentRow,
} from "@/lib/finance-types";
import { getSupabaseService } from "@/lib/supabase";

export class FinanceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type Row = Record<string, unknown>;
type Query = ReturnType<ReturnType<SupabaseClient["from"]>["select"]>;

const COLLEGES: FinCollege[] = ["ntss", "nes"];
const CLASS_LEVELS: ClassLevelFin[] = ["pu1", "pu2"];
const MODES: PayMode[] = ["cash", "upi", "bank", "cheque", "other"];
const PAGE = 1000;

function db(): SupabaseClient {
  const client = getSupabaseService();
  if (!client) {
    throw new FinanceError(
      "SUPABASE_SERVICE_ROLE_KEY is missing, or it holds the public (publishable/anon) key. In Supabase → Project Settings → API Keys copy the SECRET key (sb_secret_… or service_role) into Vercel.",
      503,
    );
  }
  return client;
}

function fail(error: { message: string } | null, fallback: string): never {
  const message = error?.message || fallback;
  if (/schema cache|does not exist|relation .* not found|could not find the table/i.test(message)) {
    throw new FinanceError(
      "Finance tables are missing. Open Supabase → SQL Editor and run supabase/finance.sql once.",
      503,
    );
  }
  if (/permission denied/i.test(message)) {
    throw new FinanceError(
      "The database refused access. Make sure SUPABASE_SERVICE_ROLE_KEY is the SECRET key (not the public one) and that supabase/finance.sql was run completely.",
      503,
    );
  }
  throw new FinanceError(message, 500);
}

/** Supabase returns at most 1000 rows per request, so read in pages. */
async function selectAll(
  table: string,
  apply: (q: Query) => Query = (q) => q,
  columns = "*",
): Promise<Row[]> {
  const client = db();
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await apply(client.from(table).select(columns))
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) fail(error, `Could not read ${table}`);
    const rows = (data ?? []) as unknown as Row[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

// ---------- access ----------

export function assertFinanceUser(user: SessionUser | null): SessionUser {
  if (!user) throw new FinanceError("Please sign in again", 401);
  if (user.role !== "ceo" && user.role !== "admin") {
    throw new FinanceError("Not allowed", 403);
  }
  return user;
}

export function assertCeo(user: SessionUser | null): SessionUser {
  const u = assertFinanceUser(user);
  if (u.role !== "ceo") throw new FinanceError("Only the CEO can do this", 403);
  return u;
}

function assertCollegeAccess(user: SessionUser, college: string): FinCollege {
  if (!COLLEGES.includes(college as FinCollege)) {
    throw new FinanceError("Unknown college");
  }
  if (user.role !== "ceo" && user.college !== college) {
    throw new FinanceError("You can only manage your own college", 403);
  }
  return college as FinCollege;
}

// ---------- validation ----------

function text(value: unknown, field: string, max: number, required = false): string {
  const v = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
  if (required && !v) throw new FinanceError(`${field} is required`);
  if (v.length > max) throw new FinanceError(`${field} is too long (max ${max} characters)`);
  return v;
}

function money(value: unknown, field: string, allowZero = false): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new FinanceError(`${field} must be a number`);
  if (n < 0 || (!allowZero && n === 0)) {
    throw new FinanceError(`${field} must be ${allowZero ? "0 or more" : "more than 0"}`);
  }
  if (n > 100_000_000) throw new FinanceError(`${field} is too large`);
  return Math.round(n * 100) / 100;
}

function dateOnly(value: unknown, field: string): string {
  const v = String(value ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) throw new FinanceError(`${field} must be a date`);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    throw new FinanceError(`${field} is not a valid date`);
  }
  const year = Number(m[1]);
  if (year < 2000 || year > 2100) throw new FinanceError(`${field} is out of range`);
  return v;
}

function phoneDigits(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length > 15) throw new FinanceError("Phone number is too long");
  return digits;
}

function oneOf<T extends string>(value: unknown, allowed: T[], field: string): T {
  const v = String(value ?? "").trim() as T;
  if (!allowed.includes(v)) throw new FinanceError(`${field} is not valid`);
  return v;
}

function academicYear(value: unknown): string {
  const v = String(value ?? "").trim();
  if (!isValidAcademicYear(v)) {
    throw new FinanceError('Academic year must look like "2026-27"');
  }
  return v;
}

/** Only these student fields can be changed after creation. */
function cleanStudentFields(input: Row, partial: boolean): Row {
  const out: Row = {};
  const has = (k: string) => input[k] !== undefined;
  if (!partial || has("name")) out.name = text(input.name, "Name", 120, true);
  if (!partial || has("classLevel")) {
    out.class_level = oneOf(input.classLevel, CLASS_LEVELS, "Class");
  }
  if (!partial || has("combination")) {
    out.combination = text(input.combination, "Combination", 20);
  }
  if (!partial || has("parentName")) {
    out.parent_name = text(input.parentName, "Parent name", 120);
  }
  if (!partial || has("phone")) out.phone = phoneDigits(input.phone);
  if (!partial || has("totalFee")) {
    const blank = String(input.totalFee ?? "").trim() === "";
    if (!blank) out.total_fee = money(input.totalFee, "Total fee", true);
    // On an edit a blank fee means "keep the current fee" (admins never see the current value)
    else if (!partial) throw new FinanceError("Total fee is required");
  }
  if (!partial || has("notes")) out.notes = text(input.notes, "Notes", 500);
  return out;
}

function cleanPaymentFields(input: Row, partial: boolean): Row {
  const out: Row = {};
  const has = (k: string) => input[k] !== undefined;
  if (!partial || has("amount")) out.amount = money(input.amount, "Amount");
  if (!partial || has("paidOn")) out.paid_on = dateOnly(input.paidOn, "Payment date");
  if (!partial || has("mode")) out.mode = oneOf(input.mode ?? "cash", MODES, "Payment mode");
  if (!partial || has("receiptNo")) out.receipt_no = text(input.receiptNo, "Receipt no", 40);
  if (!partial || has("note")) out.note = text(input.note, "Note", 300);
  return out;
}

function monthOnly(value: unknown, field: string): string {
  const v = String(value ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new FinanceError(`${field} must be a month`);
  const year = Number(v.slice(0, 4));
  if (year < 2000 || year > 2100) throw new FinanceError(`${field} is out of range`);
  return v;
}

function cleanSalaryFields(input: Row, partial: boolean): Row {
  const out: Row = {};
  const has = (k: string) => input[k] !== undefined;
  if (!partial || has("staffName")) out.staff_name = text(input.staffName, "Staff name", 120, true);
  if (!partial || has("designation")) out.designation = text(input.designation, "Designation", 60);
  if (!partial || has("salaryMonth")) out.salary_month = monthOnly(input.salaryMonth, "Salary month");
  if (!partial || has("amount")) out.amount = money(input.amount, "Amount");
  if (!partial || has("paidOn")) out.paid_on = dateOnly(input.paidOn, "Payment date");
  if (!partial || has("mode")) out.mode = oneOf(input.mode ?? "bank", MODES, "Payment mode");
  if (!partial || has("note")) out.note = text(input.note, "Note", 300);
  return out;
}

const FIELD_LABELS: Record<string, string> = {
  staff_name: "Staff",
  designation: "Designation",
  salary_month: "Month",
  name: "Name",
  class_level: "Class",
  combination: "Combination",
  parent_name: "Parent",
  phone: "Phone",
  total_fee: "Total fee",
  notes: "Notes",
  amount: "Amount",
  paid_on: "Date",
  mode: "Mode",
  receipt_no: "Receipt no",
  note: "Note",
  category: "Category",
  spent_on: "Date",
  description: "Details",
};

function showValue(key: string, value: unknown): string {
  if (key === "total_fee" || key === "amount") return formatRupees(Number(value));
  if (key === "paid_on" || key === "spent_on") return formatDate(String(value));
  if (key === "salary_month") return formatMonth(String(value));
  if (key === "class_level") return value === "pu1" ? "PUC I" : "PUC II";
  const s = String(value ?? "");
  return s === "" ? "(blank)" : s;
}

/** Keep only the fields that really changed. */
function diff(current: Row, next: Row): { oldValues: Row; newValues: Row } {
  const oldValues: Row = {};
  const newValues: Row = {};
  for (const [key, value] of Object.entries(next)) {
    const before = current[key];
    const same =
      key === "total_fee" || key === "amount"
        ? Number(before) === Number(value)
        : String(before ?? "") === String(value ?? "");
    if (!same) {
      oldValues[key] = before;
      newValues[key] = value;
    }
  }
  return { oldValues, newValues };
}

function describeChange(oldValues: Row, newValues: Row): string {
  return Object.keys(newValues)
    .map(
      (k) =>
        `${FIELD_LABELS[k] ?? k}: ${showValue(k, oldValues[k])} → ${showValue(k, newValues[k])}`,
    )
    .join("; ");
}

// ---------- row mapping ----------

function toPayment(r: Row): PaymentRow {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    amount: Number(r.amount),
    paidOn: String(r.paid_on).slice(0, 10),
    mode: r.mode as PayMode,
    receiptNo: String(r.receipt_no ?? ""),
    note: String(r.note ?? ""),
    createdBy: String(r.created_by ?? ""),
    createdAt: String(r.created_at ?? ""),
  };
}

function toStudent(r: Row, payments: PaymentRow[], hasPending: boolean): StudentRow {
  const totalFee = Number(r.total_fee);
  const paid = Math.round(payments.reduce((s, p) => s + p.amount, 0) * 100) / 100;
  return {
    id: String(r.id),
    college: r.college as FinCollege,
    academicYear: String(r.academic_year),
    name: String(r.name),
    classLevel: r.class_level as ClassLevelFin,
    combination: String(r.combination ?? ""),
    parentName: String(r.parent_name ?? ""),
    phone: String(r.phone ?? ""),
    totalFee,
    notes: String(r.notes ?? ""),
    createdBy: String(r.created_by ?? ""),
    createdAt: String(r.created_at ?? ""),
    paid,
    pending: Math.max(0, Math.round((totalFee - paid) * 100) / 100),
    payments,
    hasPendingRequest: hasPending,
  };
}

function toSalary(r: Row, hasPending: boolean): SalaryRow {
  return {
    id: String(r.id),
    college: r.college as FinCollege,
    academicYear: String(r.academic_year),
    staffName: String(r.staff_name),
    designation: String(r.designation ?? ""),
    salaryMonth: String(r.salary_month),
    amount: Number(r.amount),
    paidOn: String(r.paid_on).slice(0, 10),
    mode: r.mode as PayMode,
    note: String(r.note ?? ""),
    createdBy: String(r.created_by ?? ""),
    createdAt: String(r.created_at ?? ""),
    hasPendingRequest: hasPending,
  };
}

function toExpense(r: Row, hasPending = false): ExpenseRow {
  return {
    id: String(r.id),
    college: r.college as ExpenseRow["college"],
    academicYear: String(r.academic_year),
    spentOn: String(r.spent_on).slice(0, 10),
    category: String(r.category),
    amount: Number(r.amount),
    description: String(r.description ?? ""),
    createdBy: String(r.created_by ?? ""),
    createdAt: String(r.created_at ?? ""),
    hasPendingRequest: hasPending,
  };
}

function toRequest(r: Row): ChangeRequestRow {
  return {
    id: String(r.id),
    entity: r.entity as ChangeRequestRow["entity"],
    entityId: String(r.entity_id),
    action: r.action as ChangeRequestRow["action"],
    college: r.college as FinCollege,
    academicYear: String(r.academic_year),
    summary: String(r.summary ?? ""),
    oldValues: (r.old_values as Row) ?? {},
    newValues: (r.new_values as Row) ?? {},
    status: r.status as ChangeRequestRow["status"],
    requestedBy: String(r.requested_by),
    requestedAt: String(r.requested_at),
    decidedBy: r.decided_by ? String(r.decided_by) : null,
    decidedAt: r.decided_at ? String(r.decided_at) : null,
    decisionNote: String(r.decision_note ?? ""),
  };
}

// ---------- audit ----------

async function audit(
  user: SessionUser,
  action: string,
  entity: string,
  entityId: string,
  college: string,
  detail: Row = {},
) {
  const { error } = await db().from("fee_audit_log").insert({
    actor: user.username,
    actor_role: user.role,
    action,
    entity,
    entity_id: entityId,
    college,
    detail,
  });
  if (error) console.error("fee_audit_log insert failed:", error.message);
}

// ---------- students & payments ----------

export async function getMeta(user: SessionUser) {
  const rows = await selectAll(
    "fee_students",
    (q) => (user.role === "ceo" ? q : q.eq("college", user.college ?? "")),
    "id, academic_year",
  );
  const years = new Set<string>([currentAcademicYear()]);
  for (const r of rows) years.add(String(r.academic_year));
  if (user.role === "ceo") {
    const exp = await selectAll("fee_expenses", (q) => q, "id, academic_year");
    for (const r of exp) years.add(String(r.academic_year));
    const sal = await selectAll("fee_salaries", (q) => q, "id, academic_year");
    for (const r of sal) years.add(String(r.academic_year));
  }
  return {
    years: [...years].sort().reverse(),
    currentYear: currentAcademicYear(),
  };
}

export async function listStudents(
  user: SessionUser,
  collegeInput: string,
  yearInput: string,
): Promise<StudentRow[]> {
  const college = assertCollegeAccess(user, collegeInput);
  const year = academicYear(yearInput);

  const [students, payments, pending] = await Promise.all([
    selectAll("fee_students", (q) => q.eq("college", college).eq("academic_year", year)),
    selectAll("fee_payments", (q) => q.eq("college", college).eq("academic_year", year)),
    selectAll(
      "fee_change_requests",
      (q) =>
        q.eq("college", college).eq("academic_year", year).eq("status", "pending"),
      "id, entity, entity_id",
    ),
  ]);

  const byStudent = new Map<string, PaymentRow[]>();
  for (const p of payments.map(toPayment)) {
    const list = byStudent.get(p.studentId) ?? [];
    list.push(p);
    byStudent.set(p.studentId, list);
  }
  const paymentToStudent = new Map(payments.map((p) => [String(p.id), String(p.student_id)]));
  const flagged = new Set<string>();
  for (const r of pending) {
    if (r.entity === "student") flagged.add(String(r.entity_id));
    else {
      const sid = paymentToStudent.get(String(r.entity_id));
      if (sid) flagged.add(sid);
    }
  }

  return students
    .map((s) => {
      const list = (byStudent.get(String(s.id)) ?? []).sort((a, b) =>
        b.paidOn.localeCompare(a.paidOn),
      );
      return toStudent(s, list, flagged.has(String(s.id)));
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createStudent(user: SessionUser, input: Row): Promise<StudentRow> {
  const college = assertCollegeAccess(
    user,
    user.role === "admin" ? (user.college ?? "") : String(input.college ?? ""),
  );
  const year = academicYear(input.academicYear);
  const fields = cleanStudentFields(input, false);

  const { data, error } = await db()
    .from("fee_students")
    .insert({ ...fields, college, academic_year: year, created_by: user.username })
    .select("*")
    .single();
  if (error || !data) fail(error, "Could not save student");

  await audit(user, "student.create", "student", String(data.id), college, {
    name: fields.name,
    total_fee: fields.total_fee,
    academic_year: year,
  });
  return toStudent(data as Row, [], false);
}

async function loadStudent(id: string): Promise<Row> {
  const { data, error } = await db().from("fee_students").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Could not load student");
  if (!data) throw new FinanceError("Student not found", 404);
  return data as Row;
}

async function loadPayment(id: string): Promise<Row> {
  const { data, error } = await db().from("fee_payments").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Could not load payment");
  if (!data) throw new FinanceError("Payment not found", 404);
  return data as Row;
}

export async function addPayment(user: SessionUser, input: Row): Promise<PaymentRow> {
  const student = await loadStudent(String(input.studentId ?? ""));
  assertCollegeAccess(user, String(student.college));
  const fields = cleanPaymentFields(input, false);

  const { data, error } = await db()
    .from("fee_payments")
    .insert({
      ...fields,
      student_id: student.id,
      college: student.college,
      academic_year: student.academic_year,
      created_by: user.username,
    })
    .select("*")
    .single();
  if (error || !data) fail(error, "Could not save payment");

  await audit(user, "payment.create", "payment", String(data.id), String(student.college), {
    student: student.name,
    amount: fields.amount,
    paid_on: fields.paid_on,
  });
  return toPayment(data as Row);
}

type ChangeResult = { applied: boolean; requestId?: string };

async function openRequest(
  user: SessionUser,
  entity: "student" | "payment" | "salary" | "expense",
  row: Row,
  action: "update" | "delete",
  oldValues: Row,
  newValues: Row,
  summary: string,
): Promise<string> {
  const client = db();
  const { data: existing, error: existingError } = await client
    .from("fee_change_requests")
    .select("id")
    .eq("entity", entity)
    .eq("entity_id", row.id as string)
    .eq("status", "pending")
    .limit(1);
  if (existingError) fail(existingError, "Could not check pending requests");
  if (existing && existing.length > 0) {
    throw new FinanceError("A change for this record is already waiting for CEO approval", 409);
  }

  const { data, error } = await client
    .from("fee_change_requests")
    .insert({
      entity,
      entity_id: row.id,
      action,
      college: row.college,
      academic_year: row.academic_year,
      summary,
      old_values: oldValues,
      new_values: newValues,
      requested_by: user.username,
    })
    .select("id")
    .single();
  if (error || !data) fail(error, "Could not send request");

  await audit(user, `${entity}.${action}.requested`, entity, String(row.id), String(row.college), {
    summary,
  });
  return String(data.id);
}

async function snapshotStudent(id: string) {
  const student = await loadStudent(id);
  const payments = await selectAll("fee_payments", (q) => q.eq("student_id", id));
  return { student, payments };
}

async function applyStudentUpdate(user: SessionUser, id: string, values: Row) {
  const { error } = await db().from("fee_students").update(values).eq("id", id);
  if (error) fail(error, "Could not update student");
}

async function applyStudentDelete(user: SessionUser, id: string) {
  const snapshot = await snapshotStudent(id);
  await audit(user, "student.delete", "student", id, String(snapshot.student.college), snapshot);
  const { error } = await db().from("fee_students").delete().eq("id", id);
  if (error) fail(error, "Could not delete student");
}

async function applyPaymentUpdate(id: string, values: Row) {
  const { error } = await db().from("fee_payments").update(values).eq("id", id);
  if (error) fail(error, "Could not update payment");
}

async function applyPaymentDelete(user: SessionUser, id: string) {
  const row = await loadPayment(id);
  await audit(user, "payment.delete", "payment", id, String(row.college), { payment: row });
  const { error } = await db().from("fee_payments").delete().eq("id", id);
  if (error) fail(error, "Could not delete payment");
}

export async function changeStudent(
  user: SessionUser,
  id: string,
  action: "update" | "delete",
  input: Row,
): Promise<ChangeResult> {
  const student = await loadStudent(id);
  assertCollegeAccess(user, String(student.college));

  if (action === "delete") {
    if (user.role === "ceo") {
      await applyStudentDelete(user, id);
      return { applied: true };
    }
    const summary = `Delete student "${student.name}" and all their payments`;
    const requestId = await openRequest(user, "student", student, "delete", {}, {}, summary);
    return { applied: false, requestId };
  }

  const fields = cleanStudentFields(input, true);
  const { oldValues, newValues } = diff(student, fields);
  if (Object.keys(newValues).length === 0) throw new FinanceError("No changes to save");

  if (user.role === "ceo") {
    await applyStudentUpdate(user, id, newValues);
    await audit(user, "student.update", "student", id, String(student.college), {
      name: student.name,
      changes: describeChange(oldValues, newValues),
    });
    return { applied: true };
  }
  const summary = `${student.name} — ${describeChange(oldValues, newValues)}`;
  const requestId = await openRequest(user, "student", student, "update", oldValues, newValues, summary);
  return { applied: false, requestId };
}

export async function changePayment(
  user: SessionUser,
  id: string,
  action: "update" | "delete",
  input: Row,
): Promise<ChangeResult> {
  const payment = await loadPayment(id);
  assertCollegeAccess(user, String(payment.college));
  const student = await loadStudent(String(payment.student_id));
  const label = `${student.name} · ${formatRupees(Number(payment.amount))} on ${formatDate(String(payment.paid_on))}`;

  if (action === "delete") {
    if (user.role === "ceo") {
      await applyPaymentDelete(user, id);
      return { applied: true };
    }
    const requestId = await openRequest(
      user,
      "payment",
      payment,
      "delete",
      {},
      {},
      `Delete payment: ${label}`,
    );
    return { applied: false, requestId };
  }

  const fields = cleanPaymentFields(input, true);
  const { oldValues, newValues } = diff(payment, fields);
  if (Object.keys(newValues).length === 0) throw new FinanceError("No changes to save");

  if (user.role === "ceo") {
    await applyPaymentUpdate(id, newValues);
    await audit(user, "payment.update", "payment", id, String(payment.college), {
      student: student.name,
      changes: describeChange(oldValues, newValues),
    });
    return { applied: true };
  }
  const requestId = await openRequest(
    user,
    "payment",
    payment,
    "update",
    oldValues,
    newValues,
    `${student.name} payment — ${describeChange(oldValues, newValues)}`,
  );
  return { applied: false, requestId };
}

// ---------- salaries (optional; CEO or the college admin can add) ----------

async function loadSalary(id: string): Promise<Row> {
  const { data, error } = await db().from("fee_salaries").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Could not load salary");
  if (!data) throw new FinanceError("Salary entry not found", 404);
  return data as Row;
}

/** Admins can see and change their own salary / expense entries for this many days. */
const ADMIN_OWNED_DAYS = 7;

function adminOwnedCutoff(): string {
  return new Date(Date.now() - ADMIN_OWNED_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function assertAdminOwnRecent(user: SessionUser, row: Row, label: string) {
  if (user.role === "ceo") return;
  if (row.college !== user.college || row.created_by !== user.username) {
    throw new FinanceError(`You can only manage ${label} you added for your own college`, 403);
  }
  if (Date.parse(String(row.created_at ?? "")) < Date.now() - ADMIN_OWNED_DAYS * 24 * 60 * 60 * 1000) {
    throw new FinanceError(
      `${label} older than ${ADMIN_OWNED_DAYS} days can only be changed by the CEO`,
      403,
    );
  }
}

export async function listSalaries(
  user: SessionUser,
  collegeInput: string,
  yearInput: string,
): Promise<SalaryRow[]> {
  assertFinanceUser(user);
  const college = assertCollegeAccess(user, collegeInput);
  const year = academicYear(yearInput);
  if (user.role === "ceo") {
    const [rows, pending] = await Promise.all([
      selectAll("fee_salaries", (q) => q.eq("college", college).eq("academic_year", year)),
      selectAll(
        "fee_change_requests",
        (q) =>
          q
            .eq("college", college)
            .eq("academic_year", year)
            .eq("entity", "salary")
            .eq("status", "pending"),
        "id, entity_id",
      ),
    ]);
    const flagged = new Set(pending.map((r) => String(r.entity_id)));
    return rows
      .map((r) => toSalary(r, flagged.has(String(r.id))))
      .sort(
        (a, b) =>
          b.salaryMonth.localeCompare(a.salaryMonth) || a.staffName.localeCompare(b.staffName),
      );
  }

  // Admin: only their own entries from the last 7 days (no college-wide totals)
  const cutoff = adminOwnedCutoff();
  const [rows, pending] = await Promise.all([
    selectAll("fee_salaries", (q) =>
      q
        .eq("college", college)
        .eq("academic_year", year)
        .eq("created_by", user.username)
        .gte("created_at", cutoff),
    ),
    selectAll(
      "fee_change_requests",
      (q) =>
        q
          .eq("college", college)
          .eq("academic_year", year)
          .eq("entity", "salary")
          .eq("status", "pending")
          .eq("requested_by", user.username),
      "id, entity_id",
    ),
  ]);
  const flagged = new Set(pending.map((r) => String(r.entity_id)));
  return rows
    .map((r) => toSalary(r, flagged.has(String(r.id))))
    .sort(
      (a, b) =>
        b.salaryMonth.localeCompare(a.salaryMonth) || a.staffName.localeCompare(b.staffName),
    );
}

export async function createSalary(user: SessionUser, input: Row): Promise<SalaryRow> {
  assertFinanceUser(user);
  const college = assertCollegeAccess(
    user,
    user.role === "admin" ? (user.college ?? "") : String(input.college ?? ""),
  );
  const year = academicYear(input.academicYear);
  const fields = cleanSalaryFields(input, false);
  const { data, error } = await db()
    .from("fee_salaries")
    .insert({ ...fields, college, academic_year: year, created_by: user.username })
    .select("*")
    .single();
  if (error || !data) fail(error, "Could not save salary");
  await audit(user, "salary.create", "salary", String(data.id), college, {
    staff: fields.staff_name,
    month: fields.salary_month,
    amount: fields.amount,
  });
  return toSalary(data as Row, false);
}

export async function changeSalary(
  user: SessionUser,
  id: string,
  action: "update" | "delete",
  input: Row,
): Promise<ChangeResult> {
  assertFinanceUser(user);
  const row = await loadSalary(id);
  assertCollegeAccess(user, String(row.college));
  assertAdminOwnRecent(user, row, "Salaries");
  const label = `${row.staff_name} · ${formatMonth(String(row.salary_month))} · ${formatRupees(Number(row.amount))}`;

  if (action === "delete") {
    if (user.role === "ceo") {
      await applySalaryDelete(user, id);
      return { applied: true };
    }
    const requestId = await openRequest(user, "salary", row, "delete", {}, {}, `Delete salary: ${label}`);
    return { applied: false, requestId };
  }

  const fields = cleanSalaryFields(input, true);
  const { oldValues, newValues } = diff(row, fields);
  if (Object.keys(newValues).length === 0) throw new FinanceError("No changes to save");

  if (user.role === "ceo") {
    await applySalaryUpdate(id, newValues);
    await audit(user, "salary.update", "salary", id, String(row.college), {
      staff: row.staff_name,
      changes: describeChange(oldValues, newValues),
    });
    return { applied: true };
  }
  const requestId = await openRequest(
    user,
    "salary",
    row,
    "update",
    oldValues,
    newValues,
    `${row.staff_name} salary — ${describeChange(oldValues, newValues)}`,
  );
  return { applied: false, requestId };
}

async function applySalaryUpdate(id: string, values: Row) {
  const { error } = await db().from("fee_salaries").update(values).eq("id", id);
  if (error) fail(error, "Could not update salary");
}

async function applySalaryDelete(user: SessionUser, id: string) {
  const row = await loadSalary(id);
  await audit(user, "salary.delete", "salary", id, String(row.college), { salary: row });
  const { error } = await db().from("fee_salaries").delete().eq("id", id);
  if (error) fail(error, "Could not delete salary");
}

function cleanSalaryFromDb(values: Row): Row {
  return cleanSalaryFields(
    {
      staffName: values.staff_name,
      designation: values.designation,
      salaryMonth: values.salary_month,
      amount: values.amount,
      paidOn: values.paid_on,
      mode: values.mode,
      note: values.note,
    },
    true,
  );
}

// ---------- approvals ----------

export async function listRequests(user: SessionUser): Promise<ChangeRequestRow[]> {
  const rows = await selectAll("fee_change_requests", (q) =>
    user.role === "ceo"
      ? q
      : q.eq("college", user.college ?? "").eq("requested_by", user.username),
  );
  return rows
    .map(toRequest)
    .sort((a, b) => {
      if (a.status === "pending" && b.status !== "pending") return -1;
      if (b.status === "pending" && a.status !== "pending") return 1;
      return b.requestedAt.localeCompare(a.requestedAt);
    })
    .slice(0, 200);
}

export async function decideRequest(
  user: SessionUser,
  id: string,
  decision: "approve" | "reject",
  note: string,
) {
  assertCeo(user);
  const { data, error } = await db()
    .from("fee_change_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) fail(error, "Could not load request");
  if (!data) throw new FinanceError("Request not found", 404);
  const req = toRequest(data as Row);
  if (req.status !== "pending") throw new FinanceError("This request was already decided", 409);

  let finalStatus: "approved" | "rejected" = decision === "approve" ? "approved" : "rejected";
  let finalNote = text(note, "Note", 300);

  if (decision === "approve") {
    try {
      if (req.entity === "student") {
        await loadStudent(req.entityId);
        if (req.action === "delete") await applyStudentDelete(user, req.entityId);
        else await applyStudentUpdate(user, req.entityId, cleanStudentFromDb(req.newValues));
      } else if (req.entity === "salary") {
        await loadSalary(req.entityId);
        if (req.action === "delete") await applySalaryDelete(user, req.entityId);
        else await applySalaryUpdate(req.entityId, cleanSalaryFromDb(req.newValues));
      } else if (req.entity === "expense") {
        await loadExpense(req.entityId);
        if (req.action === "delete") await applyExpenseDelete(user, req.entityId);
        else await applyExpenseUpdate(req.entityId, cleanExpenseFromDb(req.newValues));
      } else {
        await loadPayment(req.entityId);
        if (req.action === "delete") await applyPaymentDelete(user, req.entityId);
        else await applyPaymentUpdate(req.entityId, cleanPaymentFromDb(req.newValues));
      }
    } catch (e) {
      if (e instanceof FinanceError && e.status === 404) {
        finalStatus = "rejected";
        finalNote = "Record no longer exists";
      } else {
        throw e;
      }
    }
  }

  const { error: updateError } = await db()
    .from("fee_change_requests")
    .update({
      status: finalStatus,
      decided_by: user.username,
      decided_at: new Date().toISOString(),
      decision_note: finalNote,
    })
    .eq("id", id);
  if (updateError) fail(updateError, "Could not save decision");

  await audit(user, `request.${finalStatus}`, req.entity, req.entityId, req.college, {
    summary: req.summary,
    requested_by: req.requestedBy,
    note: finalNote,
  });
  return { status: finalStatus };
}

/** Re-validate stored values before applying them (defence in depth). */
function cleanStudentFromDb(values: Row): Row {
  return cleanStudentFields(
    {
      name: values.name,
      classLevel: values.class_level,
      combination: values.combination,
      parentName: values.parent_name,
      phone: values.phone,
      totalFee: values.total_fee,
      notes: values.notes,
    },
    true,
  );
}

function cleanPaymentFromDb(values: Row): Row {
  return cleanPaymentFields(
    {
      amount: values.amount,
      paidOn: values.paid_on,
      mode: values.mode,
      receiptNo: values.receipt_no,
      note: values.note,
    },
    true,
  );
}

// ---------- expenses ----------
// The CEO sees and manages every expense. A college admin can add expenses for their own
// college and sees ONLY the entries they added themselves (never the CEO's entries or any
// totals). Admin edits / deletes go through CEO approval.

async function loadExpense(id: string): Promise<Row> {
  const { data, error } = await db().from("fee_expenses").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Could not load expense");
  if (!data) throw new FinanceError("Expense not found", 404);
  return data as Row;
}

function assertExpenseAccess(user: SessionUser, row: Row) {
  assertAdminOwnRecent(user, row, "Expenses");
}

export async function listExpenses(user: SessionUser, yearInput: string): Promise<ExpenseRow[]> {
  assertFinanceUser(user);
  const year = academicYear(yearInput);
  if (user.role === "ceo") {
    const rows = await selectAll("fee_expenses", (q) => q.eq("academic_year", year));
    return rows.map((r) => toExpense(r)).sort((a, b) => b.spentOn.localeCompare(a.spentOn));
  }
  const college = user.college ?? "";
  const cutoff = adminOwnedCutoff();
  const [rows, pending] = await Promise.all([
    selectAll("fee_expenses", (q) =>
      q
        .eq("academic_year", year)
        .eq("college", college)
        .eq("created_by", user.username)
        .gte("created_at", cutoff),
    ),
    selectAll(
      "fee_change_requests",
      (q) =>
        q
          .eq("college", college)
          .eq("academic_year", year)
          .eq("entity", "expense")
          .eq("status", "pending")
          .eq("requested_by", user.username),
      "id, entity_id",
    ),
  ]);
  const flagged = new Set(pending.map((r) => String(r.entity_id)));
  return rows
    .map((r) => toExpense(r, flagged.has(String(r.id))))
    .sort((a, b) => b.spentOn.localeCompare(a.spentOn));
}

function cleanExpense(input: Row, partial: boolean): Row {
  const out: Row = {};
  const has = (k: string) => input[k] !== undefined;
  if (!partial || has("college")) {
    out.college = oneOf(input.college, [...COLLEGES, "common"] as string[], "College");
  }
  if (!partial || has("spentOn")) out.spent_on = dateOnly(input.spentOn, "Date");
  if (!partial || has("category") || has("otherFor")) {
    const picked = text(input.category, "Category", 60, !partial);
    if (picked === "Others") {
      // Dropdown "Others" → store the free-text purpose as the category
      out.category = text(input.otherFor, "Expense for", 60, true);
    } else if (picked) {
      // Fixed list, or a previously saved custom purpose (edits)
      out.category = picked;
    }
  }
  if (!partial || has("amount")) out.amount = money(input.amount, "Amount");
  if (!partial || has("description")) {
    out.description = text(input.description, "Details", 300);
  }
  return out;
}

export async function createExpense(user: SessionUser, input: Row): Promise<ExpenseRow> {
  assertFinanceUser(user);
  const year = academicYear(input.academicYear);
  // Admins can only add for their own college, never "common"
  const fields = cleanExpense(
    user.role === "admin" ? { ...input, college: user.college ?? "" } : input,
    false,
  );
  const { data, error } = await db()
    .from("fee_expenses")
    .insert({ ...fields, academic_year: year, created_by: user.username })
    .select("*")
    .single();
  if (error || !data) fail(error, "Could not save expense");
  await audit(user, "expense.create", "expense", String(data.id), String(fields.college), fields);
  return toExpense(data as Row);
}

export async function changeExpense(
  user: SessionUser,
  id: string,
  action: "update" | "delete",
  input: Row,
): Promise<ChangeResult> {
  assertFinanceUser(user);
  const row = await loadExpense(id);
  assertExpenseAccess(user, row);
  const label = `${row.category} · ${formatDate(String(row.spent_on))} · ${formatRupees(Number(row.amount))}`;

  if (action === "delete") {
    if (user.role === "ceo") {
      await applyExpenseDelete(user, id);
      return { applied: true };
    }
    const requestId = await openRequest(user, "expense", row, "delete", {}, {}, `Delete expense: ${label}`);
    return { applied: false, requestId };
  }

  // Admins cannot move an expense to another college
  const cleanInput = user.role === "admin" ? { ...input, college: undefined } : input;
  const fields = cleanExpense(cleanInput, true);
  const { oldValues, newValues } = diff(row, fields);
  if (Object.keys(newValues).length === 0) throw new FinanceError("No changes to save");

  if (user.role === "ceo") {
    await applyExpenseUpdate(id, newValues);
    await audit(user, "expense.update", "expense", id, String(row.college), {
      changes: describeChange(oldValues, newValues),
    });
    return { applied: true };
  }
  const requestId = await openRequest(
    user,
    "expense",
    row,
    "update",
    oldValues,
    newValues,
    `Expense ${row.category} — ${describeChange(oldValues, newValues)}`,
  );
  return { applied: false, requestId };
}

async function applyExpenseUpdate(id: string, values: Row) {
  const { error } = await db().from("fee_expenses").update(values).eq("id", id);
  if (error) fail(error, "Could not update expense");
}

async function applyExpenseDelete(user: SessionUser, id: string) {
  const row = await loadExpense(id);
  await audit(user, "expense.delete", "expense", id, String(row.college), { expense: row });
  const { error } = await db().from("fee_expenses").delete().eq("id", id);
  if (error) fail(error, "Could not delete expense");
}

function cleanExpenseFromDb(values: Row): Row {
  return cleanExpense(
    {
      college: values.college,
      spentOn: values.spent_on,
      category: values.category,
      amount: values.amount,
      description: values.description,
    },
    true,
  );
}

// ---------- CEO dashboard ----------

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getSummary(user: SessionUser, yearInput: string): Promise<FinanceSummary> {
  assertCeo(user);
  const year = academicYear(yearInput);

  const [students, payments, expenses, salaries, pending] = await Promise.all([
    selectAll("fee_students", (q) => q.eq("academic_year", year)),
    selectAll("fee_payments", (q) => q.eq("academic_year", year)),
    selectAll("fee_expenses", (q) => q.eq("academic_year", year)),
    selectAll("fee_salaries", (q) => q.eq("academic_year", year)),
    selectAll("fee_change_requests", (q) => q.eq("status", "pending"), "id"),
  ]);

  const paidBy = new Map<string, number>();
  for (const p of payments) {
    paidBy.set(String(p.student_id), (paidBy.get(String(p.student_id)) ?? 0) + Number(p.amount));
  }

  const colleges: CollegeSummary[] = COLLEGES.map((college) => {
    const mine = students.filter((s) => s.college === college);
    let totalFee = 0;
    let collected = 0;
    const byClass = CLASS_LEVELS.map((classLevel) => ({
      classLevel,
      students: 0,
      totalFee: 0,
      collected: 0,
    }));
    const owing: CollegeSummary["topPending"] = [];

    for (const s of mine) {
      const fee = Number(s.total_fee);
      const paid = paidBy.get(String(s.id)) ?? 0;
      totalFee += fee;
      collected += paid;
      const bucket = byClass.find((b) => b.classLevel === s.class_level);
      if (bucket) {
        bucket.students += 1;
        bucket.totalFee += fee;
        bucket.collected += paid;
      }
      if (fee - paid > 0) {
        owing.push({
          id: String(s.id),
          name: String(s.name),
          classLevel: s.class_level as ClassLevelFin,
          pending: round2(fee - paid),
        });
      }
    }
    const spent = expenses
      .filter((e) => e.college === college)
      .reduce((sum, e) => sum + Number(e.amount), 0);
    const paidSalaries = salaries
      .filter((s) => s.college === college)
      .reduce((sum, s) => sum + Number(s.amount), 0);

    return {
      college,
      students: mine.length,
      totalFee: round2(totalFee),
      collected: round2(collected),
      pending: round2(Math.max(0, totalFee - collected)),
      expenses: round2(spent),
      salaries: round2(paidSalaries),
      net: round2(collected - spent - paidSalaries),
      byClass: byClass.map((b) => ({
        ...b,
        totalFee: round2(b.totalFee),
        collected: round2(b.collected),
      })),
      topPending: owing.sort((a, b) => b.pending - a.pending).slice(0, 10),
    };
  });

  const commonSpend = expenses
    .filter((e) => e.college === "common")
    .reduce((sum, e) => sum + Number(e.amount), 0);

  const totals = {
    students: colleges.reduce((s, c) => s + c.students, 0),
    totalFee: round2(colleges.reduce((s, c) => s + c.totalFee, 0)),
    collected: round2(colleges.reduce((s, c) => s + c.collected, 0)),
    pending: round2(colleges.reduce((s, c) => s + c.pending, 0)),
    expenses: round2(colleges.reduce((s, c) => s + c.expenses, 0) + commonSpend),
    salaries: round2(colleges.reduce((s, c) => s + c.salaries, 0)),
    net: 0,
  };
  totals.net = round2(totals.collected - totals.expenses - totals.salaries);

  const monthly = new Map<string, { collected: number; expenses: number }>();
  const bump = (month: string, key: "collected" | "expenses", amount: number) => {
    const entry = monthly.get(month) ?? { collected: 0, expenses: 0 };
    entry[key] += amount;
    monthly.set(month, entry);
  };
  for (const p of payments) bump(String(p.paid_on).slice(0, 7), "collected", Number(p.amount));
  for (const e of expenses) bump(String(e.spent_on).slice(0, 7), "expenses", Number(e.amount));
  for (const s of salaries) bump(String(s.paid_on).slice(0, 7), "expenses", Number(s.amount));

  const byCategory = new Map<string, number>();
  for (const e of expenses) {
    byCategory.set(String(e.category), (byCategory.get(String(e.category)) ?? 0) + Number(e.amount));
  }
  if (totals.salaries > 0) byCategory.set("Staff salaries", totals.salaries);

  return {
    academicYear: year,
    colleges,
    totals,
    monthly: [...monthly.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({
        month,
        collected: round2(v.collected),
        expenses: round2(v.expenses),
      })),
    expensesByCategory: [...byCategory.entries()]
      .map(([category, amount]) => ({ category, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount),
    pendingRequests: pending.length,
  };
}

// ---------- import (old data) ----------

export type ImportInputRow = {
  college?: string;
  academicYear?: string;
  name?: string;
  classLevel?: string;
  combination?: string;
  phone?: string;
  parentName?: string;
  totalFee?: string | number;
  paidAmount?: string | number;
  paidOn?: string;
};

export type ImportResult = {
  created: number;
  skipped: number;
  paymentsAdded: number;
  errors: { row: number; message: string }[];
};

function normalizeClass(value: unknown): string {
  const v = String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (["pu1", "puc1", "1", "i", "puci", "1stpuc", "1stpu"].includes(v)) return "pu1";
  if (["pu2", "puc2", "2", "ii", "pucii", "2ndpuc", "2ndpu"].includes(v)) return "pu2";
  return v;
}

function normalizeCollege(value: unknown): string {
  const v = String(value ?? "").toLowerCase();
  if (v.includes("ntss") || v.includes("dharwad")) return "ntss";
  if (v.includes("nes") || v.includes("alnavar")) return "nes";
  return v.trim();
}

function normalizeDate(value: unknown): string {
  const v = String(value ?? "").trim();
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return v;
}

export async function importStudents(
  user: SessionUser,
  rows: ImportInputRow[],
): Promise<ImportResult> {
  assertCeo(user);
  if (!Array.isArray(rows) || rows.length === 0) throw new FinanceError("No rows to import");
  if (rows.length > 3000) throw new FinanceError("Import at most 3000 rows at a time");

  const result: ImportResult = { created: 0, skipped: 0, paymentsAdded: 0, errors: [] };
  const existing = new Map<string, true>();
  const key = (college: string, year: string, name: string, level: string, phone: string) =>
    [college, year, name.toLowerCase(), level, phone].join("|");

  const current = await selectAll("fee_students", (q) => q, "id, college, academic_year, name, class_level, phone");
  for (const s of current) {
    existing.set(
      key(String(s.college), String(s.academic_year), String(s.name), String(s.class_level), String(s.phone ?? "")),
      true,
    );
  }

  for (let i = 0; i < rows.length; i++) {
    const rowNumber = i + 2; // header is row 1
    const raw = rows[i];
    try {
      const college = normalizeCollege(raw.college);
      assertCollegeAccess(user, college);
      const year = academicYear(raw.academicYear);
      const fields = cleanStudentFields(
        {
          name: raw.name,
          classLevel: normalizeClass(raw.classLevel),
          combination: raw.combination,
          parentName: raw.parentName,
          phone: raw.phone,
          totalFee: raw.totalFee,
          notes: "",
        },
        false,
      );
      const dedupe = key(college, year, String(fields.name), String(fields.class_level), String(fields.phone));
      if (existing.has(dedupe)) {
        result.skipped += 1;
        continue;
      }

      const paidRaw = String(raw.paidAmount ?? "").trim();
      const paid = paidRaw === "" ? 0 : money(paidRaw, "Paid amount", true);
      const paidOn = paid > 0 ? dateOnly(normalizeDate(raw.paidOn), "Paid on date") : "";

      const { data, error } = await db()
        .from("fee_students")
        .insert({ ...fields, college, academic_year: year, created_by: user.username })
        .select("id")
        .single();
      if (error || !data) throw new FinanceError(error?.message || "Could not save", 500);
      existing.set(dedupe, true);
      result.created += 1;

      if (paid > 0) {
        const { error: payError } = await db().from("fee_payments").insert({
          student_id: data.id,
          college,
          academic_year: year,
          amount: paid,
          paid_on: paidOn,
          mode: "other",
          receipt_no: "",
          note: "Imported from old records",
          created_by: user.username,
        });
        if (payError) throw new FinanceError(payError.message, 500);
        result.paymentsAdded += 1;
      }
    } catch (e) {
      result.errors.push({
        row: rowNumber,
        message: e instanceof Error ? e.message : "Could not import this row",
      });
    }
  }

  await audit(user, "import", "student", "", "", {
    created: result.created,
    skipped: result.skipped,
    payments: result.paymentsAdded,
    errors: result.errors.length,
  });
  return result;
}

// ---------- import: complete records (students + dated payments + expenses + salaries) ----------

export type FullImportInput = {
  students?: Array<{
    ref?: string;
    college?: string;
    academicYear?: string;
    name?: string;
    classLevel?: string;
    totalFee?: string | number;
  }>;
  payments?: Array<{
    studentRef?: string;
    paidOn?: string;
    amount?: string | number;
    mode?: string;
    receiptNo?: string;
    note?: string;
  }>;
  expenses?: Array<{
    college?: string;
    academicYear?: string;
    spentOn?: string;
    category?: string;
    amount?: string | number;
    description?: string;
  }>;
  salaries?: Array<{
    college?: string;
    academicYear?: string;
    staffName?: string;
    designation?: string;
    salaryMonth?: string;
    amount?: string | number;
    paidOn?: string;
    mode?: string;
    note?: string;
  }>;
};

export type FullImportResult = {
  students: { added: number; skipped: number };
  payments: { added: number; skipped: number };
  expenses: { added: number; skipped: number };
  salaries: { added: number; skipped: number };
  errors: string[];
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

export async function importFullRecords(
  user: SessionUser,
  input: FullImportInput,
): Promise<FullImportResult> {
  assertCeo(user);
  const students = Array.isArray(input.students) ? input.students : [];
  const payments = Array.isArray(input.payments) ? input.payments : [];
  const expenses = Array.isArray(input.expenses) ? input.expenses : [];
  const salaries = Array.isArray(input.salaries) ? input.salaries : [];
  if (students.length + payments.length + expenses.length + salaries.length === 0) {
    throw new FinanceError("The file has nothing to import");
  }
  if (students.length > 3000 || payments.length > 10000 || expenses.length > 3000 || salaries.length > 3000) {
    throw new FinanceError("The file is too large for one import");
  }

  const result: FullImportResult = {
    students: { added: 0, skipped: 0 },
    payments: { added: 0, skipped: 0 },
    expenses: { added: 0, skipped: 0 },
    salaries: { added: 0, skipped: 0 },
    errors: [],
  };
  const note = (message: string) => {
    if (result.errors.length < 60) result.errors.push(message);
  };
  const by = user.username;
  const studentKey = (college: string, year: string, name: string, level: string) =>
    [college, year, name.toLowerCase(), level].join("|");

  // ----- students -----
  const existingStudents = await selectAll("fee_students", (q) => q, "id, college, academic_year, name, class_level");
  const studentIds = new Map<string, string>(); // dedupe key -> id
  for (const s of existingStudents) {
    studentIds.set(
      studentKey(String(s.college), String(s.academic_year), String(s.name), String(s.class_level)),
      String(s.id),
    );
  }
  const refToKey = new Map<string, string>();
  const refToCollegeYear = new Map<string, { college: string; year: string }>();
  const toInsert: Row[] = [];
  const insertKeys = new Set<string>();
  students.forEach((raw, i) => {
    try {
      const college = normalizeCollege(raw.college);
      if (!COLLEGES.includes(college as FinCollege)) throw new FinanceError("College is not valid");
      const year = academicYear(raw.academicYear);
      const fields = cleanStudentFields(
        {
          name: raw.name,
          classLevel: normalizeClass(raw.classLevel),
          combination: "",
          parentName: "",
          phone: "",
          totalFee: raw.totalFee,
          notes: "",
        },
        false,
      );
      const key = studentKey(college, year, String(fields.name), String(fields.class_level));
      const ref = String(raw.ref ?? "").trim();
      if (ref) {
        refToKey.set(ref, key);
        refToCollegeYear.set(ref, { college, year });
      }
      if (studentIds.has(key) || insertKeys.has(key)) {
        result.students.skipped += 1;
        return;
      }
      insertKeys.add(key);
      toInsert.push({ ...fields, college, academic_year: year, created_by: by });
    } catch (e) {
      note(`Student ${i + 1}: ${e instanceof Error ? e.message : "invalid"}`);
    }
  });
  for (const part of chunk(toInsert, 200)) {
    const { data, error } = await db()
      .from("fee_students")
      .insert(part)
      .select("id, college, academic_year, name, class_level");
    if (error) fail(error, "Could not save students");
    for (const s of data ?? []) {
      studentIds.set(
        studentKey(String(s.college), String(s.academic_year), String(s.name), String(s.class_level)),
        String(s.id),
      );
      result.students.added += 1;
    }
  }

  // ----- payments -----
  const existingPayments = await selectAll("fee_payments", (q) => q, "student_id, paid_on, amount, receipt_no");
  const payKey = (studentId: string, paidOn: string, amount: number, receipt: string) =>
    [studentId, paidOn, amount.toFixed(2), receipt].join("|");
  const seenPay = new Set(
    existingPayments.map((p) =>
      payKey(String(p.student_id), String(p.paid_on), Number(p.amount), String(p.receipt_no ?? "")),
    ),
  );
  const payRows: Row[] = [];
  payments.forEach((raw, i) => {
    try {
      const ref = String(raw.studentRef ?? "").trim();
      const key = refToKey.get(ref);
      const studentId = key ? studentIds.get(key) : undefined;
      const scope = refToCollegeYear.get(ref);
      if (!studentId || !scope) throw new FinanceError("Student not found for this payment");
      const fields = cleanPaymentFields(
        {
          amount: raw.amount,
          paidOn: raw.paidOn,
          mode: raw.mode || "other",
          receiptNo: raw.receiptNo,
          note: raw.note,
        },
        false,
      );
      const k = payKey(studentId, String(fields.paid_on), Number(fields.amount), String(fields.receipt_no));
      if (seenPay.has(k)) {
        result.payments.skipped += 1;
        return;
      }
      seenPay.add(k);
      payRows.push({
        ...fields,
        student_id: studentId,
        college: scope.college,
        academic_year: scope.year,
        created_by: by,
      });
    } catch (e) {
      note(`Payment ${i + 1}: ${e instanceof Error ? e.message : "invalid"}`);
    }
  });
  for (const part of chunk(payRows, 300)) {
    const { error } = await db().from("fee_payments").insert(part);
    if (error) fail(error, "Could not save payments");
    result.payments.added += part.length;
  }

  // ----- expenses -----
  const existingExpenses = await selectAll("fee_expenses", (q) => q, "college, spent_on, category, amount, description");
  const expKey = (college: string, date: string, category: string, amount: number, description: string) =>
    [college, date, category.toLowerCase(), amount.toFixed(2), description.toLowerCase()].join("|");
  const seenExp = new Set(
    existingExpenses.map((e) =>
      expKey(String(e.college), String(e.spent_on), String(e.category), Number(e.amount), String(e.description ?? "")),
    ),
  );
  const expRows: Row[] = [];
  expenses.forEach((raw, i) => {
    try {
      const year = academicYear(raw.academicYear);
      const fields = cleanExpense(
        {
          college: normalizeCollege(raw.college),
          spentOn: raw.spentOn,
          category: raw.category,
          amount: raw.amount,
          description: raw.description,
        },
        false,
      );
      const k = expKey(
        String(fields.college),
        String(fields.spent_on),
        String(fields.category),
        Number(fields.amount),
        String(fields.description),
      );
      if (seenExp.has(k)) {
        result.expenses.skipped += 1;
        return;
      }
      seenExp.add(k);
      expRows.push({ ...fields, academic_year: year, created_by: by });
    } catch (e) {
      note(`Expense ${i + 1}: ${e instanceof Error ? e.message : "invalid"}`);
    }
  });
  for (const part of chunk(expRows, 300)) {
    const { error } = await db().from("fee_expenses").insert(part);
    if (error) fail(error, "Could not save expenses");
    result.expenses.added += part.length;
  }

  // ----- salaries -----
  const existingSalaries = await selectAll("fee_salaries", (q) => q, "college, staff_name, salary_month, amount, paid_on");
  const salKey = (college: string, staff: string, month: string, amount: number, paidOn: string) =>
    [college, staff.toLowerCase(), month, amount.toFixed(2), paidOn].join("|");
  const seenSal = new Set(
    existingSalaries.map((s) =>
      salKey(String(s.college), String(s.staff_name), String(s.salary_month), Number(s.amount), String(s.paid_on)),
    ),
  );
  const salRows: Row[] = [];
  salaries.forEach((raw, i) => {
    try {
      const college = normalizeCollege(raw.college);
      if (!COLLEGES.includes(college as FinCollege)) throw new FinanceError("College is not valid");
      const year = academicYear(raw.academicYear);
      const fields = cleanSalaryFields(
        {
          staffName: raw.staffName,
          designation: raw.designation,
          salaryMonth: raw.salaryMonth,
          amount: raw.amount,
          paidOn: raw.paidOn,
          mode: raw.mode || "bank",
          note: raw.note,
        },
        false,
      );
      const k = salKey(
        college,
        String(fields.staff_name),
        String(fields.salary_month),
        Number(fields.amount),
        String(fields.paid_on),
      );
      if (seenSal.has(k)) {
        result.salaries.skipped += 1;
        return;
      }
      seenSal.add(k);
      salRows.push({ ...fields, college, academic_year: year, created_by: by });
    } catch (e) {
      note(`Salary ${i + 1}: ${e instanceof Error ? e.message : "invalid"}`);
    }
  });
  for (const part of chunk(salRows, 300)) {
    const { error } = await db().from("fee_salaries").insert(part);
    if (error) fail(error, "Could not save salaries");
    result.salaries.added += part.length;
  }

  await audit(user, "import.full", "import", "", "", {
    students: result.students,
    payments: result.payments,
    expenses: result.expenses,
    salaries: result.salaries,
    errors: result.errors.length,
  });
  return result;
}

// ---------- backup ----------

export async function exportEverything() {
  const [students, payments, expenses, salaries, requests, auditLog] = await Promise.all([
    selectAll("fee_students"),
    selectAll("fee_payments"),
    selectAll("fee_expenses"),
    selectAll("fee_salaries"),
    selectAll("fee_change_requests"),
    selectAll("fee_audit_log"),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    fee_students: students,
    fee_payments: payments,
    fee_expenses: expenses,
    fee_salaries: salaries,
    fee_change_requests: requests,
    fee_audit_log: auditLog,
  };
}
