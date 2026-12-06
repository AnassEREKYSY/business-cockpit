-- VAT and reminders. Only adds things: your data is not touched, and running it twice is harmless.
-- VAT rate of one revenue line (null = the default rule of the VAT settings).
alter table cockpit.entries add column if not exists vat_rate numeric(6,3);

-- A recorded payment is either URSSAF contributions or VAT.
alter table cockpit.tax_payments add column if not exists kind text not null default 'urssaf';
do $$ begin
  alter table cockpit.tax_payments add constraint tax_payments_kind_check check (kind in ('urssaf', 'vat'));
exception when duplicate_object then null; end $$;

-- What happened to each reminder: read in the app, marked done, emailed.
-- key is a reminder id (for example 'urssaf:2026-12-31') or one of its sendings ('urssaf:2026-12-31@2027-01-08').
create table if not exists cockpit.reminders (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  key        text not null check (char_length(key) <= 200),
  read_at    timestamptz,
  done_at    timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table cockpit.reminders enable row level security;
drop policy if exists "own reminders" on cockpit.reminders;
create policy "own reminders" on cockpit.reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on cockpit.reminders to authenticated;
revoke all on cockpit.reminders from anon;
grant all on cockpit.reminders to service_role;
