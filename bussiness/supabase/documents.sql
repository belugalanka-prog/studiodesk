-- StudioDesk: client documents (agreements, proposals, scopes of work, NDAs…).
-- Run once in Supabase -> SQL Editor, AFTER brands.sql. Safe to run more than once.
-- It only adds one new table. Nothing you already have is changed, and the Android app is not affected.

do $$ begin
  if to_regclass('public.brands') is null then raise exception 'Run brands.sql first, then run this file again.'; end if;
end $$;

create table if not exists public.documents(
  id uuid primary key default gen_random_uuid(),
  doc_number bigint generated always as identity unique,
  brand_id uuid not null references public.brands,
  client_id uuid references public.clients on delete set null,      -- empty = a blank copy, not for one client
  project_id uuid references public.projects on delete set null,
  kind text not null check(kind ~ '^[a-z]{2,30}$'),                 -- the list of kinds is in assets/js/documents.js
  title text not null check(length(btrim(title)) between 1 and 160),
  status text not null default 'Draft' check(status in ('Draft','Sent','Approved')),
  data jsonb not null default '{}' check(jsonb_typeof(data)='object' and pg_column_size(data)<500000),
  created_by uuid references public.profiles,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists documents_brand_idx on public.documents(brand_id, created_at desc);
create index if not exists documents_client_idx on public.documents(client_id);
create index if not exists documents_project_idx on public.documents(project_id);

-- Only admins can see or change them. Clients get the PDF you send.
alter table public.documents enable row level security;
drop policy if exists "admin manages documents" on public.documents;
create policy "admin manages documents" on public.documents for all to authenticated using(public.is_admin()) with check(public.is_admin());
grant select,insert,update,delete on public.documents to authenticated;
revoke all on public.documents from anon;

-- Same rules as every other record: a document inside a project belongs to the project's business.
drop trigger if exists documents_brand on public.documents;
create trigger documents_brand before insert or update on public.documents for each row execute function public.set_brand();
create or replace function public.move_project_documents() returns trigger language plpgsql security definer set search_path=public as $$
begin update public.documents set brand_id=new.brand_id where project_id=new.id; return new; end $$;
drop trigger if exists projects_move_documents on public.projects;
create trigger projects_move_documents after update on public.projects for each row when (old.brand_id is distinct from new.brand_id) execute function public.move_project_documents();

drop trigger if exists documents_touch on public.documents;
create trigger documents_touch before update on public.documents for each row execute function public.touch_updated_at();
drop trigger if exists audit_documents on public.documents;
create trigger audit_documents after insert or update or delete on public.documents for each row execute function public.audit_row();

notify pgrst, 'reload schema';
