-- ============================================================
-- Edit existing invoices and quotations (run AFTER upgrade.sql)
-- Totals are recalculated on the server, exactly like create_*.
-- ============================================================

-- ---------- edit a quotation ----------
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
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add at least one line item'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) x where coalesce(trim(x->>'description'),'')='' or (x->>'quantity')::numeric<=0 or (x->>'unit_price')::numeric<0) then raise exception 'Each line needs a description, a quantity above zero and a price'; end if;
  select coalesce(sum((x->>'quantity')::numeric*(x->>'unit_price')::numeric),0) into sub from jsonb_array_elements(p_items) x;
  p_discount:=greatest(coalesce(p_discount,0),0); p_tax_rate:=greatest(coalesce(p_tax_rate,0),0);
  if p_discount>sub then raise exception 'Discount cannot exceed the subtotal'; end if;
  tot:=round((sub-p_discount)*(1+p_tax_rate/100),2);
  if tot<=0 then raise exception 'Quotation total must be above zero'; end if;
  update public.quotations set client_id=p_client, project_id=p_project, subtotal=sub, discount=p_discount, tax_rate=p_tax_rate, total=tot,
    valid_until=p_valid_until, notes=nullif(trim(p_notes),'') where id=p_id returning * into q;
  delete from public.quotation_items where quotation_id=p_id;
  insert into public.quotation_items(quotation_id,description,quantity,unit_price)
    select p_id,trim(x->>'description'),(x->>'quantity')::numeric,(x->>'unit_price')::numeric from jsonb_array_elements(p_items) x;
  return q;
end $$;

-- ---------- edit an invoice ----------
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
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add at least one line item'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) x where coalesce(trim(x->>'description'),'')='' or (x->>'quantity')::numeric<=0 or (x->>'unit_price')::numeric<0) then raise exception 'Each line needs a description, a quantity above zero and a price'; end if;
  select coalesce(sum((x->>'quantity')::numeric*(x->>'unit_price')::numeric),0) into sub from jsonb_array_elements(p_items) x;
  p_discount:=greatest(coalesce(p_discount,0),0); p_tax_rate:=greatest(coalesce(p_tax_rate,0),0);
  if p_discount>sub then raise exception 'Discount cannot exceed the subtotal'; end if;
  tot:=round((sub-p_discount)*(1+p_tax_rate/100),2);
  if tot<=0 then raise exception 'Invoice total must be above zero'; end if;
  if tot<paid then raise exception 'The new total (%) is lower than the % already received', tot, paid; end if;
  update public.invoices set client_id=p_client, project_id=p_project, subtotal=sub, discount=p_discount, tax_rate=p_tax_rate, total=tot,
    due_date=p_due, payment_terms=nullif(trim(p_terms),''), notes=nullif(trim(p_notes),'') where id=p_id;
  delete from public.invoice_items where invoice_id=p_id;
  insert into public.invoice_items(invoice_id,description,quantity,unit_price)
    select p_id,trim(x->>'description'),(x->>'quantity')::numeric,(x->>'unit_price')::numeric from jsonb_array_elements(p_items) x;
  update public.invoices set status=public.compute_invoice_status(id) where id=p_id;
  select * into inv from public.invoices where id=p_id;
  return inv;
end $$;

grant execute on function public.update_quotation(uuid,uuid,uuid,jsonb,numeric,numeric,date,text),
  public.update_invoice(uuid,uuid,uuid,jsonb,numeric,numeric,date,text,text) to authenticated;
