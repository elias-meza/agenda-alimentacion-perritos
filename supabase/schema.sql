-- Esquema e idempotencia para Agenda Perritos Comunitarios (Voluntarios + Reservas Argos y Mosqueteros)
-- Ejecutar en Supabase SQL Editor.

-- ============================================================================
-- 1. Entidad Voluntarios (vinculada a Supabase Auth, acceso cerrado)
-- ============================================================================
create table if not exists public.voluntarios (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique null references auth.users(id) on delete set null,
  email text not null check (char_length(trim(email)) > 0),
  nombre text not null check (char_length(trim(nombre)) > 0),
  telefono text null,
  rol text not null default 'voluntario' check (rol in ('voluntario', 'admin')),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create unique index if not exists idx_voluntarios_email_lower
  on public.voluntarios (lower(trim(email)));

alter table public.voluntarios enable row level security;

-- Funciones auxiliares SECURITY DEFINER para evitar recursion en RLS
create or replace function public.voluntario_actual_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select v.id
    from public.voluntarios v
   where v.auth_user_id = auth.uid()
     and v.activo = true
   limit 1;
$$;

create or replace function public.es_voluntario_activo()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.voluntarios v
     where v.auth_user_id = auth.uid()
       and v.activo = true
  );
$$;

drop policy if exists "Voluntario lee su propio perfil" on public.voluntarios;
create policy "Voluntario lee su propio perfil"
  on public.voluntarios
  for select
  to authenticated
  using (auth_user_id = auth.uid() and activo = true);

-- Obtiene el perfil del voluntario autenticado y vincula auth_user_id en su primer ingreso
-- si el administrador registro previamente su email en public.voluntarios.
drop function if exists public.obtener_voluntario_actual();
create or replace function public.obtener_voluntario_actual()
returns setof public.voluntarios
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_voluntario public.voluntarios;
begin
  if v_uid is null then
    return;
  end if;

  select *
    into v_voluntario
    from public.voluntarios
   where auth_user_id = v_uid
   limit 1;

  if not found and v_email <> '' then
    update public.voluntarios
       set auth_user_id = v_uid,
           actualizado_en = now()
     where lower(trim(email)) = v_email
       and auth_user_id is null
    returning * into v_voluntario;
  end if;

  if v_voluntario.id is null or not v_voluntario.activo then
    return;
  end if;

  return next v_voluntario;
  return;
end;
$$;

revoke all on function public.obtener_voluntario_actual() from public, anon;
grant execute on function public.obtener_voluntario_actual() to authenticated;

-- ============================================================================
-- 2. Entidad Reservas (vinculada a Voluntarios)
-- ============================================================================
create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  jornada text not null check (jornada in ('AM', 'PM')),
  grupo text not null default 'ambos' check (grupo in ('argos', 'mosqueteros', 'ambos')),
  voluntario_id uuid null references public.voluntarios(id) on delete set null,
  nombre_voluntario text not null check (char_length(trim(nombre_voluntario)) > 0),
  nota text null,
  cupos integer not null default 1 check (cupos in (1, 2)),
  estado text not null default 'confirmada' check (estado in ('confirmada', 'cancelada')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Migraciones idempotentes si la tabla ya existia:
alter table public.reservas
  add column if not exists grupo text not null default 'ambos';

alter table public.reservas
  add column if not exists voluntario_id uuid null references public.voluntarios(id) on delete set null;

alter table public.reservas
  drop constraint if exists reservas_grupo_check;

alter table public.reservas
  add constraint reservas_grupo_check check (grupo in ('argos', 'mosqueteros', 'ambos'));

alter table public.reservas
  add column if not exists actualizado_en timestamptz not null default now();

create index if not exists idx_reservas_fecha_jornada_estado
  on public.reservas (fecha, jornada, estado);

create index if not exists idx_reservas_voluntario_id
  on public.reservas (voluntario_id);

-- RLS en reservas: solo voluntarios autenticados y activos pueden leer; escrituras solo via RPC
alter table public.reservas enable row level security;

drop policy if exists "Lectura publica de reservas confirmadas" on public.reservas;
drop policy if exists "Lectura de reservas confirmadas para voluntarios activos" on public.reservas;
create policy "Lectura de reservas confirmadas para voluntarios activos"
  on public.reservas
  for select
  to authenticated
  using (estado = 'confirmada' and public.es_voluntario_activo());

-- ============================================================================
-- 3. Funciones RPC seguras
-- ============================================================================
drop function if exists public.crear_reserva_segura(date, text, text, text, integer, boolean);
drop function if exists public.crear_reserva_segura(date, text, text, text, integer, boolean, text);
drop function if exists public.crear_reserva_segura(date, text, text, text, integer, boolean);

create or replace function public.crear_reserva_segura(
  p_fecha date,
  p_jornada text,
  p_grupo text default 'ambos',
  p_nota text default null,
  p_max_cupos integer default 2,
  p_bloquear_jornada boolean default false
)
returns setof public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_cupos constant integer := 2;
  v_voluntario public.voluntarios;
  v_cupos_argos integer;
  v_cupos_mosqueteros integer;
  v_cupos_solicitados integer;
  v_reserva public.reservas;
begin
  select * into v_voluntario from public.obtener_voluntario_actual() limit 1;
  if v_voluntario.id is null then
    raise exception 'VOLUNTARIO_NO_AUTORIZADO';
  end if;

  if p_jornada not in ('AM', 'PM') then
    raise exception 'JORNADA_INVALIDA';
  end if;

  if p_grupo not in ('argos', 'mosqueteros', 'ambos') then
    raise exception 'GRUPO_INVALIDO';
  end if;

  -- Serializa reservas simultaneas para la misma fecha y jornada
  perform pg_advisory_xact_lock(hashtext(p_fecha::text || '|' || p_jornada));

  select
    coalesce(sum(cupos) filter (where grupo in ('argos', 'ambos')), 0),
    coalesce(sum(cupos) filter (where grupo in ('mosqueteros', 'ambos')), 0)
    into v_cupos_argos, v_cupos_mosqueteros
    from public.reservas
   where fecha = p_fecha
     and jornada = p_jornada
     and estado = 'confirmada';

  if p_grupo = 'argos' then
    if v_cupos_argos >= v_max_cupos then
      raise exception 'SIN_CUPOS';
    end if;
    v_cupos_solicitados := case
      when p_bloquear_jornada then v_max_cupos - v_cupos_argos
      else 1
    end;

    insert into public.reservas (fecha, jornada, grupo, voluntario_id, nombre_voluntario, nota, cupos, estado)
    values (
      p_fecha,
      p_jornada,
      'argos',
      v_voluntario.id,
      v_voluntario.nombre,
      nullif(trim(coalesce(p_nota, '')), ''),
      v_cupos_solicitados,
      'confirmada'
    )
    returning * into v_reserva;

    return next v_reserva;
    return;
  end if;

  if p_grupo = 'mosqueteros' then
    if v_cupos_mosqueteros >= v_max_cupos then
      raise exception 'SIN_CUPOS';
    end if;
    v_cupos_solicitados := case
      when p_bloquear_jornada then v_max_cupos - v_cupos_mosqueteros
      else 1
    end;

    insert into public.reservas (fecha, jornada, grupo, voluntario_id, nombre_voluntario, nota, cupos, estado)
    values (
      p_fecha,
      p_jornada,
      'mosqueteros',
      v_voluntario.id,
      v_voluntario.nombre,
      nullif(trim(coalesce(p_nota, '')), ''),
      v_cupos_solicitados,
      'confirmada'
    )
    returning * into v_reserva;

    return next v_reserva;
    return;
  end if;

  -- Caso p_grupo = 'ambos': requiere cupo disponible en ambos grupos
  if v_cupos_argos >= v_max_cupos or v_cupos_mosqueteros >= v_max_cupos then
    raise exception 'SIN_CUPOS';
  end if;

  if not p_bloquear_jornada or v_cupos_argos = v_cupos_mosqueteros then
    v_cupos_solicitados := case
      when p_bloquear_jornada then v_max_cupos - v_cupos_argos
      else 1
    end;

    insert into public.reservas (fecha, jornada, grupo, voluntario_id, nombre_voluntario, nota, cupos, estado)
    values (
      p_fecha,
      p_jornada,
      'ambos',
      v_voluntario.id,
      v_voluntario.nombre,
      nullif(trim(coalesce(p_nota, '')), ''),
      v_cupos_solicitados,
      'confirmada'
    )
    returning * into v_reserva;

    return next v_reserva;
    return;
  end if;

  insert into public.reservas (fecha, jornada, grupo, voluntario_id, nombre_voluntario, nota, cupos, estado)
  values (
    p_fecha,
    p_jornada,
    'argos',
    v_voluntario.id,
    v_voluntario.nombre,
    nullif(trim(coalesce(p_nota, '')), ''),
    v_max_cupos - v_cupos_argos,
    'confirmada'
  )
  returning * into v_reserva;
  return next v_reserva;

  insert into public.reservas (fecha, jornada, grupo, voluntario_id, nombre_voluntario, nota, cupos, estado)
  values (
    p_fecha,
    p_jornada,
    'mosqueteros',
    v_voluntario.id,
    v_voluntario.nombre,
    nullif(trim(coalesce(p_nota, '')), ''),
    v_max_cupos - v_cupos_mosqueteros,
    'confirmada'
  )
  returning * into v_reserva;
  return next v_reserva;

  return;
end;
$$;

drop function if exists public.cancelar_reserva_segura(uuid);

create or replace function public.cancelar_reserva_segura(
  p_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_voluntario public.voluntarios;
  v_reserva public.reservas;
begin
  select * into v_voluntario from public.obtener_voluntario_actual() limit 1;
  if v_voluntario.id is null then
    raise exception 'VOLUNTARIO_NO_AUTORIZADO';
  end if;

  select *
    into v_reserva
    from public.reservas
   where id = p_id
     and estado = 'confirmada'
   limit 1;

  if not found then
    return false;
  end if;

  if v_voluntario.rol <> 'admin' and v_reserva.voluntario_id is distinct from v_voluntario.id then
    raise exception 'NO_AUTORIZADO_CANCELAR';
  end if;

  update public.reservas
     set estado = 'cancelada',
         actualizado_en = now()
   where id = p_id
     and estado = 'confirmada';

  return found;
end;
$$;

revoke all on function public.crear_reserva_segura(date, text, text, text, integer, boolean) from public, anon;
revoke all on function public.cancelar_reserva_segura(uuid) from public, anon;

grant execute on function public.crear_reserva_segura(date, text, text, text, integer, boolean)
  to authenticated;
grant execute on function public.cancelar_reserva_segura(uuid)
  to authenticated;

-- Habilitar Realtime sobre la tabla reservas (si no esta agregada aun)
do $$
begin
  if not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'reservas'
  ) then
    alter publication supabase_realtime add table public.reservas;
  end if;
end;
$$;

-- ============================================================================
-- Ejemplo para registrar un voluntario desde Supabase:
-- 1) Crea el usuario en Authentication -> Users (con email y password).
-- 2) Ejecuta algo como:
-- insert into public.voluntarios (email, nombre, telefono, rol)
-- values ('elias@ejemplo.com', 'Elías Meza', '+56912345678', 'admin');
-- ============================================================================
