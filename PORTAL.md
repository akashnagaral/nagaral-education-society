# Portal + Fees dashboard + Supabase setup

## Logins

Passwords are **not** stored in this repo (it is public). `src/lib/portal-users.ts` holds only
password **hashes**.

To change or add a password:

```bash
node scripts/hash-password.mjs "the new password"   # prints a hash
node scripts/hash-password.mjs --random              # makes a random password + its hash
```

Paste the hash into `portal-users.ts`, then redeploy. Never commit the password itself.

| Username | Access |
|----------|--------|
| owner@nes.com | CEO: fees dashboard, expenses, approvals, import & backup |
| admin.ntss@nes.com | NTSS admin: NTSS students & fees, documents |
| admin.alnavar@nes.com | NES admin: NES students & fees, documents |
| faculty.ntss@nes.com / faculty.alnavar@nes.com | Teachers: documents + enquiries |
| pu1/pu2.ntss@nes.com, pu1/pu2.alnavar@nes.com | Students: documents only |

## Fees & accounts (`/finance`)

**Who sees what**

- **CEO** — everything: totals, collected, pending, expenses, both colleges, all years.
- **College admins** — only their own college. They see each student's details, total fee,
  payments (dates, amounts, modes) and pending balance, and can add students, payments,
  expenses and salaries. Expenses and salaries they add are visible to them for **7 days**
  only. They never see college totals, the CEO's entries or profit. Edits and deletes
  (including payments) are sent to the CEO and only happen after approval.
- **Teachers / students** — no access.

Every action is written to an audit log. Deleted records are kept inside the log
(and in backups), so a mistaken approval can be restored by hand.

### One-time database setup

1. Supabase → **SQL Editor** → run `supabase/schema.sql` (if not already), then
   `supabase/finance.sql`.
2. The finance tables have row level security on with no public policies, so the public
   `anon` key can read nothing. Only the server's `SUPABASE_SERVICE_ROLE_KEY` can.
3. `SUPABASE_SERVICE_ROLE_KEY` **must** be set in Vercel (the fees dashboard refuses to
   use the anon key).

### Moving old data in

CEO → **Import & backup** → download the template, paste your old sheet into that layout
(or export the sheet as CSV with matching column names), then upload it. Re-importing the
same file will not create duplicates.

### Backups (free plan has none of its own)

- CEO → **Import & backup** → **Download backup** (JSON of every table). Do this regularly.
- Nightly automatic copy: a GitHub Action in the **private** repo `nes-fees-backup`
  calls `/api/cron/backup` at 3:00 AM IST with a secret and commits the JSON. It needs:
  `CRON_SECRET` set in Vercel, and the same value saved as the repo secret `BACKUP_SECRET`
  (plus `BACKUP_URL` = `https://nagaral.in/api/cron/backup`). No GitHub token is stored on the website.
  Failures are emailed by GitHub. This nightly read also keeps the Supabase project awake.
- Restore: `node scripts/restore-backup.mjs path/to/fees-YYYY-MM-DD.json`.

### Google Sheet copy for the CEO (optional, read-only)

Supabase is the real database. Every night (and on the **Update Google Sheet now** button
under Import & backup) the site rewrites a **private** Google Sheet with Summary, Students,
Payments, Expenses, Salaries and Approvals tabs, so the CEO can filter and chart in Sheets.
Edits made in that sheet never come back and are overwritten at the next refresh.

Setup: Google Cloud Console → create a project → enable **Google Sheets API** → IAM →
Service accounts → create one → Keys → add a JSON key. Create a **new** sheet, share it
(Editor) with the service account's email and with the CEO only (never "anyone with the
link"). Set `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY` (the `private_key`
value) and `GOOGLE_SHEET_ID` (the long id in the sheet URL) in Vercel.

### Expenses

The CEO can add any expense (for NTSS, NES or both). A college admin can also add expenses
for their own college. Expense type is a fixed dropdown (hostel rent, food, transport, lab…);
choosing **Others** asks for a short free-text purpose. Admins see only the entries they
added in the **last 7 days**, never the CEO's entries or any totals. Edits and deletes by
admins need CEO approval.

### Moving the full old history in

CEO → **Import & backup** → **Import complete records** accepts a `.json` file with
students, every dated payment, expenses and salaries (re-importing never duplicates).
Keep that file out of the repository: it holds student and financial data.

### Salaries (optional)

The CEO can record and see all staff salaries. A college admin can also add salaries for
their own college, and sees only the entries they added in the **last 7 days** (no college
totals). Edits and deletes by admins need CEO approval. Salaries count towards "spent" on
the CEO dashboard only.

## Documents portal (auto-delete, free storage)

Uploaded documents are kept for **7 days**, then removed automatically
(file + database row) whenever someone opens the portal or uploads.
If more than **40** live files exist, the **oldest** are deleted first.
Maximum **5 MB** per file.

## Connect Supabase (free)

1. https://supabase.com → create a project (region close to India, e.g. Singapore).
2. **SQL Editor** → run `supabase/schema.sql`, then `supabase/finance.sql`.
3. **Storage** → confirm bucket **`portal-docs`** exists and is **Public**.
4. **Project Settings → API** → copy Project URL, anon key and service_role key.
5. Create `.env.local` (see `.env.example`) and restart `npm run dev`.

Without Supabase, document uploads fall back to `.data/` locally. The fees dashboard
needs Supabase.

## Environment variables

| Name | Needed for |
|------|------------|
| `PORTAL_SESSION_SECRET` | Sign-in sessions. **Required in production**, 24+ random characters. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Documents, enquiries |
| `SUPABASE_SERVICE_ROLE_KEY` | Fees dashboard (secret — never expose) |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY`, `GOOGLE_SHEET_ID` | Optional nightly read-only Google Sheet copy for the CEO |
| `CRON_SECRET` | 24+ chars. Lets the nightly GitHub backup call `/api/cron/backup` (must equal the repo secret `BACKUP_SECRET`) |

## Important

- Permanent board results you want forever belong on the **public website**; portal
  uploads are temporary.
- Do not publish logins or hashes on social media or the public website.
