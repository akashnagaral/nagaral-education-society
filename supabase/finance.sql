-- Fees & accounts for NES / NTSS.
-- Run in Supabase SQL Editor AFTER schema.sql. Safe to re-run.
--
-- Security: row level security is ON with NO policies, so the public (anon) key can
-- read or write NOTHING here. Only the Next.js server (service role key) can,
-- and it checks the logged-in role first.

create extension if not exists "pgcrypto";

-- Students and their total fee for one academic year
create table if not exists fee_students (
  id uuid primary key default gen_random_uuid(),
  college text not null check (college in ('ntss', 'nes')),
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  name text not null check (char_length(name) between 1 and 120),
  class_level text not null check (class_level in ('pu1', 'pu2')),
  combination text not null default '' check (char_length(combination) <= 20),
  parent_name text not null default '' check (char_length(parent_name) <= 120),
  phone text not null default '' check (char_length(phone) <= 20),
  total_fee numeric(12, 2) not null check (total_fee >= 0),
  notes text not null default '' check (char_length(notes) <= 500),
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists fee_students_scope_idx
  on fee_students (college, academic_year);

-- Every payment collected (date + amount)
create table if not exists fee_payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references fee_students (id) on delete cascade,
  college text not null check (college in ('ntss', 'nes')),
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  mode text not null default 'cash' check (mode in ('cash', 'upi', 'bank', 'cheque', 'other')),
  receipt_no text not null default '' check (char_length(receipt_no) <= 40),
  note text not null default '' check (char_length(note) <= 300),
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists fee_payments_student_idx on fee_payments (student_id);
create index if not exists fee_payments_scope_idx on fee_payments (college, academic_year);

-- Money spent (CEO adds anything; a college admin can add own-college entries, edits/deletes need CEO approval)
create table if not exists fee_expenses (
  id uuid primary key default gen_random_uuid(),
  college text not null check (college in ('ntss', 'nes', 'common')),
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  spent_on date not null,
  category text not null check (char_length(category) between 1 and 60),
  amount numeric(12, 2) not null check (amount > 0),
  description text not null default '' check (char_length(description) <= 300),
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists fee_expenses_scope_idx on fee_expenses (college, academic_year);

-- Staff salary payments (optional: CEO or the college admin can add; edits/deletes by admins need CEO approval)
create table if not exists fee_salaries (
  id uuid primary key default gen_random_uuid(),
  college text not null check (college in ('ntss', 'nes')),
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  staff_name text not null check (char_length(staff_name) between 1 and 120),
  designation text not null default '' check (char_length(designation) <= 60),
  salary_month text not null check (salary_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  mode text not null default 'bank' check (mode in ('cash', 'upi', 'bank', 'cheque', 'other')),
  note text not null default '' check (char_length(note) <= 300),
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists fee_salaries_scope_idx on fee_salaries (college, academic_year);

-- Admin edits / deletes wait here until the CEO approves
create table if not exists fee_change_requests (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('student', 'payment', 'salary', 'expense')),
  entity_id uuid not null,
  action text not null check (action in ('update', 'delete')),
  college text not null check (college in ('ntss', 'nes')),
  academic_year text not null,
  summary text not null default '',
  old_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by text not null,
  requested_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  decision_note text not null default ''
);

-- If the table already existed from an earlier run, allow the 'salary' and 'expense' entities too.
alter table fee_change_requests drop constraint if exists fee_change_requests_entity_check;
alter table fee_change_requests
  add constraint fee_change_requests_entity_check
  check (entity in ('student', 'payment', 'salary', 'expense'));

create index if not exists fee_change_requests_status_idx
  on fee_change_requests (status, requested_at desc);

-- Who did what, and when (never edited by the app)
create table if not exists fee_audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor text not null,
  actor_role text not null,
  action text not null,
  entity text not null,
  entity_id text not null default '',
  college text not null default '',
  detail jsonb not null default '{}'::jsonb
);

create index if not exists fee_audit_log_at_idx on fee_audit_log (at desc);

alter table fee_students enable row level security;
alter table fee_payments enable row level security;
alter table fee_expenses enable row level security;
alter table fee_salaries enable row level security;
alter table fee_change_requests enable row level security;
alter table fee_audit_log enable row level security;

-- No policies on purpose: anon / authenticated keys get no access.
revoke all on fee_students, fee_payments, fee_expenses, fee_salaries, fee_change_requests, fee_audit_log
  from anon, authenticated;

-- The server's secret key (service_role) must be able to use the tables.
grant all on fee_students, fee_payments, fee_expenses, fee_salaries, fee_change_requests, fee_audit_log
  to service_role;
