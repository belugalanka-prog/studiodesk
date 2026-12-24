-- StudioDesk: several businesses (brands) in one workspace.
-- Run once in Supabase -> SQL Editor, AFTER every other SQL file. Safe to run more than once.
-- If you ever re-run upgrade.sql or features.sql, run this file again afterwards.
--
--  * public.brands holds each business: name, logo, colours, fonts, contact and bank details.
--  * Projects, quotations, invoices, expenses and events belong to exactly one business.
--    Everything that already exists is assigned to your first business (Beluga). Nothing is deleted.
--  * Clients are shared: one client can buy from more than one of your businesses.
--  * The Android app keeps working: rows it creates without a business get one automatically.

-- ---------------------------------------------------------------------------
-- 1. Businesses
-- ---------------------------------------------------------------------------
create table if not exists public.brands(
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check(length(btrim(name)) between 1 and 80),
  tagline text, descriptor text,
  logo text, logo_dark text, mark text, mark_dark text,      -- "assets/img/…" or an uploaded image (data URL). *_dark = version for dark backgrounds
  colors jsonb not null default '{}', fonts jsonb not null default '{}',
  invoice_prefix text not null default 'INV' check(invoice_prefix ~ '^[A-Z0-9]{2,6}$'),
  address text, phone text, email text, tax_rate numeric(6,3) not null default 0 check(tax_rate>=0),
  payment_terms text default 'Due within 14 days', bank_details text, payment_link text,
  signature text, signatory_name text, signatory_title text, thanks text default 'Thank you for your business.',
  is_default boolean not null default false,
  archived_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint brands_default_active check(not (is_default and archived_at is not null)));
create unique index if not exists brands_one_default on public.brands(is_default) where is_default;
do $$ declare c text; begin
  foreach c in array array['logo','logo_dark','mark','mark_dark','signature'] loop
    execute format('alter table public.brands drop constraint if exists brands_%1$s_ok', c);
    execute format($f$alter table public.brands add constraint brands_%1$s_ok check(%1$I is null or (length(%1$I)<700000 and %1$I ~ '^(assets/img/[A-Za-z0-9._-]+|data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$'))$f$, c);
  end loop;
end $$;

-- Your existing business, copied from Settings.
insert into public.brands(slug,name,tagline,logo,logo_dark,mark,mark_dark,colors,fonts,invoice_prefix,address,phone,email,tax_rate,payment_terms,bank_details,payment_link,signature,signatory_name,signatory_title,is_default)
select 'beluga', case when s.business_name in ('','StudioDesk') then 'Beluga Lanka' else left(s.business_name,80) end, 'CREATIVE • MEDIA • PRODUCTION',
  'assets/img/beluga-logo.png','assets/img/beluga-logo.png','assets/img/beluga-mark.png','assets/img/beluga-mark.png',
  '{"primary":"#315FE8","sidebar":"#FFFFFF","background":"#F5F7FF","text":"#17234B","muted":"#5F6B8A","accent":"#BE1E1E","document":"#14285A"}',
  '{"heading":"Manrope","body":"DM Sans","accent":"DM Sans"}',
  'INV', s.address, s.phone, s.email, s.tax_rate, s.payment_terms, s.bank_details, s.payment_link,
  'assets/img/signature.png','Priyantha Heenpella','Former News Manager / News Presenter - Rhythem FM & TNL Radio Networks (Pvt) Ltd', true
from public.business_settings s where s.id and not exists(select 1 from public.brands);

-- Tangent Studios. Add its phone, e-mail, address, bank details and signature on the Businesses page.
insert into public.brands(slug,name,tagline,descriptor,logo,logo_dark,mark,mark_dark,colors,fonts,invoice_prefix)
values('tangent','Tangent Studios','See beyond the obvious.','Independent Visual Journal',
  'assets/img/tangent-logo.png','assets/img/tangent-logo-light.png','assets/img/tangent-mark.png','assets/img/tangent-mark-light.png',
  '{"primary":"#0B0B0B","sidebar":"#0B0B0B","background":"#EDE8DF","text":"#0B0B0B","muted":"#555554","accent":"#A8A39A","document":"#0B0B0B"}',
  '{"heading":"Sora","body":"Montserrat","accent":"Playfair Display"}','TAN')
on conflict(slug) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Every record belongs to a business
-- ---------------------------------------------------------------------------
-- The column is added with a constant default, so existing rows are filled without firing any trigger
-- (no audit noise, "updated_at" and past monthly reports stay as they were).
do $$ declare t text; d uuid; begin
  select id into d from public.brands where is_default;
  if d is null then raise exception 'No default business found. Check that public.business_settings has its row, then run this file again.'; end if;
  foreach t in array array['clients','projects','quotations','invoices','expenses','events'] loop
    if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='brand_id') then
      execute format('alter table public.%I add column brand_id uuid not null default %L references public.brands', t, d);
      execute format('alter table public.%I alter column brand_id drop default', t);
      execute format('create index %I on public.%I(brand_id)', t||'_brand_idx', t);
    end if;
  end loop;
end $$;
alter table public.services add column if not exists brand_id uuid references public.brands;   -- empty = offered by every business

-- Which bank account an invoice asks for (empty = the business's own details). Saved so the client sees the same one.
alter table public.invoices add column if not exists pay_account text;
-- Keeps line items in the order they were typed.
alter table public.invoice_items add column if not exists line_no bigint generated by default as identity;
alter table public.quotation_items add column if not exists line_no bigint generated by default as identity;

-- Fills in the business when it is missing, and keeps everything inside a project in the project's business.
create or replace function public.set_brand() returns trigger language plpgsql security definer set search_path=public as $$
declare j jsonb := to_jsonb(new); b uuid;
begin
  if tg_table_name not in ('projects','clients') and j->>'project_id' is not null then select brand_id into b from public.projects where id=(j->>'project_id')::uuid; end if;
  b := coalesce(b, new.brand_id);
  if b is null and j->>'quotation_id' is not null then select brand_id into b from public.quotations where id=(j->>'quotation_id')::uuid; end if;
  b := coalesce(b, nullif(current_setting('app.brand', true),'')::uuid);
  if b is null and j->>'client_id' is not null then select brand_id into b from public.clients where id=(j->>'client_id')::uuid; end if;
  if b is null then select id into b from public.brands where is_default; end if;
  new.brand_id := b;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['clients','projects','quotations','invoices','expenses','events'] loop
    execute format('drop trigger if exists %1$s_brand on public.%1$s', t);
    execute format('create trigger %1$s_brand before insert or update on public.%1$s for each row execute function public.set_brand()', t);
  end loop;
end $$;

-- Moving a project to another business moves its quotations, invoices, expenses and events with it.
create or replace function public.move_project_brand() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update public.quotations set brand_id=new.brand_id where project_id=new.id;
  update public.invoices   set brand_id=new.brand_id where project_id=new.id;
  update public.expenses   set brand_id=new.brand_id where project_id=new.id;
  update public.events     set brand_id=new.brand_id where project_id=new.id;
  return new;
end $$;
drop trigger if exists projects_move_brand on public.projects;
create trigger projects_move_brand after update on public.projects for each row when (old.brand_id is distinct from new.brand_id) execute function public.move_project_brand();

-- The main business and the old Settings row stay identical (the Android app still reads Settings).
create or replace function public.brand_to_settings() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.is_default then
    update public.business_settings set business_name=new.name, address=new.address, phone=new.phone, email=new.email, tax_rate=new.tax_rate, payment_terms=new.payment_terms, bank_details=new.bank_details, payment_link=new.payment_link
    where id and (business_name,address,phone,email,tax_rate,payment_terms,bank_details,payment_link) is distinct from (new.name,new.address,new.phone,new.email,new.tax_rate,new.payment_terms,new.bank_details,new.payment_link);
  end if;
  return new;
end $$;
drop trigger if exists brands_to_settings on public.brands;
create trigger brands_to_settings after insert or update on public.brands for each row execute function public.brand_to_settings();
create or replace function public.settings_to_brand() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update public.brands set name=left(new.business_name,80), address=new.address, phone=new.phone, email=new.email, tax_rate=new.tax_rate, payment_terms=new.payment_terms, bank_details=new.bank_details, payment_link=new.payment_link
  where is_default and (name,address,phone,email,tax_rate,payment_terms,bank_details,payment_link) is distinct from (left(new.business_name,80),new.address,new.phone,new.email,new.tax_rate,new.payment_terms,new.bank_details,new.payment_link);
  return new;
end $$;
drop trigger if exists settings_to_brands on public.business_settings;
create trigger settings_to_brands after update on public.business_settings for each row execute function public.settings_to_brand();

drop trigger if exists brands_touch on public.brands;
create trigger brands_touch before update on public.brands for each row execute function public.touch_updated_at();
drop trigger if exists audit_brands on public.brands;
create trigger audit_brands after insert or update or delete on public.brands for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- 3. Who can see what
-- ---------------------------------------------------------------------------
-- A client only learns about the businesses they actually deal with.
create or replace function public.my_brand_ids() returns setof uuid language sql stable security definer set search_path=public as $$
  with me as (select client_id from public.client_users where user_id=auth.uid())
  select brand_id from public.clients where id in (select client_id from me)
  union select brand_id from public.projects where client_id in (select client_id from me)
  union select brand_id from public.quotations where status<>'Draft' and client_id in (select client_id from me)
  union select brand_id from public.invoices where client_id in (select client_id from me) $$;
alter table public.brands enable row level security;
drop policy if exists "admin manages brands" on public.brands;
create policy "admin manages brands" on public.brands for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists "client reads own brands" on public.brands;
create policy "client reads own brands" on public.brands for select to authenticated using(id in (select public.my_brand_ids()));
grant select,insert,update,delete on public.brands to authenticated;
revoke all on public.brands from anon;

-- Look of the sign-in and enquiry pages (…?brand=tangent). Public details only: no address, bank or tax data.
create or replace function public.public_brand(p_slug text default null) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('slug',slug,'name',name,'tagline',tagline,'descriptor',descriptor,'logo',logo,'logo_dark',logo_dark,'mark',mark,'mark_dark',mark_dark,'colors',colors,'fonts',fonts)
  from public.brands where archived_at is null and (slug=p_slug or is_default) order by (slug=p_slug) desc nulls last limit 1 $$;

-- ---------------------------------------------------------------------------
-- 4. Creating and editing documents for a chosen business
-- ---------------------------------------------------------------------------
create or replace function public.use_brand(p_brand uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if p_brand is null or not exists(select 1 from public.brands where id=p_brand and archived_at is null) then raise exception 'Choose an active business'; end if;
  perform set_config('app.brand', p_brand::text, true);        -- lasts for this request only
end $$;

create or replace function public.create_invoice_for(p_brand uuid, p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_due date, p_terms text, p_notes text)
returns public.invoices language plpgsql security definer set search_path=public as $$
begin perform public.use_brand(p_brand); return public.create_invoice(p_client,p_project,p_items,p_discount,p_tax_rate,p_due,p_terms,p_notes); end $$;

create or replace function public.create_quotation_for(p_brand uuid, p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_valid_until date, p_notes text)
returns public.quotations language plpgsql security definer set search_path=public as $$
begin perform public.use_brand(p_brand); return public.create_quotation(p_client,p_project,p_items,p_discount,p_tax_rate,p_valid_until,p_notes); end $$;

create or replace function public.update_invoice_for(p_brand uuid, p_id uuid, p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_due date, p_terms text, p_notes text)
returns public.invoices language plpgsql security definer set search_path=public as $$
declare r public.invoices;
begin
  perform public.update_invoice(p_id,p_client,p_project,p_items,p_discount,p_tax_rate,p_due,p_terms,p_notes);   -- checks the caller is an admin
  update public.invoices set brand_id=p_brand where id=p_id returning * into r;
  return r;
end $$;

-- A quotation the client already answered goes back to Draft when it is changed: they agreed to the old version, not the new one.
create or replace function public.update_quotation_for(p_brand uuid, p_id uuid, p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_valid_until date, p_notes text)
returns public.quotations language plpgsql security definer set search_path=public as $$
declare r public.quotations;
begin
  perform public.update_quotation(p_id,p_client,p_project,p_items,p_discount,p_tax_rate,p_valid_until,p_notes);
  update public.quotations set brand_id=p_brand, status=case when status in ('Accepted','Declined','Expired') then 'Draft' else status end where id=p_id returning * into r;
  return r;
end $$;

create or replace function public.set_default_brand(p_brand uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if not exists(select 1 from public.brands where id=p_brand and archived_at is null) then raise exception 'Choose an active business'; end if;
  update public.brands set is_default=false where is_default and id<>p_brand;
  update public.brands set is_default=true where id=p_brand;
end $$;

-- Website enquiry for one business: enquiry.html?brand=tangent
create or replace function public.submit_enquiry_for(p_brand text, p_name text, p_email text, p_phone text default null, p_message text default null, p_website text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare b uuid;
begin
  select id into b from public.brands where slug=p_brand and archived_at is null;
  if b is not null then perform set_config('app.brand', b::text, true); end if;
  return public.submit_enquiry(p_name,p_email,p_phone,p_message,p_website);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Existing functions, updated to use the business's invoice prefix (TAN-0012) and to keep line order
-- ---------------------------------------------------------------------------
create or replace function public.invoice_label(p_invoice uuid) returns text language sql stable security definer set search_path=public as $$
  select b.invoice_prefix||'-'||lpad(i.invoice_number::text, greatest(4,length(i.invoice_number::text)), '0') from public.invoices i join public.brands b on b.id=i.brand_id where i.id=p_invoice $$;

create or replace function public.submit_payment_slip(p_invoice uuid, p_path text, p_name text, p_amount numeric, p_reference text, p_paid_on date)
returns public.payment_slips language plpgsql security definer set search_path=public as $$
declare inv public.invoices; paid numeric; s public.payment_slips; cname text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into inv from public.invoices where id=p_invoice;
  if not found or not exists(select 1 from public.client_users where client_id=inv.client_id and user_id=auth.uid()) then raise exception 'Invoice not found'; end if;
  if inv.status in ('Void','Paid') then raise exception 'This invoice does not need a payment'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Enter the amount you transferred'; end if;
  select coalesce(sum(amount),0) into paid from public.payments where invoice_id=p_invoice and verified;
  if p_amount > inv.total-paid+0.005 then raise exception 'That is more than the balance due (%)', inv.total-paid; end if;
  if p_path is null or p_path not like inv.client_id::text||'/'||inv.id::text||'/%' then raise exception 'Invalid file'; end if;
  if not exists(select 1 from storage.objects where bucket_id='payment-slips' and name=p_path) then raise exception 'The upload did not complete. Please try again.'; end if;
  if (select count(*) from public.payment_slips where invoice_id=p_invoice and status='Pending') >= 5 then raise exception 'Several slips are already waiting for review on this invoice.'; end if;
  if not public.rate_limit_ok('slip:'||auth.uid(), 20, interval '1 day') then raise exception 'Too many uploads today. Please try again tomorrow.'; end if;
  insert into public.payment_slips(invoice_id, uploaded_by, storage_path, file_name, amount, reference, paid_on)
    values(p_invoice, auth.uid(), p_path, left(coalesce(nullif(btrim(p_name),''),'slip'),200), p_amount, left(nullif(btrim(p_reference),''),120), p_paid_on)
    returning * into s;
  select name into cname from public.clients where id=inv.client_id;
  perform public.notify_admins('Payment slip uploaded',
    coalesce(cname,'A client')||' uploaded a slip for '||public.invoice_label(inv.id)||' ('||p_amount||').',
    'invoice-details.html?id='||inv.id);
  return s;
end $$;

create or replace function public.generate_reminders() returns integer language plpgsql security definer set search_path=public as $$
declare n integer;
begin
  if auth.uid() is not null and not public.is_admin() then return 0; end if;
  with items as (
    select 'project'::text k, p.id, p.title label, p.deadline due, 'project-details.html?id='||p.id link, 'Deadline'::text what
      from public.projects p where p.archived_at is null and p.status not in ('Completed','Cancelled') and p.deadline is not null
    union all
    select 'task', t.id, t.title||' ('||pr.title||')', t.due_date, 'project-details.html?id='||t.project_id, 'Task due'
      from public.project_tasks t join public.projects pr on pr.id=t.project_id
      where not t.completed and t.due_date is not null and pr.status not in ('Completed','Cancelled')
    union all
    select 'event', e.id, e.title, e.starts_on, 'calendar.html', e.kind from public.events e
    union all
    select 'invoice', i.id, public.invoice_label(i.id), i.due_date, 'invoice-details.html?id='||i.id, 'Invoice due'
      from public.invoices i where i.status in ('Pending','Partially Paid','Overdue') and i.due_date is not null
  ), w as (
    select *, (due - current_date) d,
           case when due < current_date then 'late' when due - current_date <= 1 then 'd1' else 'd3' end tier
    from items
    where due between current_date - 14 and current_date + 3 and not (k='event' and due < current_date)
  ), ins as (
    insert into public.notifications(user_id, title, body, link, dedupe_key)
      select a.id,
             w.what || case when w.d < 0 then ' passed' when w.d = 0 then ' today' when w.d = 1 then ' tomorrow' else ' in '||w.d||' days' end,
             w.label || ' · ' || to_char(w.due,'DD Mon YYYY'), w.link,
             w.k||':'||w.id||':'||w.due||':'||w.tier
      from w cross join (select id from public.profiles where role='admin') a
    on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
    returning 1)
  select count(*) into n from ins;
  return n;
end $$;

create or replace function public.convert_quotation(p_quote uuid, p_due date, p_terms text)
returns public.invoices language plpgsql security definer set search_path=public as $$
declare q public.quotations; inv public.invoices;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into q from public.quotations where id=p_quote;
  if not found then raise exception 'Quotation not found'; end if;
  if q.status in ('Declined','Expired') then raise exception 'A % quotation cannot be invoiced', lower(q.status); end if;
  if exists(select 1 from public.invoices where quotation_id=p_quote and status<>'Void') then raise exception 'This quotation has already been invoiced'; end if;
  insert into public.invoices(client_id,project_id,quotation_id,status,subtotal,discount,tax_rate,total,due_date,payment_terms,notes,created_by)
    values(q.client_id,q.project_id,q.id,'Pending',q.subtotal,q.discount,q.tax_rate,q.total,p_due,nullif(trim(p_terms),''),q.notes,auth.uid()) returning * into inv;
  insert into public.invoice_items(invoice_id,description,quantity,unit_price) select inv.id,description,quantity,unit_price from public.quotation_items where quotation_id=q.id order by line_no;
  update public.quotations set status='Accepted' where id=q.id;
  update public.projects set status='Confirmed' where id=q.project_id and status in ('New Enquiry','Quotation Sent','Awaiting Confirmation');
  update public.invoices set status=public.compute_invoice_status(id) where id=inv.id;
  select * into inv from public.invoices where id=inv.id;
  return inv;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Permissions
-- ---------------------------------------------------------------------------
revoke execute on function public.set_brand(), public.move_project_brand(), public.brand_to_settings(), public.settings_to_brand(), public.use_brand(uuid), public.invoice_label(uuid) from public, anon, authenticated;
revoke execute on function public.my_brand_ids(), public.public_brand(text), public.set_default_brand(uuid),
  public.create_invoice_for(uuid,uuid,uuid,jsonb,numeric,numeric,date,text,text), public.create_quotation_for(uuid,uuid,uuid,jsonb,numeric,numeric,date,text),
  public.update_invoice_for(uuid,uuid,uuid,uuid,jsonb,numeric,numeric,date,text,text), public.update_quotation_for(uuid,uuid,uuid,uuid,jsonb,numeric,numeric,date,text),
  public.submit_enquiry_for(text,text,text,text,text,text) from public, anon;
grant execute on function public.my_brand_ids(), public.set_default_brand(uuid),
  public.create_invoice_for(uuid,uuid,uuid,jsonb,numeric,numeric,date,text,text), public.create_quotation_for(uuid,uuid,uuid,jsonb,numeric,numeric,date,text),
  public.update_invoice_for(uuid,uuid,uuid,uuid,jsonb,numeric,numeric,date,text,text), public.update_quotation_for(uuid,uuid,uuid,uuid,jsonb,numeric,numeric,date,text) to authenticated;
grant execute on function public.public_brand(text), public.submit_enquiry_for(text,text,text,text,text,text) to anon, authenticated;
notify pgrst, 'reload schema';
