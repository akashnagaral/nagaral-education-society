/** Shared (browser + server) types and helpers for the fees dashboard. */

export type FinCollege = "ntss" | "nes";
export type PayMode = "cash" | "upi" | "bank" | "cheque" | "other";
export type ClassLevelFin = "pu1" | "pu2";

export const FIN_COLLEGES: { id: FinCollege; label: string }[] = [
  { id: "ntss", label: "NTSS Dharwad" },
  { id: "nes", label: "NES Alnavar" },
];

export const PAY_MODES: { id: PayMode; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "upi", label: "UPI" },
  { id: "bank", label: "Bank transfer" },
  { id: "cheque", label: "Cheque" },
  { id: "other", label: "Other" },
];

export const CLASS_LEVELS: { id: ClassLevelFin; label: string }[] = [
  { id: "pu1", label: "PUC I" },
  { id: "pu2", label: "PUC II" },
];

/** Fixed expense types shown in the dropdown. "Others" asks for a short free-text purpose. */
export const EXPENSE_CATEGORIES = [
  "Hostel rent",
  "Food",
  "Transport",
  "Lab & equipment",
  "Books & stationery",
  "Uniform",
  "Journal & manual",
  "Academic fees",
  "Mobile recharge",
  "Marketing",
  "Training",
  "Repairs",
  "Electricity & water",
  "Others",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_OTHER = "Others";

export type PaymentRow = {
  id: string;
  studentId: string;
  amount: number;
  paidOn: string;
  mode: PayMode;
  receiptNo: string;
  note: string;
  createdBy: string;
  createdAt: string;
};

export type StudentRow = {
  id: string;
  college: FinCollege;
  academicYear: string;
  name: string;
  classLevel: ClassLevelFin;
  combination: string;
  parentName: string;
  phone: string;
  totalFee: number;
  notes: string;
  createdBy: string;
  createdAt: string;
  paid: number;
  pending: number;
  payments: PaymentRow[];
  /** An edit or delete for this student is waiting for CEO approval */
  hasPendingRequest: boolean;
};

export type ExpenseRow = {
  id: string;
  college: FinCollege | "common";
  academicYear: string;
  spentOn: string;
  category: string;
  amount: number;
  description: string;
  createdBy: string;
  createdAt: string;
  /** An edit or delete is waiting for CEO approval */
  hasPendingRequest: boolean;
};

export type SalaryRow = {
  id: string;
  college: FinCollege;
  academicYear: string;
  staffName: string;
  designation: string;
  /** The month the salary is for, "2026-06" */
  salaryMonth: string;
  amount: number;
  paidOn: string;
  mode: PayMode;
  note: string;
  createdBy: string;
  createdAt: string;
  /** An edit or delete is waiting for CEO approval */
  hasPendingRequest: boolean;
};

export type ChangeRequestRow = {
  id: string;
  entity: "student" | "payment" | "salary" | "expense";
  entityId: string;
  action: "update" | "delete";
  college: FinCollege;
  academicYear: string;
  summary: string;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  status: "pending" | "approved" | "rejected";
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string;
};

export type CollegeSummary = {
  college: FinCollege;
  students: number;
  totalFee: number;
  collected: number;
  pending: number;
  expenses: number;
  salaries: number;
  net: number;
  byClass: { classLevel: ClassLevelFin; students: number; totalFee: number; collected: number }[];
  topPending: { id: string; name: string; classLevel: ClassLevelFin; pending: number }[];
};

export type FinanceSummary = {
  academicYear: string;
  colleges: CollegeSummary[];
  totals: {
    students: number;
    totalFee: number;
    collected: number;
    pending: number;
    expenses: number;
    salaries: number;
    net: number;
  };
  monthly: { month: string; collected: number; expenses: number }[];
  expensesByCategory: { category: string; amount: number }[];
  pendingRequests: number;
};

/** Indian academic year starts in June: Jun 2026 -> "2026-27". */
export function currentAcademicYear(now = new Date()): string {
  const y = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

export function isValidAcademicYear(value: string): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return false;
  const start = Number(m[1]);
  return start >= 2000 && start <= 2100 && Number(m[2]) === (start + 1) % 100;
}

export function formatRupees(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-06" -> "Jun 2026" */
export function formatMonth(value: string): string {
  const [y, m] = value.split("-");
  return `${MONTH_NAMES[Number(m) - 1] ?? m} ${y}`;
}

export function classLabel(level: ClassLevelFin): string {
  return level === "pu1" ? "PUC I" : "PUC II";
}
