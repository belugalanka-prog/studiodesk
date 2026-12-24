-- StudioDesk: a discount on each service line of a quotation or invoice, next to the discount on the total.
-- Run once in Supabase -> SQL Editor, AFTER brands.sql. Safe to run more than once.
-- Quotations and invoices you already have keep the same totals.
-- If you ever run brands.sql or edit-documents.sql again, run this file again afterwards.

do $$ begin
  if to_regclass('public.brands') is null then raise exception 'Run brands.sql first, then run this file again.'; end if;
end $$;

-- discount is the amount taken off the whole line. discount_percent is only filled in when it was typed as a percentage.
alter table public.quotation_items add column if not exists discount numeric(12,2) not null default 0 check(discount>=0);
alter table public.quotation_items add column if not exists discount_percent numeric(5,2) check(discount_percent between 0 and 100);
alter table public.invoice_items add column if not exists discount numeric(12,2) not null default 0 check(discount>=0);
alter table public.invoice_items add column if not exists discount_percent numeric(5,2) check(discount_percent between 0 and 100);

-- Checks the lines sent by the website and works out each discount. invoices.subtotal is the sum AFTER these discounts.
create or replace function public.priced_lines(p_items jsonb)
returns table(pos bigint, description text, quantity numeric, unit_price numeric, discount numeric, discount_percent numeric)
language plpgsql stable set search_path=public as $$
begin
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add at least one line item'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) x where coalesce(trim(x->>'description'),'')='' or coalesce((x->>'quantity')::numeric,0)<=0 or coalesce((x->>'unit_price')::numeric,-1)<0) then raise exception 'Each line needs a description, a quantity above zero and a price'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) x where (x->>'discount_percent')::numeric not between 0 and 100 or (x->>'discount')::numeric<0) then raise exception 'A service discount must be an amount above zero or between 0%% and 100%%'; end if;
  return query
    select l.n, l.d, l.qty, l.price, case when l.pct is null then round(l.amt,2) else round(l.qty*l.price*l.pct/100,2) end, l.pct
    from (select t.ordinality n, trim(t.x->>'description') d, (t.x->>'quantity')::numeric qty, (t.x->>'unit_price')::numeric price,
                 coalesce((t.x->>'discount')::numeric,0) amt, round((t.x->>'discount_percent')::numeric,2) pct
          from jsonb_array_elements(p_items) with ordinality t(x,ordinality)) l;
end $$;

create or replace function public.lines_subtotal(p_items jsonb) returns numeric language plpgsql stable set search_path=public as $$
declare s numeric;
begin
  if exists(select 1 from public.priced_lines(p_items) l where l.discount>round(l.quantity*l.unit_price,2)) then raise exception 'A service discount is larger than the price of that service'; end if;
  select sum(l.quantity*l.unit_price-l.discount) into s from public.priced_lines(p_items) l;
  return s;
end $$;

-- The phone app (until it is updated) does not know about service discounts and would remove them when saving.
create or replace function public.keep_line_discounts(p_items jsonb, p_has boolean) returns void language plpgsql immutable as $$
begin
  if p_has and jsonb_typeof(p_items)='array' and not exists(select 1 from jsonb_array_elements(p_items) x where x ? 'discount') then
    raise exception 'This has discounts on its services. Please edit it on the website, so they are not lost';
  end if;
end $$;

create or replace function public.create_quotation(p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_valid_until date, p_notes text)
returns public.quotations language plpgsql security definer set search_path=public as $$
declare q public.quotations; sub numeric; tot numeric;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_client is null then raise exception 'Choose a client'; end if;
  if p_project is not null and not exists(select 1 from public.projects where id=p_project and client_id=p_client) then raise exception 'That project belongs to a different client'; end if;
  sub:=public.lines_subtotal(p_items);
  p_discount:=greatest(coalesce(p_discount,0),0); p_tax_rate:=greatest(coalesce(p_tax_rate,0),0);
  if p_discount>sub then raise exception 'Discount cannot exceed the subtotal'; end if;
  tot:=round((sub-p_discount)*(1+p_tax_rate/100),2);
  if tot<=0 then raise exception 'Quotation total must be above zero'; end if;
  insert into public.quotations(client_id,project_id,status,subtotal,discount,tax_rate,total,valid_until,notes)
    values(p_client,p_project,'Draft',sub,p_discount,p_tax_rate,tot,p_valid_until,nullif(trim(p_notes),'')) returning * into q;
  insert into public.quotation_items(quotation_id,description,quantity,unit_price,discount,discount_percent)
    select q.id,l.description,l.quantity,l.unit_price,l.discount,l.discount_percent from public.priced_lines(p_items) l order by l.pos;
  return q;
end $$;

create or replace function public.create_invoice(p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_due date, p_terms text, p_notes text, p_quotation uuid default null)
returns public.invoices language plpgsql security definer set search_path=public as $$
declare inv public.invoices; sub numeric; tot numeric;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_client is null then raise exception 'Choose a client'; end if;
  if p_project is not null and not exists(select 1 from public.projects where id=p_project and client_id=p_client) then raise exception 'That project belongs to a different client'; end if;
  sub:=public.lines_subtotal(p_items);
  p_discount:=greatest(coalesce(p_discount,0),0); p_tax_rate:=greatest(coalesce(p_tax_rate,0),0);
  if p_discount>sub then raise exception 'Discount cannot exceed the subtotal'; end if;
  tot:=round((sub-p_discount)*(1+p_tax_rate/100),2);
  if tot<=0 then raise exception 'Invoice total must be above zero'; end if;
  insert into public.invoices(client_id,project_id,quotation_id,status,subtotal,discount,tax_rate,total,due_date,payment_terms,notes,created_by)
    values(p_client,p_project,p_quotation,'Pending',sub,p_discount,p_tax_rate,tot,p_due,nullif(trim(p_terms),''),nullif(trim(p_notes),''),auth.uid()) returning * into inv;
  insert into public.invoice_items(invoice_id,description,quantity,unit_price,discount,discount_percent)
    select inv.id,l.description,l.quantity,l.unit_price,l.discount,l.discount_percent from public.priced_lines(p_items) l order by l.pos;
  if p_quotation is not null then update public.quotations set status='Accepted' where id=p_quotation and status in ('Draft','Sent'); end if;
  update public.invoices set status=public.compute_invoice_status(id) where id=inv.id;
  select * into inv from public.invoices where id=inv.id;
  return inv;
end $$;

create or replace function public.update_quotation(p_id uuid, p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_valid_until date, p_notes text)
returns public.quotations language plpgsql security definer set search_path=public as $$
declare q public.quotations; sub numeric; tot numeric;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into q from public.quotations where id=p_id for update;
  if not found then raise exception 'Quotation not found'; end if;
  if exists(select 1 from public.invoices where quotation_id=p_id and status<>'Void') then raise exception 'This quotation has already been invoiced. Edit the invoice instead'; end if;
  if p_client is null then raise exception 'Choose a client'; end if;
  if p_project is not null and not exists(select 1 from public.projects where id=p_project and client_id=p_client) then raise exception 'That project belongs to a different client'; end if;
  perform public.keep_line_discounts(p_items, exists(select 1 from public.quotation_items i where i.quotation_id=p_id and i.discount>0));
  sub:=public.lines_subtotal(p_items);
  p_discount:=greatest(coalesce(p_discount,0),0); p_tax_rate:=greatest(coalesce(p_tax_rate,0),0);
  if p_discount>sub then raise exception 'Discount cannot exceed the subtotal'; end if;
  tot:=round((sub-p_discount)*(1+p_tax_rate/100),2);
  if tot<=0 then raise exception 'Quotation total must be above zero'; end if;
  update public.quotations set client_id=p_client, project_id=p_project, subtotal=sub, discount=p_discount, tax_rate=p_tax_rate, total=tot,
    valid_until=p_valid_until, notes=nullif(trim(p_notes),'') where id=p_id returning * into q;
  delete from public.quotation_items where quotation_id=p_id;
  insert into public.quotation_items(quotation_id,description,quantity,unit_price,discount,discount_percent)
    select p_id,l.description,l.quantity,l.unit_price,l.discount,l.discount_percent from public.priced_lines(p_items) l order by l.pos;
  return q;
end $$;

create or replace function public.update_invoice(p_id uuid, p_client uuid, p_project uuid, p_items jsonb, p_discount numeric, p_tax_rate numeric, p_due date, p_terms text, p_notes text)
returns public.invoices language plpgsql security definer set search_path=public as $$
declare inv public.invoices; sub numeric; tot numeric; paid numeric;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into inv from public.invoices where id=p_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  if inv.status='Void' then raise exception 'Reopen this voided invoice before editing it'; end if;
  if p_client is null then raise exception 'Choose a client'; end if;
  select coalesce(sum(amount),0) into paid from public.payments where invoice_id=p_id and verified;
  if p_client<>inv.client_id and exists(select 1 from public.payments where invoice_id=p_id) then raise exception 'The client cannot be changed once payments exist on this invoice'; end if;
  if p_project is not null and not exists(select 1 from public.projects where id=p_project and client_id=p_client) then raise exception 'That project belongs to a different client'; end if;
  perform public.keep_line_discounts(p_items, exists(select 1 from public.invoice_items i where i.invoice_id=p_id and i.discount>0));
  sub:=public.lines_subtotal(p_items);
  p_discount:=greatest(coalesce(p_discount,0),0); p_tax_rate:=greatest(coalesce(p_tax_rate,0),0);
  if p_discount>sub then raise exception 'Discount cannot exceed the subtotal'; end if;
  tot:=round((sub-p_discount)*(1+p_tax_rate/100),2);
  if tot<=0 then raise exception 'Invoice total must be above zero'; end if;
  if tot<paid then raise exception 'The new total (%) is lower than the % already received', tot, paid; end if;
  update public.invoices set client_id=p_client, project_id=p_project, subtotal=sub, discount=p_discount, tax_rate=p_tax_rate, total=tot,
    due_date=p_due, payment_terms=nullif(trim(p_terms),''), notes=nullif(trim(p_notes),'') where id=p_id;
  delete from public.invoice_items where invoice_id=p_id;
  insert into public.invoice_items(invoice_id,description,quantity,unit_price,discount,discount_percent)
    select p_id,l.description,l.quantity,l.unit_price,l.discount,l.discount_percent from public.priced_lines(p_items) l order by l.pos;
  update public.invoices set status=public.compute_invoice_status(id) where id=p_id;
  select * into inv from public.invoices where id=p_id;
  return inv;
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
  insert into public.invoice_items(invoice_id,description,quantity,unit_price,discount,discount_percent) select inv.id,description,quantity,unit_price,discount,discount_percent from public.quotation_items where quotation_id=q.id order by line_no;
  update public.quotations set status='Accepted' where id=q.id;
  update public.projects set status='Confirmed' where id=q.project_id and status in ('New Enquiry','Quotation Sent','Awaiting Confirmation');
  update public.invoices set status=public.compute_invoice_status(id) where id=inv.id;
  select * into inv from public.invoices where id=inv.id;
  return inv;
end $$;

revoke execute on function public.priced_lines(jsonb), public.lines_subtotal(jsonb), public.keep_line_discounts(jsonb,boolean) from public, anon, authenticated;
notify pgrst, 'reload schema';
