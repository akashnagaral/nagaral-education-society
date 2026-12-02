/** Tiny CSV reader (handles quotes, commas in quotes, BOM, CRLF). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const ALIASES: Record<string, string[]> = {
  college: ["college", "institution", "campus"],
  academicYear: ["academicyear", "academic_year", "year", "ay", "session"],
  name: ["name", "studentname", "student_name", "student", "fullname"],
  classLevel: ["class", "classlevel", "class_level", "puc", "pu", "course", "year_of_study"],
  combination: ["combination", "combo", "subjects", "stream", "group"],
  phone: ["phone", "mobile", "mobileno", "contact", "phonenumber", "parentphone"],
  parentName: ["parent", "parentname", "parent_name", "father", "fathername", "guardian"],
  totalFee: ["totalfee", "total_fee", "fee", "fees", "total", "totalfees", "feeamount"],
  paidAmount: ["paid", "paidamount", "paid_amount", "collected", "amountpaid", "feepaid", "received"],
  paidOn: ["paidon", "paid_on", "date", "paymentdate", "payment_date", "paiddate"],
};

function normHeader(h: string) {
  return h.trim().toLowerCase().replace(/[\s\-_.]/g, "");
}

export type ImportPreviewRow = {
  college: string;
  academicYear: string;
  name: string;
  classLevel: string;
  combination: string;
  phone: string;
  parentName: string;
  totalFee: string;
  paidAmount: string;
  paidOn: string;
};

export function csvToImportRows(csv: string): {
  rows: ImportPreviewRow[];
  missing: string[];
} {
  const table = parseCsv(csv);
  if (table.length < 2) return { rows: [], missing: ["a header row and at least one student"] };

  const headers = table[0].map(normHeader);
  const index: Record<string, number> = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const found = headers.findIndex((h) => names.map(normHeader).includes(h));
    if (found >= 0) index[field] = found;
  }

  const required = ["college", "academicYear", "name", "classLevel", "totalFee"];
  const missing = required.filter((f) => index[f] === undefined);
  if (missing.length) return { rows: [], missing };

  const get = (cells: string[], field: string) =>
    index[field] === undefined ? "" : (cells[index[field]] ?? "").trim();

  const rows = table.slice(1).map((cells) => ({
    college: get(cells, "college"),
    academicYear: get(cells, "academicYear"),
    name: get(cells, "name"),
    classLevel: get(cells, "classLevel"),
    combination: get(cells, "combination"),
    phone: get(cells, "phone"),
    parentName: get(cells, "parentName"),
    totalFee: get(cells, "totalFee"),
    paidAmount: get(cells, "paidAmount"),
    paidOn: get(cells, "paidOn"),
  }));
  return { rows, missing: [] };
}

export const IMPORT_TEMPLATE =
  "college,academic_year,student_name,class_level,combination,phone,parent_name,total_fee,paid_amount,paid_on\n" +
  "ntss,2025-26,Sample Student,pu1,PCMB,9876543210,Sample Parent,60000,30000,2025-07-15\n";
