-- Invoiced vs cashed in: the day the money of an invoice arrived. Only adds a column, running it twice is harmless.
-- Empty for older paid lines: they count as paid on their invoice date. Set the real date in the app.
alter table cockpit.entries add column if not exists paid_on date;
