-- =====================================================================
-- Viviendia Pro · Tablas para agentes e inmobiliarias
-- Ejecutar DESPUÉS de schema.sql, en: Supabase → SQL Editor → New query → Run
-- Se puede volver a ejecutar sin romper nada (es idempotente).
--
--   agent_profiles   marca del agente (nombre, teléfono, color, logo)
--   subscriptions    plan contratado (solo lo escribe el webhook de Stripe)
--   agencies         agencias y sus miembros (cartera compartida)
--   crm_properties   cartera de inmuebles
--   crm_buyers       compradores y lo que buscan
--   leads            contactos del widget «¿Cuánto vale tu casa?»
--   shared_sheets    fichas públicas para compartir por WhatsApp
--   crm_events       agenda e historial (visitas, llamadas, notas)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PERFIL DEL AGENTE
-- ---------------------------------------------------------------------
create table if not exists public.agent_profiles (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name       text not null default '' check (char_length(name) <= 120),
  agency     text not null default '' check (char_length(agency) <= 120),
  phone      text not null default '' check (char_length(phone) <= 40),
  email      text not null default '' check (char_length(email) <= 160),
  web        text not null default '' check (char_length(web) <= 200),
  color      text not null default '#6d28d9' check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- Logo reducido en el navegador (data:image/...), máx. ~300 KB
  logo_data  text check (logo_data is null or (logo_data like 'data:image/%' and char_length(logo_data) <= 400000)),
  updated_at timestamptz not null default now()
);
alter table public.agent_profiles enable row level security;
drop policy if exists "agent_profiles: solo el dueño" on public.agent_profiles;
create policy "agent_profiles: solo el dueño" on public.agent_profiles
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 2. SUSCRIPCIONES (las escribe solo el webhook de Stripe con la clave secreta)
-- ---------------------------------------------------------------------
create table if not exists public.subscriptions (
  user_id                uuid primary key references auth.users (id) on delete cascade,
  plan                   text not null default 'free' check (plan in ('free', 'pro', 'agencia')),
  status                 text not null default 'inactive',
  current_period_end     timestamptz,
  stripe_customer_id     text,
  stripe_subscription_id text,
  updated_at             timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
drop policy if exists "subscriptions: el usuario ve la suya" on public.subscriptions;
create policy "subscriptions: el usuario ve la suya" on public.subscriptions
  for select to authenticated using (user_id = auth.uid());
-- Sin políticas de escritura: los usuarios no pueden darse de alta un plan a sí mismos.

-- ---------------------------------------------------------------------
-- 3. AGENCIAS
-- ---------------------------------------------------------------------
create table if not exists public.agencies (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 120),
  join_code  text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.agency_members (
  agency_id  uuid not null references public.agencies (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'agent' check (role in ('owner', 'agent')),
  created_at timestamptz not null default now(),
  primary key (agency_id, user_id)
);
alter table public.agencies enable row level security;
alter table public.agency_members enable row level security;

-- Agencias del usuario actual (security definer para no entrar en bucle con las políticas)
create or replace function public.my_agency_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select agency_id from public.agency_members where user_id = auth.uid()
$$;

drop policy if exists "agencies: los miembros la ven" on public.agencies;
create policy "agencies: los miembros la ven" on public.agencies
  for select to authenticated using (id in (select public.my_agency_ids()));
drop policy if exists "agencies: el responsable la edita" on public.agencies;
create policy "agencies: el responsable la edita" on public.agencies
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "agency_members: ver los de mis agencias" on public.agency_members;
create policy "agency_members: ver los de mis agencias" on public.agency_members
  for select to authenticated using (agency_id in (select public.my_agency_ids()));
drop policy if exists "agency_members: salir o expulsar" on public.agency_members;
create policy "agency_members: salir o expulsar" on public.agency_members
  for delete to authenticated using (
    user_id = auth.uid()
    or agency_id in (select id from public.agencies where owner_id = auth.uid())
  );

-- Crear una agencia (el creador queda como responsable)
create or replace function public.create_agency(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión primero'; end if;
  if exists (select 1 from agency_members where user_id = auth.uid()) then
    raise exception 'Ya perteneces a una agencia';
  end if;
  insert into agencies (name, owner_id) values (trim(p_name), auth.uid()) returning id into v_id;
  insert into agency_members (agency_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end $$;

-- Unirse a una agencia con su código
create or replace function public.join_agency(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión primero'; end if;
  select id into v_id from agencies where join_code = upper(trim(p_code));
  if v_id is null then raise exception 'Código no válido'; end if;
  if exists (select 1 from agency_members where user_id = auth.uid()) then
    raise exception 'Ya perteneces a una agencia';
  end if;
  insert into agency_members (agency_id, user_id, role) values (v_id, auth.uid(), 'agent');
  return v_id;
end $$;

revoke all on function public.create_agency(text) from public, anon;
revoke all on function public.join_agency(text) from public, anon;
grant execute on function public.create_agency(text) to authenticated;
grant execute on function public.join_agency(text) to authenticated;
grant execute on function public.my_agency_ids() to authenticated;

-- ---------------------------------------------------------------------
-- 4. CARTERA Y COMPRADORES (del agente, compartidos con su agencia)
-- ---------------------------------------------------------------------
create table if not exists public.crm_properties (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  agency_id   uuid references public.agencies (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  rc          text not null default '' check (char_length(rc) <= 20),
  address     text not null default '' check (char_length(address) <= 300),
  municipio   text not null default '' check (char_length(municipio) <= 120),
  lat         double precision check (lat is null or lat between -90 and 90),
  lng         double precision check (lng is null or lng between -180 and 180),
  status      text not null default 'captacion'
              check (status in ('captacion', 'encargo', 'en_venta', 'reservado', 'vendido', 'descartado')),
  sup         numeric(10, 2) check (sup is null or sup >= 0),
  price       numeric(12, 2) check (price is null or price >= 0),
  owner_name  text not null default '' check (char_length(owner_name) <= 120),
  owner_phone text not null default '' check (char_length(owner_phone) <= 40),
  notes       text not null default '' check (char_length(notes) <= 4000),
  docs        jsonb not null default '{}'::jsonb
);

create table if not exists public.crm_buyers (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  agency_id  uuid references public.agencies (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name       text not null check (char_length(name) between 1 and 120),
  phone      text not null default '' check (char_length(phone) <= 40),
  email      text not null default '' check (char_length(email) <= 160),
  op         text not null default 'comprar' check (op in ('comprar', 'alquilar')),
  type       text not null default 'Cualquiera' check (char_length(type) <= 40),
  zones      text not null default '' check (char_length(zones) <= 400),
  max_price  numeric(12, 2),
  min_area   numeric(10, 2),
  min_rooms  smallint,
  notes      text not null default '' check (char_length(notes) <= 4000),
  seen_ids   jsonb not null default '[]'::jsonb
);

-- Al crear: se asigna la agencia del autor. Al editar: no se cambia el autor ni la agencia.
create or replace function public.crm_set_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- auth.uid() es nulo solo para el servidor (p. ej. la función de avisos por email)
    new.owner_id := coalesce(auth.uid(), new.owner_id);
    new.agency_id := (select agency_id from agency_members where user_id = new.owner_id limit 1);
  else
    new.owner_id := old.owner_id;
    -- La agencia no se cambia a mano; si no tenía, se pone la del dueño (al entrar en una agencia)
    new.agency_id := coalesce(old.agency_id, (select agency_id from agency_members where user_id = old.owner_id limit 1));
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists crm_properties_owner on public.crm_properties;
create trigger crm_properties_owner before insert or update on public.crm_properties
  for each row execute function public.crm_set_owner();
drop trigger if exists crm_buyers_owner on public.crm_buyers;
create trigger crm_buyers_owner before insert or update on public.crm_buyers
  for each row execute function public.crm_set_owner();

alter table public.crm_properties enable row level security;
alter table public.crm_buyers enable row level security;

do $$
declare t text;
begin
  foreach t in array array['crm_properties', 'crm_buyers'] loop
    execute format('drop policy if exists "%1$s: ver los míos y los de mi agencia" on public.%1$s', t);
    execute format('create policy "%1$s: ver los míos y los de mi agencia" on public.%1$s for select to authenticated
      using (owner_id = auth.uid() or agency_id in (select public.my_agency_ids()))', t);
    execute format('drop policy if exists "%1$s: crear los míos" on public.%1$s', t);
    execute format('create policy "%1$s: crear los míos" on public.%1$s for insert to authenticated
      with check (owner_id = auth.uid())', t);
    execute format('drop policy if exists "%1$s: editar los míos y los de mi agencia" on public.%1$s', t);
    execute format('create policy "%1$s: editar los míos y los de mi agencia" on public.%1$s for update to authenticated
      using (owner_id = auth.uid() or agency_id in (select public.my_agency_ids()))
      with check (owner_id = auth.uid() or agency_id in (select public.my_agency_ids()))', t);
    execute format('drop policy if exists "%1$s: borrar los míos" on public.%1$s', t);
    execute format('create policy "%1$s: borrar los míos" on public.%1$s for delete to authenticated
      using (owner_id = auth.uid())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. CONTACTOS DEL WIDGET (cualquiera puede enviar uno; solo lo ve su agente)
-- ---------------------------------------------------------------------
create table if not exists public.leads (
  id         uuid primary key default gen_random_uuid(),
  agent_id   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source     text not null default 'widget' check (char_length(source) <= 40),
  name       text not null check (char_length(name) between 1 and 120),
  phone      text not null default '' check (char_length(phone) <= 40),
  email      text not null default '' check (char_length(email) <= 160),
  message    text not null default '' check (char_length(message) <= 1000),
  address    text not null default '' check (char_length(address) <= 300),
  municipio  text not null default '' check (char_length(municipio) <= 120),
  rc         text not null default '' check (char_length(rc) <= 20),
  lat        double precision,
  lng        double precision,
  sup        numeric(10, 2),
  estimate   numeric(14, 2),
  consent    boolean not null check (consent),
  seen       boolean not null default false,
  check (phone <> '' or email <> '')
);
alter table public.leads enable row level security;
drop policy if exists "leads: cualquiera envía uno" on public.leads;
create policy "leads: cualquiera envía uno" on public.leads
  for insert to anon, authenticated with check (consent and not seen);
drop policy if exists "leads: el agente ve los suyos" on public.leads;
create policy "leads: el agente ve los suyos" on public.leads
  for select to authenticated using (agent_id = auth.uid());
drop policy if exists "leads: el agente los marca" on public.leads;
create policy "leads: el agente los marca" on public.leads
  for update to authenticated using (agent_id = auth.uid()) with check (agent_id = auth.uid());
drop policy if exists "leads: el agente los borra" on public.leads;
create policy "leads: el agente los borra" on public.leads
  for delete to authenticated using (agent_id = auth.uid());

-- ---------------------------------------------------------------------
-- 6. PERMISOS (los proyectos nuevos de Supabase no los dan por defecto)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.agent_profiles, public.crm_properties, public.crm_buyers to authenticated;
grant select on public.subscriptions, public.agencies, public.agency_members to authenticated;
grant update on public.agencies to authenticated;
grant delete on public.agency_members to authenticated;
grant insert on public.leads to anon, authenticated;
grant select, update, delete on public.leads to authenticated;

-- ---------------------------------------------------------------------
-- 7. FICHAS PÚBLICAS PARA COMPARTIR (ficha.html?id=...)
--    Solo el autor ve la lista de sus fichas. Cualquiera con el enlace puede
--    abrir UNA ficha mediante get_shared_sheet (no se pueden listar todas).
-- ---------------------------------------------------------------------
create table if not exists public.shared_sheets (
  id         text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 14),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  views      integer not null default 0,
  data       jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 400000)
);
create or replace function public.shared_sheet_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.owner_id := auth.uid();
  new.views := 0;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists shared_sheets_owner on public.shared_sheets;
create trigger shared_sheets_owner before insert on public.shared_sheets
  for each row execute function public.shared_sheet_owner();
alter table public.shared_sheets enable row level security;
drop policy if exists "shared_sheets: ver las mías" on public.shared_sheets;
create policy "shared_sheets: ver las mías" on public.shared_sheets
  for select to authenticated using (owner_id = auth.uid());
drop policy if exists "shared_sheets: crear las mías" on public.shared_sheets;
create policy "shared_sheets: crear las mías" on public.shared_sheets
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "shared_sheets: borrar las mías" on public.shared_sheets;
create policy "shared_sheets: borrar las mías" on public.shared_sheets
  for delete to authenticated using (owner_id = auth.uid());

create or replace function public.get_shared_sheet(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  update shared_sheets set views = views + 1 where id = p_id returning data into d;
  return d;
end $$;
revoke all on function public.get_shared_sheet(text) from public;
grant execute on function public.get_shared_sheet(text) to anon, authenticated;
grant select, insert, delete on public.shared_sheets to authenticated;

-- ---------------------------------------------------------------------
-- 8. AGENDA E HISTORIAL (visitas, llamadas, notas, cambios de precio/estado)
-- ---------------------------------------------------------------------
create table if not exists public.crm_events (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  agency_id   uuid references public.agencies (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  kind        text not null default 'nota' check (kind in ('visita', 'llamada', 'nota', 'precio', 'estado', 'email')),
  at          timestamptz not null default now(),
  duration    smallint check (duration is null or duration between 5 and 600),
  property_id uuid references public.crm_properties (id) on delete cascade,
  buyer_id    uuid references public.crm_buyers (id) on delete cascade,
  title       text not null default '' check (char_length(title) <= 200),
  text        text not null default '' check (char_length(text) <= 4000),
  done        boolean not null default false
);
create index if not exists crm_events_at on public.crm_events (owner_id, at);
drop trigger if exists crm_events_owner on public.crm_events;
create trigger crm_events_owner before insert or update on public.crm_events
  for each row execute function public.crm_set_owner();
alter table public.crm_events enable row level security;
drop policy if exists "crm_events: ver los míos y los de mi agencia" on public.crm_events;
create policy "crm_events: ver los míos y los de mi agencia" on public.crm_events for select to authenticated
  using (owner_id = auth.uid() or agency_id in (select public.my_agency_ids()));
drop policy if exists "crm_events: crear los míos" on public.crm_events;
create policy "crm_events: crear los míos" on public.crm_events for insert to authenticated
  with check (owner_id = auth.uid());
drop policy if exists "crm_events: editar los míos y los de mi agencia" on public.crm_events;
create policy "crm_events: editar los míos y los de mi agencia" on public.crm_events for update to authenticated
  using (owner_id = auth.uid() or agency_id in (select public.my_agency_ids()))
  with check (owner_id = auth.uid() or agency_id in (select public.my_agency_ids()));
drop policy if exists "crm_events: borrar los míos" on public.crm_events;
create policy "crm_events: borrar los míos" on public.crm_events for delete to authenticated
  using (owner_id = auth.uid());
grant select, insert, update, delete on public.crm_events to authenticated;

-- ---------------------------------------------------------------------
-- 9. AVISOS POR EMAIL A COMPRADORES (los envía la función buyer-alerts)
-- ---------------------------------------------------------------------
alter table public.crm_buyers add column if not exists alert_email boolean not null default false;
alter table public.crm_buyers add column if not exists alert_consent_at timestamptz;
alter table public.crm_buyers add column if not exists last_alert_at timestamptz;
alter table public.crm_buyers add column if not exists unsub_token uuid not null default gen_random_uuid();

-- Darse de baja desde el enlace del email (baja.html?t=...), sin iniciar sesión
create or replace function public.unsubscribe_buyer_alerts(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update crm_buyers set alert_email = false where unsub_token = p_token and alert_email;
  get diagnostics n = row_count;
  return n > 0 or exists (select 1 from crm_buyers where unsub_token = p_token);
end $$;
revoke all on function public.unsubscribe_buyer_alerts(uuid) from public;
grant execute on function public.unsubscribe_buyer_alerts(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 10. HOJAS DE VISITA FIRMADAS (se guardan como entrada del historial)
-- ---------------------------------------------------------------------
alter table public.crm_events add column if not exists doc jsonb
  check (doc is null or (jsonb_typeof(doc) = 'object' and octet_length(doc::text) <= 300000));
alter table public.crm_events drop constraint if exists crm_events_kind_check;
alter table public.crm_events add constraint crm_events_kind_check
  check (kind in ('visita', 'llamada', 'nota', 'precio', 'estado', 'email', 'hoja'));

-- ---------------------------------------------------------------------
-- 11. PRUEBA GRATIS DE 14 DÍAS (una por usuario, sin tarjeta)
-- ---------------------------------------------------------------------
alter table public.subscriptions add column if not exists trial_started_at timestamptz;

create or replace function public.start_trial()
returns jsonb language plpgsql security definer set search_path = public as $$
declare s subscriptions;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para empezar la prueba'; end if;
  select * into s from subscriptions where user_id = auth.uid();
  if found and (s.trial_started_at is not null or s.stripe_subscription_id is not null) then
    raise exception 'La prueba gratis ya se ha usado en esta cuenta';
  end if;
  insert into subscriptions (user_id, plan, status, current_period_end, trial_started_at, updated_at)
  values (auth.uid(), 'pro', 'trialing', now() + interval '14 days', now(), now())
  on conflict (user_id) do update set plan = 'pro', status = 'trialing',
    current_period_end = now() + interval '14 days', trial_started_at = now(), updated_at = now();
  return jsonb_build_object('plan', 'pro', 'status', 'trialing', 'current_period_end', now() + interval '14 days');
end $$;
revoke all on function public.start_trial() from public, anon;
grant execute on function public.start_trial() to authenticated;

-- =====================================================================
-- 12. Estadísticas del agente y analítica anónima
-- =====================================================================
-- Nuevos tipos de evento en el historial: informes generados, cartas de captación y documentos firmados
alter table public.crm_events drop constraint if exists crm_events_kind_check;
alter table public.crm_events add constraint crm_events_kind_check
  check (kind in ('visita', 'llamada', 'nota', 'precio', 'estado', 'email', 'hoja', 'informe', 'carta', 'documento'));

-- Analítica propia y anónima: sin cookies, sin IP, sin usuario. Solo se puede escribir;
-- se consulta desde el panel de Supabase (Table editor o SQL Editor).
create table if not exists public.analytics_events (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  name       text not null check (char_length(name) between 1 and 60),
  detail     text check (detail is null or char_length(detail) <= 80),
  section    text check (section in ('portal', 'data')),
  device     text check (device in ('movil', 'tableta', 'escritorio')),
  standalone boolean not null default false,
  sid        text check (sid is null or char_length(sid) <= 16)
);
create index if not exists analytics_events_at on public.analytics_events (at desc);
alter table public.analytics_events enable row level security;
drop policy if exists "analytics insert" on public.analytics_events;
create policy "analytics insert" on public.analytics_events for insert to anon, authenticated with check (true);
grant insert on public.analytics_events to anon, authenticated;
-- Ejemplo de consulta (SQL Editor):
--   select name, detail, count(*) from analytics_events where at > now() - interval '30 days' group by 1, 2 order by 3 desc;

-- =====================================================================
-- 13. Panel del responsable de agencia
-- =====================================================================
-- Nombres de los compañeros de agencia (solo nombre y email de contacto de su perfil de agente)
create or replace function public.agency_members_info()
returns table (user_id uuid, role text, name text, email text)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.role, coalesce(nullif(p.name, ''), 'Agente sin nombre'), coalesce(p.email, '')
  from agency_members m left join agent_profiles p on p.user_id = m.user_id
  where m.agency_id in (select my_agency_ids())
$$;
revoke all on function public.agency_members_info() from public, anon;
grant execute on function public.agency_members_info() to authenticated;

-- Al entrar en una agencia, lo que el agente ya tenía en su cartera pasa a verse en la agencia
create or replace function public.agency_member_backfill()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update crm_properties set agency_id = new.agency_id where owner_id = new.user_id and agency_id is null;
  update crm_buyers     set agency_id = new.agency_id where owner_id = new.user_id and agency_id is null;
  update crm_events     set agency_id = new.agency_id where owner_id = new.user_id and agency_id is null;
  return new;
end $$;
drop trigger if exists agency_members_backfill on public.agency_members;
create trigger agency_members_backfill after insert on public.agency_members
  for each row execute function public.agency_member_backfill();
-- Y una vez para los que ya estaban en una agencia antes de este cambio
update public.crm_properties t set agency_id = m.agency_id from public.agency_members m where t.owner_id = m.user_id and t.agency_id is null;
update public.crm_buyers     t set agency_id = m.agency_id from public.agency_members m where t.owner_id = m.user_id and t.agency_id is null;
update public.crm_events     t set agency_id = m.agency_id from public.agency_members m where t.owner_id = m.user_id and t.agency_id is null;

-- =====================================================================
-- 14. Portal: búsquedas guardadas y mensajes entre comprador y anunciante
-- =====================================================================
create table if not exists public.saved_searches (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  name          text not null check (char_length(name) between 1 and 80),
  op            text not null default 'comprar' check (op in ('comprar', 'alquilar')),
  type          text not null default 'all' check (char_length(type) <= 40),
  filters       jsonb not null default '{}'::jsonb check (pg_column_size(filters) < 4000),
  polygon       jsonb check (polygon is null or (jsonb_typeof(polygon) = 'array' and jsonb_array_length(polygon) <= 200)),
  bbox          jsonb check (bbox is null or (jsonb_typeof(bbox) = 'array' and jsonb_array_length(bbox) = 4)),
  alert_email   boolean not null default false,
  last_alert_at timestamptz,
  seen_ids      jsonb not null default '[]'::jsonb check (jsonb_typeof(seen_ids) = 'array' and jsonb_array_length(seen_ids) <= 600),
  unsub_token   uuid not null default gen_random_uuid()
);
create or replace function public.saved_searches_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce(auth.uid(), new.user_id);
    if (select count(*) from saved_searches where user_id = new.user_id) >= 30 then
      raise exception 'Has llegado al máximo de 30 búsquedas guardadas';
    end if;
  else
    new.user_id := old.user_id; new.created_at := old.created_at; new.unsub_token := old.unsub_token;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists saved_searches_guard on public.saved_searches;
create trigger saved_searches_guard before insert or update on public.saved_searches
  for each row execute function public.saved_searches_guard();
alter table public.saved_searches enable row level security;
drop policy if exists "saved_searches: solo las mías" on public.saved_searches;
create policy "saved_searches: solo las mías" on public.saved_searches
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.saved_searches to authenticated;

-- Baja de los avisos de una búsqueda desde el enlace del email
create or replace function public.unsubscribe_saved_search(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update saved_searches set alert_email = false where unsub_token = p_token;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.unsubscribe_saved_search(uuid) from public;
grant execute on function public.unsubscribe_saved_search(uuid) to anon, authenticated;

create table if not exists public.listing_messages (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references public.listings (id) on delete cascade,
  buyer_id      uuid not null references auth.users (id) on delete cascade,
  owner_id      uuid references auth.users (id) on delete cascade,
  sender_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 2000),
  listing_title text not null default '' check (char_length(listing_title) <= 140),
  buyer_name    text not null default '' check (char_length(buyer_name) <= 80),
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);
create index if not exists listing_messages_owner on public.listing_messages (owner_id, created_at);
create index if not exists listing_messages_buyer on public.listing_messages (buyer_id, created_at);
create or replace function public.listing_messages_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_title text; v_status text;
begin
  if tg_op = 'INSERT' then
    new.sender_id := auth.uid();
    if new.sender_id is null then raise exception 'Inicia sesión primero'; end if;
    select owner_id, title, status into v_owner, v_title, v_status from listings where id = new.listing_id;
    if v_owner is null then raise exception 'El anuncio no existe'; end if;
    new.owner_id := v_owner; new.listing_title := left(coalesce(v_title, ''), 140);
    if new.buyer_id = v_owner then raise exception 'No puedes escribirte en tu propio anuncio'; end if;
    if new.sender_id <> new.buyer_id and new.sender_id <> v_owner then raise exception 'No puedes escribir en esta conversación'; end if;
    if new.sender_id = new.buyer_id and v_status <> 'published' then raise exception 'El anuncio ya no está publicado'; end if;
    -- El nombre del interesado lo pone él en su primer mensaje; después se conserva
    if new.sender_id <> new.buyer_id or coalesce(new.buyer_name, '') = '' then
      new.buyer_name := coalesce((select buyer_name from listing_messages where listing_id = new.listing_id and buyer_id = new.buyer_id and buyer_name <> '' order by created_at limit 1), '');
    end if;
    new.read_at := null; new.created_at := now();
    -- Freno al spam: 20 mensajes por hora y persona
    if (select count(*) from listing_messages where sender_id = new.sender_id and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'Has enviado demasiados mensajes. Espera un poco.';
    end if;
  else
    -- Solo se puede marcar como leído, y solo quien lo recibe
    if auth.uid() is not null and auth.uid() = old.sender_id then new.read_at := old.read_at; end if;
    new.id := old.id; new.listing_id := old.listing_id; new.buyer_id := old.buyer_id; new.owner_id := old.owner_id;
    new.sender_id := old.sender_id; new.body := old.body; new.listing_title := old.listing_title; new.buyer_name := old.buyer_name; new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists listing_messages_guard on public.listing_messages;
create trigger listing_messages_guard before insert or update on public.listing_messages
  for each row execute function public.listing_messages_guard();
alter table public.listing_messages enable row level security;
drop policy if exists "listing_messages: ver las mías" on public.listing_messages;
create policy "listing_messages: ver las mías" on public.listing_messages
  for select to authenticated using (auth.uid() in (buyer_id, owner_id));
drop policy if exists "listing_messages: escribir" on public.listing_messages;
create policy "listing_messages: escribir" on public.listing_messages
  for insert to authenticated with check (sender_id = auth.uid() and auth.uid() in (buyer_id, owner_id));
drop policy if exists "listing_messages: marcar leído" on public.listing_messages;
create policy "listing_messages: marcar leído" on public.listing_messages
  for update to authenticated using (auth.uid() in (buyer_id, owner_id)) with check (auth.uid() in (buyer_id, owner_id));
grant select, insert, update on public.listing_messages to authenticated;

-- =====================================================================
-- 15. HISTORIAL DEL ANUNCIO, PASAPORTE DEL INMUEBLE Y DEMANDA
-- =====================================================================

-- 15.1 Visitas por anuncio y día (solo se escriben con la función; no se leen filas sueltas)
create table if not exists public.listing_views (
  listing_id uuid not null references public.listings (id) on delete cascade,
  day        date not null default current_date,
  n          integer not null default 0,
  primary key (listing_id, day)
);
alter table public.listing_views enable row level security;
revoke all on public.listing_views from anon, authenticated;

create or replace function public.track_listing_view(p_listing uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select owner_id into v_owner from listings where id = p_listing and status = 'published';
  if v_owner is null then return; end if;
  if auth.uid() is not null and auth.uid() = v_owner then return; end if; -- el anunciante no se cuenta
  insert into listing_views (listing_id, day, n) values (p_listing, current_date, 1)
  on conflict (listing_id, day) do update set n = listing_views.n + 1 where listing_views.n < 1000000;
end $$;
revoke all on function public.track_listing_view(uuid) from public;
grant execute on function public.track_listing_view(uuid) to anon, authenticated;

-- 15.2 Historial de precios (público, como el propio anuncio)
create table if not exists public.listing_price_history (
  id         bigserial primary key,
  listing_id uuid not null references public.listings (id) on delete cascade,
  price      numeric(12, 2) not null,
  changed_at timestamptz not null default now()
);
create index if not exists listing_price_history_listing on public.listing_price_history (listing_id, changed_at);
create or replace function public.listing_price_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.price is distinct from old.price then
    insert into listing_price_history (listing_id, price, changed_at) values (new.id, new.price, case when tg_op = 'INSERT' then new.created_at else now() end);
  end if;
  return null;
end $$;
drop trigger if exists listing_price_log on public.listings;
create trigger listing_price_log after insert or update of price on public.listings
  for each row execute function public.listing_price_log();
-- Precio inicial de los anuncios que ya existían
insert into public.listing_price_history (listing_id, price, changed_at)
select l.id, l.price, l.created_at from public.listings l
where not exists (select 1 from public.listing_price_history h where h.listing_id = l.id);
alter table public.listing_price_history enable row level security;
drop policy if exists "listing_price_history: público" on public.listing_price_history;
create policy "listing_price_history: público" on public.listing_price_history
  for select to anon, authenticated using (exists (select 1 from listings l where l.id = listing_id and l.status = 'published'));
grant select on public.listing_price_history to anon, authenticated;

-- 15.3 Resumen público del anuncio: días publicado, visitas, contactos y precios
create or replace function public.listing_history(p_listing uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'created_at', l.created_at,
    'views_total', coalesce((select sum(n) from listing_views v where v.listing_id = l.id), 0),
    'views_7d', coalesce((select sum(n) from listing_views v where v.listing_id = l.id and v.day > current_date - 7), 0),
    'views_by_day', coalesce((select jsonb_agg(jsonb_build_array(v.day, v.n) order by v.day) from listing_views v where v.listing_id = l.id and v.day > current_date - 60), '[]'::jsonb),
    'contacts', (select count(distinct m.buyer_id) from listing_messages m where m.listing_id = l.id),
    'prices', coalesce((select jsonb_agg(jsonb_build_array(h.changed_at, h.price) order by h.changed_at) from listing_price_history h where h.listing_id = l.id), '[]'::jsonb)
  )
  from listings l where l.id = p_listing and (l.status = 'published' or l.owner_id = auth.uid());
$$;
revoke all on function public.listing_history(uuid) from public;
grant execute on function public.listing_history(uuid) to anon, authenticated;

-- 15.4 Pasaporte del inmueble: documentos aportados y revisados por Viviendia
-- Los archivos son PRIVADOS (la nota simple lleva datos personales): el público solo ve
-- qué documentos hay y si Viviendia los ha revisado, nunca el archivo.
create table if not exists public.vv_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.vv_admins enable row level security;
drop policy if exists "vv_admins: verme" on public.vv_admins;
create policy "vv_admins: verme" on public.vv_admins for select to authenticated using (user_id = auth.uid());
grant select on public.vv_admins to authenticated;
-- Para nombrar revisor a una cuenta (desde el SQL Editor):
--   insert into public.vv_admins (user_id) select id from auth.users where email = 'TU_EMAIL';
create or replace function public.is_vv_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from vv_admins where user_id = auth.uid());
$$;
grant execute on function public.is_vv_admin() to authenticated;

create table if not exists public.property_docs (
  id          uuid primary key default gen_random_uuid(),
  rc          text not null check (rc ~ '^[0-9A-Z]{14}([0-9A-Z]{6})?$'),
  listing_id  uuid references public.listings (id) on delete set null,
  kind        text not null check (kind in ('nota_simple', 'cee', 'ite', 'cedula', 'otro')),
  file_path   text not null check (char_length(file_path) <= 300),
  file_name   text not null default '' check (char_length(file_name) <= 160),
  doc_date    date,
  uploaded_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  status      text not null default 'pendiente' check (status in ('pendiente', 'revisado', 'rechazado')),
  review_note text not null default '' check (char_length(review_note) <= 300),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz
);
create index if not exists property_docs_rc on public.property_docs (left(rc, 14));
create or replace function public.property_docs_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.uploaded_by := auth.uid();
    new.status := 'pendiente'; new.review_note := ''; new.reviewed_by := null; new.reviewed_at := null; new.created_at := now();
    if split_part(new.file_path, '/', 1) <> auth.uid()::text then raise exception 'Ruta de archivo no válida'; end if;
    if (select count(*) from property_docs where uploaded_by = auth.uid() and created_at > now() - interval '1 day') >= 40 then
      raise exception 'Has subido demasiados documentos hoy';
    end if;
  else
    if not is_vv_admin() then raise exception 'Solo el equipo de Viviendia puede revisar documentos'; end if;
    new.id := old.id; new.rc := old.rc; new.file_path := old.file_path; new.file_name := old.file_name;
    new.uploaded_by := old.uploaded_by; new.created_at := old.created_at; new.kind := old.kind;
    new.reviewed_by := auth.uid(); new.reviewed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists property_docs_guard on public.property_docs;
create trigger property_docs_guard before insert or update on public.property_docs
  for each row execute function public.property_docs_guard();
alter table public.property_docs enable row level security;
drop policy if exists "property_docs: ver los míos o revisar" on public.property_docs;
create policy "property_docs: ver los míos o revisar" on public.property_docs
  for select to authenticated using (uploaded_by = auth.uid() or public.is_vv_admin());
drop policy if exists "property_docs: subir" on public.property_docs;
create policy "property_docs: subir" on public.property_docs
  for insert to authenticated with check (uploaded_by = auth.uid());
drop policy if exists "property_docs: revisar" on public.property_docs;
create policy "property_docs: revisar" on public.property_docs
  for update to authenticated using (public.is_vv_admin()) with check (public.is_vv_admin());
drop policy if exists "property_docs: borrar los míos" on public.property_docs;
create policy "property_docs: borrar los míos" on public.property_docs
  for delete to authenticated using (uploaded_by = auth.uid() and status <> 'revisado');
grant select, insert, update, delete on public.property_docs to authenticated;

-- Lo que ve el público: tipo de documento, estado y fechas (sin archivo ni autor)
create or replace function public.property_docs_public(p_rc text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'status', status, 'doc_date', doc_date, 'reviewed_at', reviewed_at, 'rc', rc) order by created_at desc), '[]'::jsonb)
  from property_docs where left(rc, 14) = left(upper(p_rc), 14) and status <> 'rechazado';
$$;
grant execute on function public.property_docs_public(text) to anon, authenticated;
-- Sello «Documentación revisada» en las tarjetas: referencias con nota simple revisada
create or replace function public.property_docs_verified(p_rcs text[])
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct left(rc, 14)), '{}') from property_docs
  where status = 'revisado' and kind = 'nota_simple' and left(rc, 14) = any (select left(upper(x), 14) from unnest(p_rcs) x);
$$;
grant execute on function public.property_docs_verified(text[]) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('property-docs', 'property-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "property-docs: subir en carpeta propia" on storage.objects;
create policy "property-docs: subir en carpeta propia" on storage.objects for insert to authenticated
  with check (bucket_id = 'property-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "property-docs: ver propios o revisar" on storage.objects;
create policy "property-docs: ver propios o revisar" on storage.objects for select to authenticated
  using (bucket_id = 'property-docs' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_vv_admin()));
drop policy if exists "property-docs: borrar propios" on storage.objects;
create policy "property-docs: borrar propios" on storage.objects for delete to authenticated
  using (bucket_id = 'property-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 15.5 Mapa de demanda: búsquedas guardadas agregadas por celdas (mínimo 3 por celda,
-- para que no se pueda identificar a nadie) y visitas de los últimos 30 días
create or replace function public.demand_cells(p_s double precision, p_w double precision, p_n double precision, p_e double precision, p_cell double precision default 0.02)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cell double precision := greatest(0.005, least(0.5, coalesce(p_cell, 0.02)));
begin
  if auth.uid() is null then raise exception 'Inicia sesión para ver la demanda'; end if;
  return (
    with s as (
      select op, type, filters,
        case when polygon is not null then (select avg((p->>0)::float) from jsonb_array_elements(polygon) p) else ((bbox->>0)::float + (bbox->>2)::float) / 2 end as lat,
        case when polygon is not null then (select avg((p->>1)::float) from jsonb_array_elements(polygon) p) else ((bbox->>1)::float + (bbox->>3)::float) / 2 end as lng
      from saved_searches
      where updated_at > now() - interval '180 days'
        and (polygon is not null or (bbox is not null and abs((bbox->>2)::float - (bbox->>0)::float) < 0.6))
    ), d as (
      select floor(lat / v_cell) as gy, floor(lng / v_cell) as gx, op,
        count(*) as n,
        percentile_cont(0.5) within group (order by nullif(filters->>'pmax', '')::numeric) as pmax,
        percentile_cont(0.5) within group (order by nullif(filters->>'rooms', '')::numeric) as rooms,
        mode() within group (order by type) as type
      from s where lat between p_s and p_n and lng between p_w and p_e
      group by 1, 2, 3 having count(*) >= 3
    ), v as (
      select floor(l.lat / v_cell) as gy, floor(l.lng / v_cell) as gx, l.op, sum(w.n) as views
      from listing_views w join listings l on l.id = w.listing_id
      where w.day > current_date - 30 and l.lat between p_s and p_n and l.lng between p_w and p_e
      group by 1, 2, 3
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'lat', (coalesce(d.gy, v.gy) + 0.5) * v_cell, 'lng', (coalesce(d.gx, v.gx) + 0.5) * v_cell, 'cell', v_cell,
      'op', coalesce(d.op, v.op), 'searches', coalesce(d.n, 0), 'pmax', d.pmax, 'rooms', d.rooms, 'type', d.type, 'views', coalesce(v.views, 0))), '[]'::jsonb)
    from d full join v on d.gy = v.gy and d.gx = v.gx and d.op = v.op
  );
end $$;
revoke all on function public.demand_cells(double precision, double precision, double precision, double precision, double precision) from public;
grant execute on function public.demand_cells(double precision, double precision, double precision, double precision, double precision) to authenticated;

-- 15.6 Visitas y contactos de varios anuncios a la vez (para el índice Viviendia y la Oficina)
create or replace function public.listings_stats(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(l.id, jsonb_build_object(
    'views_30d', coalesce((select sum(n) from listing_views v where v.listing_id = l.id and v.day > current_date - 30), 0),
    'views_total', coalesce((select sum(n) from listing_views v where v.listing_id = l.id), 0),
    'contacts', (select count(distinct m.buyer_id) from listing_messages m where m.listing_id = l.id))), '{}'::jsonb)
  from listings l where l.id = any (p_ids[1:500]) and l.status = 'published';
$$;
grant execute on function public.listings_stats(uuid[]) to anon, authenticated;

-- =====================================================================
-- 16. AVISOS DE BAJADA DE PRECIO DE CUALQUIER ANUNCIO
-- El usuario sigue un anuncio; la función buyer-alerts le envía un email si baja de precio.
-- =====================================================================
create table if not exists public.price_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  price_at numeric not null check (price_at > 0),
  notified_price numeric,
  alert_email boolean not null default true,
  unsub_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (user_id, listing_id)
);
alter table public.price_watches enable row level security;
drop policy if exists "price_watches propias" on public.price_watches;
create policy "price_watches propias" on public.price_watches for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.price_watches from anon;
grant select, insert, update, delete on public.price_watches to authenticated;
create index if not exists price_watches_listing on public.price_watches (listing_id);

create or replace function public.price_watches_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.notified_price := null;
    if (select count(*) from price_watches where user_id = auth.uid()) >= 200 then
      raise exception 'Has llegado al máximo de 200 anuncios seguidos';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists price_watches_guard on public.price_watches;
create trigger price_watches_guard before insert on public.price_watches for each row execute function public.price_watches_guard();

create or replace function public.unsubscribe_price_watch(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update price_watches set alert_email = false where unsub_token = p_token and alert_email;
  get diagnostics n = row_count;
  return n > 0 or exists (select 1 from price_watches where unsub_token = p_token);
end $$;
revoke all on function public.unsubscribe_price_watch(uuid) from public;
grant execute on function public.unsubscribe_price_watch(uuid) to anon, authenticated;

-- =====================================================================
-- 17. VISITA VIRTUAL DEL ANUNCIO (vídeo o recorrido 360°)
-- Solo enlaces https de proveedores conocidos; la web los convierte en su reproductor incrustable.
-- =====================================================================
alter table public.listings add column if not exists tour_url text;
alter table public.listings drop constraint if exists listings_tour_url_check;
alter table public.listings add constraint listings_tour_url_check check (
  tour_url is null or (char_length(tour_url) <= 300 and tour_url ~* '^https://([a-z0-9-]+\.)?(youtube\.com|youtu\.be|vimeo\.com|matterport\.com|kuula\.co|momento360\.com)/')
);

-- =====================================================================
-- 18. FEED XML DEL AGENTE (publicación automática en otros portales)
-- Cada agente tiene un enlace secreto; la función «feed» devuelve sus anuncios publicados en XML Kyero v3
-- y los portales lo leen solos cada día.
-- =====================================================================
create table if not exists public.agent_feeds (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token uuid not null default gen_random_uuid() unique,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.agent_feeds enable row level security;
drop policy if exists "agent_feeds propio" on public.agent_feeds;
create policy "agent_feeds propio" on public.agent_feeds for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.agent_feeds from anon;
grant select, insert, update, delete on public.agent_feeds to authenticated;

create or replace function public.feed_listings(p_token uuid)
returns setof public.listings language sql stable security definer set search_path = public as $$
  select l.* from listings l
  join agent_feeds f on f.user_id = l.owner_id and f.token = p_token and f.enabled
  where l.status = 'published'
  order by l.created_at desc
  limit 1000;
$$;
revoke all on function public.feed_listings(uuid) from public;
grant execute on function public.feed_listings(uuid) to anon, authenticated;

-- =====================================================================
-- 19. MODERACIÓN DE ANUNCIOS Y VERIFICACIÓN DE ANUNCIANTES
-- • Al publicar: se rechazan precios por m² imposibles, el mismo anuncio publicado dos veces
--   por el mismo usuario y más de 20 anuncios en 24 h. Los dudosos quedan marcados para revisión.
-- • Verificación: el anunciante pide la insignia (agente con nº de colegiado/API o propietario);
--   la revisa una cuenta de vv_admins. La insignia se ve en sus anuncios.
-- =====================================================================
alter table public.listings add column if not exists flags text[] not null default '{}';

create or replace function public.listings_moderate()
returns trigger language plpgsql security definer set search_path = public as $$
declare pm2 numeric; n24 int; dup int;
begin
  if new.area > 0 then
    pm2 := new.price / new.area;
    if new.op = 'comprar' and new.type <> 'Terreno' and (pm2 < 100 or pm2 > 40000) then
      raise exception 'Precio por m² fuera de lo razonable (% €/m²). Revisa el precio y la superficie.', round(pm2) using errcode = 'check_violation';
    end if;
    if new.op = 'alquilar' and (pm2 < 1 or pm2 > 200) then
      raise exception 'Alquiler por m² fuera de lo razonable (% €/m²/mes). Revisa el precio y la superficie.', round(pm2, 1) using errcode = 'check_violation';
    end if;
  end if;
  if tg_op = 'INSERT' then
    select count(*) into n24 from listings where owner_id = new.owner_id and created_at > now() - interval '24 hours';
    if n24 >= 20 then raise exception 'Has publicado demasiados anuncios hoy. Vuelve a intentarlo mañana.' using errcode = 'check_violation'; end if;
    select count(*) into dup from listings
      where owner_id = new.owner_id and op = new.op and status = 'published'
        and abs(lat - new.lat) < 0.0015 and abs(lng - new.lng) < 0.0015
        and abs(area - new.area) <= greatest(2, new.area * 0.03);
    if dup > 0 then raise exception 'Ya tienes publicado este mismo inmueble. Edita el anuncio existente en lugar de duplicarlo.' using errcode = 'unique_violation'; end if;
    -- Marcas para revisión (no bloquean)
    new.flags := '{}';
    if exists (select 1 from listings where owner_id <> new.owner_id and op = new.op and status = 'published'
                 and abs(lat - new.lat) < 0.0008 and abs(lng - new.lng) < 0.0008 and abs(area - new.area) <= 2) then
      new.flags := array_append(new.flags, 'posible_duplicado');
    end if;
    if new.photos is not null and cardinality(new.photos) > 0 and exists (
         select 1 from listings l where l.owner_id <> new.owner_id and l.photos && new.photos) then
      new.flags := array_append(new.flags, 'fotos_repetidas');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists listings_moderate on public.listings;
create trigger listings_moderate before insert or update of price, area, op, type on public.listings
  for each row execute function public.listings_moderate();

create table if not exists public.verifications (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('agente', 'propietario')),
  license text not null default '' check (char_length(license) <= 60),
  agency text not null default '' check (char_length(agency) <= 120),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'pendiente' check (status in ('pendiente', 'verificado', 'rechazado')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.verifications enable row level security;
drop policy if exists "verifications ver" on public.verifications;
create policy "verifications ver" on public.verifications for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from vv_admins a where a.user_id = auth.uid()));
drop policy if exists "verifications pedir" on public.verifications;
create policy "verifications pedir" on public.verifications for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "verifications editar" on public.verifications;
create policy "verifications editar" on public.verifications for update to authenticated
  using (user_id = auth.uid() or exists (select 1 from vv_admins a where a.user_id = auth.uid()));
revoke all on public.verifications from anon;
grant select, insert, update on public.verifications to authenticated;

-- El solicitante no puede verificarse a sí mismo: al pedir o editar vuelve a «pendiente»
create or replace function public.verifications_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from vv_admins a where a.user_id = auth.uid()) and new.user_id <> auth.uid() then
    if new.status <> old.status then new.reviewed_at := now(); end if;
    return new;
  end if;
  new.user_id := auth.uid();
  new.status := 'pendiente';
  new.reviewed_at := null;
  return new;
end $$;
drop trigger if exists verifications_guard on public.verifications;
create trigger verifications_guard before insert or update on public.verifications
  for each row execute function public.verifications_guard();

-- Insignias públicas: solo quién está verificado y de qué tipo (sin nº de colegiado ni notas)
create or replace function public.verified_badges(p_users uuid[])
returns table (user_id uuid, kind text) language sql stable security definer set search_path = public as $$
  select v.user_id, v.kind from verifications v where v.status = 'verificado' and v.user_id = any (p_users);
$$;
revoke all on function public.verified_badges(uuid[]) from public;
grant execute on function public.verified_badges(uuid[]) to anon, authenticated;

-- Para revisores: anuncios marcados
create or replace function public.flagged_listings()
returns setof public.listings language sql stable security definer set search_path = public as $$
  select * from listings where cardinality(flags) > 0 and exists (select 1 from vv_admins a where a.user_id = auth.uid())
  order by created_at desc limit 200;
$$;
revoke all on function public.flagged_listings() from public;
grant execute on function public.flagged_listings() to authenticated;

-- Revisor: dar por bueno un anuncio marcado (quita las marcas) u ocultarlo
create or replace function public.moderate_listing(p_listing uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_vv_admin() then raise exception 'Solo el equipo de Viviendia puede moderar anuncios'; end if;
  if p_action = 'ok' then update listings set flags = '{}' where id = p_listing;
  elsif p_action = 'hide' then update listings set status = 'hidden', flags = array_append(flags, 'oculto_por_moderacion') where id = p_listing;
  else raise exception 'Acción no válida'; end if;
end $$;
revoke all on function public.moderate_listing(uuid, text) from public;
grant execute on function public.moderate_listing(uuid, text) to authenticated;

-- =====================================================================
-- 20. Ficha técnica del anuncio (planta, estado, ascensor, orientación,
--     año, certificado energético, calefacción, comunidad, parcela...)
-- =====================================================================
alter table public.listings add column if not exists features jsonb not null default '{}'::jsonb;
alter table public.listings drop constraint if exists listings_features_chk;
alter table public.listings add constraint listings_features_chk
  check (jsonb_typeof(features) = 'object' and pg_column_size(features) <= 4000);
