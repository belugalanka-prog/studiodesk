-- Use Sri Lanka's date everywhere. Run once in Supabase -> SQL Editor, after all the other files.
-- Without this the database uses London time, so between midnight and 5:30 in the morning an invoice gets yesterday's date
-- and "overdue", "expired" and reminders are one day late. Safe to run again. Run it again if you re-run an older SQL file.
alter table public.invoices alter column issue_date set default (now() at time zone 'Asia/Colombo')::date;
alter table public.expenses alter column spent_on set default (now() at time zone 'Asia/Colombo')::date;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ilike '%current_date%'
             and not exists(select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set timezone to ''Asia/Colombo''', f.name);
  end loop;
end $$;
