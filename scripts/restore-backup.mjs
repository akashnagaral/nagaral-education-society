/**
 * Restore fee data from a backup file into Supabase.
 *
 *   node scripts/restore-backup.mjs path/to/fees-2026-12-02.json
 *
 * Uses NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
 * It UPSERTS by id: rows in the backup are put back (or overwritten); rows that exist
 * now but are not in the backup are left alone. Run supabase/finance.sql first if the
 * tables are missing.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { resolve } from "path";

function loadEnvLocal() {
  try {
    const raw = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (!m) continue;
      const key = m[1].trim();
      if (!process.env[key]) process.env[key] = m[2].trim();
    }
  } catch {
    // ignore
  }
}
loadEnvLocal();

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/restore-backup.mjs <backup.json>");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const backup = JSON.parse(readFileSync(resolve(file), "utf8"));
const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Parents before children (payments reference students)
const ORDER = [
  "fee_students",
  "fee_payments",
  "fee_expenses",
  "fee_salaries",
  "fee_change_requests",
  "fee_audit_log",
];

let failed = false;
for (const table of ORDER) {
  const rows = backup[table];
  if (!Array.isArray(rows)) {
    console.log(`${table}: not in this backup, skipped`);
    continue;
  }
  let done = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: "id" });
    if (error) {
      console.error(`${table}: FAILED at row ${i} — ${error.message}`);
      failed = true;
      break;
    }
    done += chunk.length;
  }
  console.log(`${table}: restored ${done} of ${rows.length}`);
}
process.exit(failed ? 1 : 0);
