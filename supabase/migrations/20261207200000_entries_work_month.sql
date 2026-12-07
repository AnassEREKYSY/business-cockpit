-- Month the work of an invoice was done (YYYY-MM), so a June invoice issued on 30 July still shows as June.
-- Only adds a column; empty = the month of the invoice date. Running it twice is harmless.
alter table cockpit.entries add column if not exists work_month text;
do $$ begin
  alter table cockpit.entries add constraint entries_work_month_check check (work_month is null or work_month ~ '^\d{4}-(0[1-9]|1[0-2])$');
exception when duplicate_object then null; end $$;
