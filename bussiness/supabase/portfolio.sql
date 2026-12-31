-- Public portfolio + website requests. Run once in Supabase -> SQL Editor, AFTER security.sql and features.sql.
-- Safe to run again. If you ever re-run security.sql, run this file again after it (security.sql closes all public functions).
--
--  1. Portfolio work and site details, edited on the Portfolio page in StudioDesk
--  2. Quotation and booking requests from the portfolio (no login for the visitor)
--  3. Two public functions. They are the only things the portfolio website can reach.

-- ---------------------------------------------------------------------------
-- 1. Portfolio work and site details
-- ---------------------------------------------------------------------------
create table if not exists public.portfolio_works(
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(btrim(title)) between 1 and 140),
  category text not null default 'Other' check(length(category) <= 200),
  link text check(length(link) <= 500),
  picture text check(length(picture) <= 500),
  description text check(length(description) <= 600),
  year text check(length(year) <= 20),
  visible boolean not null default true,
  position double precision not null default 0,
  created_at timestamptz not null default now());
create index if not exists portfolio_works_position_idx on public.portfolio_works(position);

create table if not exists public.portfolio_settings(
  id boolean primary key default true check(id),
  site_name text not null default 'Portfolio',
  intro text, about text, services text, category_order text, top_pictures text,
  email text, phone text, whatsapp text, location text,
  youtube text, vimeo text, soundcloud text, instagram text, facebook text, tiktok text, linkedin text, behance text,
  updated_at timestamptz not null default now());

create table if not exists public.website_requests(
  id uuid primary key default gen_random_uuid(),
  request_number bigint generated always as identity unique,
  kind text not null check(kind in ('Quotation','Booking')),
  service text,
  wanted_on date, wanted_time time, location text,
  name text not null, email text not null, phone text not null, message text,
  status text not null default 'New' check(status in ('New','Replied','Confirmed','Closed')),
  client_id uuid not null references public.clients on delete cascade,
  project_id uuid references public.projects on delete set null,
  event_id uuid references public.events on delete set null,
  created_at timestamptz not null default now());
create index if not exists website_requests_created_idx on public.website_requests(created_at desc);
create index if not exists website_requests_client_idx on public.website_requests(client_id);

alter table public.portfolio_works enable row level security;
alter table public.portfolio_settings enable row level security;
alter table public.website_requests enable row level security;
drop policy if exists "admin manages portfolio works" on public.portfolio_works;
create policy "admin manages portfolio works" on public.portfolio_works for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists "admin manages portfolio settings" on public.portfolio_settings;
create policy "admin manages portfolio settings" on public.portfolio_settings for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists "admin manages website requests" on public.website_requests;
create policy "admin manages website requests" on public.website_requests for all to authenticated using(public.is_admin()) with check(public.is_admin());
revoke all on public.portfolio_works, public.portfolio_settings, public.website_requests from anon;
grant select, insert, update, delete on public.portfolio_works, public.portfolio_settings, public.website_requests to authenticated;

do $$ declare t text; begin
  foreach t in array array['portfolio_works','website_requests'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- Cover pictures. Anyone can see them (they are on the public website); only admins can add or remove them.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('portfolio','portfolio',true,5242880,array['image/jpeg','image/png','image/webp'])
  on conflict(id) do update set public=true, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "admin manages portfolio storage" on storage.objects;
create policy "admin manages portfolio storage" on storage.objects for all to authenticated
  using(bucket_id='portfolio' and public.is_admin()) with check(bucket_id='portfolio' and public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. A visitor asks for a quotation or a date
-- ---------------------------------------------------------------------------
-- Works like submit_enquiry(): checks everything, limits how often it can be used, matches the client by e-mail,
-- and never tells the visitor whether that e-mail is already a client.
create or replace function public.submit_request(
  p_kind text, p_name text, p_email text, p_phone text, p_service text default null, p_date date default null,
  p_time time default null, p_location text default null, p_message text default null, p_website text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_name  text := btrim(regexp_replace(coalesce(p_name,''), '[[:cntrl:]]', ' ', 'g'));
  v_phone text := btrim(regexp_replace(coalesce(p_phone,''), '[^0-9+()\-. ]', '', 'g'));
  v_service text := left(nullif(btrim(regexp_replace(coalesce(p_service,''), '[[:cntrl:]]', ' ', 'g')), ''), 120);
  v_place text := left(nullif(btrim(regexp_replace(coalesce(p_location,''), '[[:cntrl:]]', ' ', 'g')), ''), 200);
  v_msg   text := nullif(btrim(regexp_replace(coalesce(p_message,''), '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g')), '');
  v_ip    text := coalesce(nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1)), ''), 'unknown');
  v_today date := (now() at time zone 'Asia/Colombo')::date;
  v_client public.clients; v_new boolean := false; v_project uuid; v_req public.website_requests; v_ref text; v_what text;
begin
  -- honeypot: real people never fill the hidden "website" field. Pretend success, store nothing.
  if coalesce(btrim(p_website),'') <> '' then return jsonb_build_object('ok', true); end if;

  if p_kind is null or p_kind not in ('Quotation','Booking') then
    return jsonb_build_object('ok', false, 'error', 'Choose a quotation or a booking.'); end if;
  if length(v_name) < 2 or length(v_name) > 120 then
    return jsonb_build_object('ok', false, 'field', 'name', 'error', 'Enter your name.'); end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) not between 9 and 15 or length(v_phone) > 40 then
    return jsonb_build_object('ok', false, 'field', 'phone', 'error', 'Enter a phone number with at least 9 digits.'); end if;
  if v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)*\.[a-z]{2,}$' or length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'field', 'email', 'error', 'Enter an email address like name@example.com.'); end if;
  if p_kind = 'Booking' and p_date is null then
    return jsonb_build_object('ok', false, 'field', 'date', 'error', 'Choose the date you want.'); end if;
  if p_date < v_today or p_date > v_today + 730 then
    return jsonb_build_object('ok', false, 'field', 'date', 'error', 'Choose a date from today to two years ahead.'); end if;
  if length(coalesce(v_msg,'')) > 2000 then
    return jsonb_build_object('ok', false, 'field', 'message', 'error', 'Keep the message under 2000 characters.'); end if;

  if not public.rate_limit_ok('req-ip:'||v_ip, 5, interval '1 hour')
     or not public.rate_limit_ok('req-mail:'||v_email, 3, interval '1 hour')
     or not public.rate_limit_ok('req-all', 100, interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'We already have several requests from you. Try again in an hour, or call us.'); end if;

  perform pg_advisory_xact_lock(hashtext('enquiry:'||v_email));   -- the same lock as submit_enquiry(): one client per e-mail
  select * into v_client from public.clients where lower(email) = v_email order by archived_at nulls first, created_at limit 1;
  if not found then
    insert into public.clients(name, email, phone, notes) values (v_name, v_email, v_phone, 'Came from the portfolio website.')
      returning * into v_client;
    v_new := true;
  end if;

  -- The project can be seen in the client portal. Anyone can type someone else's e-mail here, so for a client we already
  -- have, the visitor's own words stay on the Portfolio page and only a service from our own list goes in the title.
  v_what := case p_kind when 'Booking' then 'Booking' else 'Quotation' end || case when v_service is not null and (v_new or exists(
      select 1 from public.portfolio_settings s, regexp_split_to_table(s.services, E'\\r?\\n') l where btrim(split_part(l, ':', 1)) = v_service))
    then ': '||v_service else ' request' end;
  insert into public.projects(client_id, title, description, status, deadline)
    values (v_client.id, v_what, case when v_new then nullif(concat_ws(E'\n', v_msg, 'Place: '||v_place), '') else 'Sent from the website.' end, 'New Enquiry', case when p_kind = 'Quotation' then p_date end)
    returning id into v_project;
  insert into public.website_requests(kind, service, wanted_on, wanted_time, location, name, email, phone, message, client_id, project_id)
    values (p_kind, v_service, p_date, case when p_kind = 'Booking' then p_time end, v_place, v_name, v_email, v_phone, v_msg, v_client.id, v_project)
    returning * into v_req;
  v_ref := 'R-'||lpad(v_req.request_number::text, greatest(4, length(v_req.request_number::text)), '0');

  insert into public.notifications(user_id, title, body, link)
    select a.id, case p_kind when 'Booking' then 'New booking request ' else 'New quotation request ' end || v_ref,
           concat_ws(' · ', v_name || case when v_new then ' (new client)' else '' end, v_service, to_char(p_date, 'DD Mon YYYY'), left(v_msg, 140)), 'portfolio.html'
    from public.profiles a where a.role = 'admin';
  return jsonb_build_object('ok', true, 'ref', v_ref);
end $$;

-- "Add to calendar" on a booking request: creates the calendar event and marks the request and project Confirmed, together.
create or replace function public.confirm_booking(p_request uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare r public.website_requests; v_event uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into r from public.website_requests where id = p_request for update;
  if not found or r.wanted_on is null then raise exception 'This request has no date.'; end if;
  if r.event_id is not null then return r.event_id; end if;
  insert into public.events(title, kind, starts_on, start_time, location, notes, project_id, created_by)
    values (left(coalesce(r.service, 'Booking')||' – '||r.name, 140), 'Shoot', r.wanted_on, r.wanted_time, r.location, r.message, r.project_id, auth.uid())
    returning id into v_event;
  update public.website_requests set event_id = v_event, status = 'Confirmed' where id = r.id;
  update public.projects set status = 'Confirmed', updated_at = now() where id = r.project_id and status = 'New Enquiry';
  return v_event;
end $$;

-- ---------------------------------------------------------------------------
-- 3. What the public website may read
-- ---------------------------------------------------------------------------
create or replace function public.get_portfolio() returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' - 'updated_at' from public.portfolio_settings s where s.id),
    'works', coalesce((select jsonb_agg(jsonb_build_object('title', w.title, 'category', w.category, 'link', w.link, 'picture', w.picture,
      'description', w.description, 'year', w.year) order by w.position, w.created_at) from public.portfolio_works w where w.visible), '[]'::jsonb)) $$;

revoke execute on function public.submit_request(text,text,text,text,text,date,time,text,text,text), public.confirm_booking(uuid), public.get_portfolio() from public, anon;
grant execute on function public.submit_request(text,text,text,text,text,date,time,text,text,text), public.get_portfolio() to anon, authenticated;
grant execute on function public.confirm_booking(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. First content. Only added while these tables are empty, so your later edits are never overwritten.
-- ---------------------------------------------------------------------------
insert into public.portfolio_settings(id, site_name, intro, about, services, category_order, email, phone, location, facebook) values (true,
  'Beluga Lanka', 'Creative media for a brighter tomorrow.',
  'Beluga Lanka makes advertising, video, sound, documentaries, animation and AI content. Ideas, stories, people and experiences, all under one creative vision.',
  E'Advertising: In Sinhala and English\nAudio and video production\nDocumentary production\nAI content creation\nAnimations\nEvent compere\nWeb solutions',
  'Advertising, Documentary, AI content, Animation, Audio',
  'belugalanka@gmail.com', '071 884 4402', 'Matara, Sri Lanka', 'https://www.facebook.com/profile.php?id=100023483845913')
on conflict(id) do nothing;

insert into public.portfolio_works(position, title, category, link, picture, description, visible)
select v.n, v.title, v.category, 'https://www.facebook.com/reel/'||v.reel||'/', v.picture, v.description, v.visible
from (values
  (1,  'Rathnamahal Jewellers, Matara', 'Advertising', '2585909621880154', '/work/rathnamahal-jewellers.jpg', null, true),
  (2,  'Dope Sindu Live, Winnipeg 2027', 'Advertising', '3740353649461632', '/work/dope-sindu.jpg', null, true),
  (3,  'Kuma 3D Titanium & Terrazzo', 'Advertising', '1613327477494418', '/work/kuma-3d.jpg', null, true),
  (4,  'Mahela Dias English classes', 'Advertising', '2433602917464720', '/work/mahela-dias.jpg', null, true),
  (5,  'Waruna Manamperi Associates', 'Advertising', '2290252447905567', '/work/waruna-manamperi.jpg', null, true),
  (6,  'PIBT Regional Campus, Matara', 'Advertising', '680837642329647', '/work/pibt-campus.jpg', null, true),
  (7,  'Matara Chamber of Commerce, 23rd anniversary', 'Documentary', '1763303955317136', '/work/matara-chamber.jpg', null, true),
  (8,  'Walgama Bake Shop, golden jubilee', 'Documentary, AI content', '28605219839094727', '/work/walgama-ai.jpg', 'A story from the past, recreated with AI.', true),
  (9,  'Fairy animation', 'Animation', '1709010130827671', '/work/fairy-animation.jpg', 'Made in 2015.', true),
  (10, 'Bee animation', 'Animation', '465924890727105', '/work/bee-animation.jpg', null, true),
  (11, 'Studio recording', 'Audio', '1095554886427440', '/work/studio-recording.jpg', null, true),
  (12, 'Lakhanda Radio', 'Audio', '427714430197155', '/work/lakhanda-radio.jpg', null, true),
  -- Found on the Facebook page, but the client is not known. Hidden until you give each one its real title.
  (13, 'Needs a title: Beluga Lanka advert', 'Advertising', '1604309318402818', null, null, false),
  (14, 'Needs a title: Walgama Bake Shop, second video', 'Documentary', '1123411167040138', null, null, false),
  (15, 'Needs a title: car company logos', 'Advertising', '1122814869522652', null, null, false),
  (16, 'Needs a title: busy shop', 'Advertising', '1144804203644552', null, null, false),
  (17, 'Needs a title: eggs', 'Advertising', '797288655755024', null, null, false),
  (18, 'Needs a title: pens and pencils', 'Advertising', '1013945975797681', null, null, false),
  (19, 'Needs a title: English literature class', 'Advertising', '581392189085461', null, null, false),
  (20, 'Needs a title: education institute', 'Advertising', '475404476431135', null, null, false)
) as v(n, title, category, reel, picture, description, visible)
where not exists(select 1 from public.portfolio_works);
