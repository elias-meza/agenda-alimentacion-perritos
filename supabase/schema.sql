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

revoke all on table public.voluntarios from public, anon;
grant select, insert, update on table public.voluntarios to authenticated;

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

create or replace function public.es_admin_activo()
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
       and v.rol = 'admin'
  );
$$;

drop policy if exists "Voluntario lee su propio perfil" on public.voluntarios;
create policy "Voluntario lee su propio perfil"
  on public.voluntarios
  for select
  to authenticated
  using (auth_user_id = auth.uid() and activo = true);

drop policy if exists "Admin lee todos los voluntarios" on public.voluntarios;
create policy "Admin lee todos los voluntarios"
  on public.voluntarios
  for select
  to authenticated
  using (public.es_admin_activo());

drop policy if exists "Admin crea voluntarios" on public.voluntarios;
create policy "Admin crea voluntarios"
  on public.voluntarios
  for insert
  to authenticated
  with check (public.es_admin_activo());

drop policy if exists "Admin actualiza voluntarios" on public.voluntarios;
create policy "Admin actualiza voluntarios"
  on public.voluntarios
  for update
  to authenticated
  using (public.es_admin_activo())
  with check (
    public.es_admin_activo()
    and (
      id <> public.voluntario_actual_id()
      or (activo = true and rol = 'admin')
    )
  );

revoke all on function public.voluntario_actual_id() from public, anon;
revoke all on function public.es_voluntario_activo() from public, anon;
revoke all on function public.es_admin_activo() from public, anon;

grant execute on function public.voluntario_actual_id() to authenticated;
grant execute on function public.es_voluntario_activo() to authenticated;
grant execute on function public.es_admin_activo() to authenticated;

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
  asignado_por_id uuid null references public.voluntarios(id) on delete set null,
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
  add column if not exists asignado_por_id uuid null references public.voluntarios(id) on delete set null;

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

revoke all on table public.reservas from public, anon;
grant select on table public.reservas to authenticated;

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
drop function if exists public.crear_reserva_segura(date, text, text, text, integer, boolean, uuid);

create or replace function public.crear_reserva_segura(
  p_fecha date,
  p_jornada text,
  p_grupo text default 'ambos',
  p_nota text default null,
  p_max_cupos integer default 2,
  p_bloquear_jornada boolean default false,
  p_voluntario_id uuid default null
)
returns setof public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_cupos constant integer := 2;
  v_hoy_local constant date := (now() at time zone 'America/Santiago')::date;
  v_fin_proxima_semana constant date := (date_trunc('week', v_hoy_local)::date + 13);
  v_voluntario public.voluntarios;
  v_objetivo public.voluntarios;
  v_nota_limpia text;
  v_cupos_argos integer;
  v_cupos_mosqueteros integer;
  v_cupos_solicitados integer;
  v_reserva public.reservas;
begin
  select * into v_voluntario from public.obtener_voluntario_actual() limit 1;
  if v_voluntario.id is null then
    raise exception 'VOLUNTARIO_NO_AUTORIZADO';
  end if;

  if p_fecha < v_hoy_local then
    raise exception 'FECHA_PASADA';
  end if;

  if v_voluntario.rol <> 'admin' and p_fecha > v_fin_proxima_semana then
    raise exception 'FUERA_DE_PLAZO_FUTURO';
  end if;

  if p_voluntario_id is null or p_voluntario_id = v_voluntario.id then
    v_objetivo := v_voluntario;
  else
    if v_voluntario.rol <> 'admin' then
      raise exception 'NO_AUTORIZADO_ASIGNAR';
    end if;

    select *
      into v_objetivo
      from public.voluntarios
     where id = p_voluntario_id
       and activo = true
     limit 1;

    if not found then
      raise exception 'VOLUNTARIO_DESTINO_INVALIDO';
    end if;
  end if;

  if p_jornada not in ('AM', 'PM') then
    raise exception 'JORNADA_INVALIDA';
  end if;

  if p_grupo not in ('argos', 'mosqueteros', 'ambos') then
    raise exception 'GRUPO_INVALIDO';
  end if;

  v_nota_limpia := nullif(trim(coalesce(p_nota, '')), '');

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

    insert into public.reservas (fecha, jornada, grupo, voluntario_id, asignado_por_id, nombre_voluntario, nota, cupos, estado)
    values (
      p_fecha,
      p_jornada,
      'argos',
      v_objetivo.id,
      v_voluntario.id,
      v_objetivo.nombre,
      v_nota_limpia,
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

    insert into public.reservas (fecha, jornada, grupo, voluntario_id, asignado_por_id, nombre_voluntario, nota, cupos, estado)
    values (
      p_fecha,
      p_jornada,
      'mosqueteros',
      v_objetivo.id,
      v_voluntario.id,
      v_objetivo.nombre,
      v_nota_limpia,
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

    insert into public.reservas (fecha, jornada, grupo, voluntario_id, asignado_por_id, nombre_voluntario, nota, cupos, estado)
    values (
      p_fecha,
      p_jornada,
      'ambos',
      v_objetivo.id,
      v_voluntario.id,
      v_objetivo.nombre,
      v_nota_limpia,
      v_cupos_solicitados,
      'confirmada'
    )
    returning * into v_reserva;

    return next v_reserva;
    return;
  end if;

  insert into public.reservas (fecha, jornada, grupo, voluntario_id, asignado_por_id, nombre_voluntario, nota, cupos, estado)
  values (
    p_fecha,
    p_jornada,
    'argos',
    v_objetivo.id,
    v_voluntario.id,
    v_objetivo.nombre,
    v_nota_limpia,
    v_max_cupos - v_cupos_argos,
    'confirmada'
  )
  returning * into v_reserva;
  return next v_reserva;

  insert into public.reservas (fecha, jornada, grupo, voluntario_id, asignado_por_id, nombre_voluntario, nota, cupos, estado)
  values (
    p_fecha,
    p_jornada,
    'mosqueteros',
    v_objetivo.id,
    v_voluntario.id,
    v_objetivo.nombre,
    v_nota_limpia,
    v_max_cupos - v_cupos_mosqueteros,
    'confirmada'
  )
  returning * into v_reserva;
  return next v_reserva;

  return;
end;
$$;

drop function if exists public.actualizar_reserva_admin(uuid, uuid, text);

create or replace function public.actualizar_reserva_admin(
  p_id uuid,
  p_voluntario_id uuid,
  p_nota text default null
)
returns setof public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.voluntarios;
  v_objetivo public.voluntarios;
  v_reserva public.reservas;
begin
  select * into v_admin from public.obtener_voluntario_actual() limit 1;
  if v_admin.id is null then
    raise exception 'VOLUNTARIO_NO_AUTORIZADO';
  end if;

  if v_admin.rol <> 'admin' then
    raise exception 'NO_AUTORIZADO_ASIGNAR';
  end if;

  select *
    into v_objetivo
    from public.voluntarios
   where id = p_voluntario_id
     and activo = true
   limit 1;

  if not found then
    raise exception 'VOLUNTARIO_DESTINO_INVALIDO';
  end if;

  update public.reservas
     set voluntario_id = v_objetivo.id,
         asignado_por_id = v_admin.id,
         nombre_voluntario = v_objetivo.nombre,
         nota = nullif(trim(coalesce(p_nota, '')), ''),
         actualizado_en = now()
   where id = p_id
     and estado = 'confirmada'
  returning * into v_reserva;

  if found then
    return next v_reserva;
  end if;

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

drop function if exists public.listar_voluntarios_admin();

create or replace function public.listar_voluntarios_admin()
returns setof public.voluntarios
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.voluntarios;
begin
  select * into v_admin from public.obtener_voluntario_actual() limit 1;
  if v_admin.id is null or v_admin.rol <> 'admin' then
    raise exception 'NO_AUTORIZADO_ADMIN';
  end if;

  return query
    select *
      from public.voluntarios
     order by lower(trim(nombre)) asc, creado_en asc;
end;
$$;

drop function if exists public.crear_voluntario_admin(text, text, text, text);

create or replace function public.crear_voluntario_admin(
  p_nombre text,
  p_email text,
  p_telefono text default null,
  p_rol text default 'voluntario'
)
returns setof public.voluntarios
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.voluntarios;
  v_nombre text := trim(coalesce(p_nombre, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_telefono text := nullif(trim(coalesce(p_telefono, '')), '');
  v_rol text := lower(trim(coalesce(p_rol, 'voluntario')));
  v_nuevo public.voluntarios;
begin
  select * into v_admin from public.obtener_voluntario_actual() limit 1;
  if v_admin.id is null or v_admin.rol <> 'admin' then
    raise exception 'NO_AUTORIZADO_ADMIN';
  end if;

  if v_nombre = '' or v_email = '' then
    raise exception 'DATOS_INVALIDOS';
  end if;

  if v_rol not in ('voluntario', 'admin') then
    raise exception 'ROL_INVALIDO';
  end if;

  insert into public.voluntarios (email, nombre, telefono, rol, activo)
  values (v_email, v_nombre, v_telefono, v_rol, true)
  returning * into v_nuevo;

  return next v_nuevo;
  return;
exception
  when unique_violation then
    raise exception 'EMAIL_DUPLICADO';
end;
$$;

drop function if exists public.actualizar_voluntario_admin(uuid, text, text, text, boolean);

create or replace function public.actualizar_voluntario_admin(
  p_id uuid,
  p_nombre text default null,
  p_telefono text default null,
  p_rol text default null,
  p_activo boolean default null
)
returns setof public.voluntarios
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.voluntarios;
  v_actual public.voluntarios;
  v_nombre text;
  v_telefono text;
  v_rol text;
  v_activo boolean;
  v_actualizado public.voluntarios;
begin
  select * into v_admin from public.obtener_voluntario_actual() limit 1;
  if v_admin.id is null or v_admin.rol <> 'admin' then
    raise exception 'NO_AUTORIZADO_ADMIN';
  end if;

  select *
    into v_actual
    from public.voluntarios
   where id = p_id
   limit 1;

  if not found then
    raise exception 'VOLUNTARIO_NO_ENCONTRADO';
  end if;

  v_nombre := case
    when p_nombre is null then v_actual.nombre
    else trim(p_nombre)
  end;

  if v_nombre = '' then
    raise exception 'DATOS_INVALIDOS';
  end if;

  v_telefono := case
    when p_telefono is null then v_actual.telefono
    else nullif(trim(p_telefono), '')
  end;

  v_rol := case
    when p_rol is null then v_actual.rol
    else lower(trim(p_rol))
  end;

  if v_rol not in ('voluntario', 'admin') then
    raise exception 'ROL_INVALIDO';
  end if;

  v_activo := coalesce(p_activo, v_actual.activo);

  if p_id = v_admin.id and (not v_activo or v_rol <> 'admin') then
    raise exception 'AUTO_BLOQUEO_ADMIN';
  end if;

  update public.voluntarios
     set nombre = v_nombre,
         telefono = v_telefono,
         rol = v_rol,
         activo = v_activo,
         actualizado_en = now()
   where id = p_id
  returning * into v_actualizado;

  return next v_actualizado;
  return;
end;
$$;

drop function if exists public.puede_activar_voluntario(text);

create or replace function public.puede_activar_voluntario(
  p_email text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.voluntarios v
     where lower(trim(v.email)) = lower(trim(coalesce(p_email, '')))
       and v.activo = true
       and v.auth_user_id is null
  );
$$;

revoke all on function public.puede_activar_voluntario(text) from public;
grant execute on function public.puede_activar_voluntario(text) to anon, authenticated;

revoke all on function public.crear_reserva_segura(date, text, text, text, integer, boolean, uuid) from public, anon;
revoke all on function public.actualizar_reserva_admin(uuid, uuid, text) from public, anon;
revoke all on function public.cancelar_reserva_segura(uuid) from public, anon;
revoke all on function public.listar_voluntarios_admin() from public, anon;
revoke all on function public.crear_voluntario_admin(text, text, text, text) from public, anon;
revoke all on function public.actualizar_voluntario_admin(uuid, text, text, text, boolean) from public, anon;

grant execute on function public.crear_reserva_segura(date, text, text, text, integer, boolean, uuid)
  to authenticated;
grant execute on function public.actualizar_reserva_admin(uuid, uuid, text)
  to authenticated;
grant execute on function public.cancelar_reserva_segura(uuid)
  to authenticated;
grant execute on function public.listar_voluntarios_admin()
  to authenticated;
grant execute on function public.crear_voluntario_admin(text, text, text, text)
  to authenticated;
grant execute on function public.actualizar_voluntario_admin(uuid, text, text, text, boolean)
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
-- 4. Log idempotente de recordatorios por correo electronico
-- ============================================================================
create table if not exists public.envios_recordatorio (
  id uuid primary key default gen_random_uuid(),
  reserva_id uuid not null references public.reservas(id) on delete cascade,
  fecha date not null,
  jornada text not null check (jornada in ('AM', 'PM')),
  voluntario_id uuid null references public.voluntarios(id) on delete set null,
  email_destino text not null,
  remitente text not null default 'turnoperruno@gmail.com',
  estado text not null default 'enviado' check (estado in ('enviado', 'error')),
  detalle_error text null,
  enviado_en timestamptz not null default now()
);

create unique index if not exists idx_envios_recordatorio_reserva_enviado
  on public.envios_recordatorio (reserva_id, fecha, jornada)
  where estado = 'enviado';

create index if not exists idx_envios_recordatorio_fecha_jornada
  on public.envios_recordatorio (fecha, jornada);

alter table public.envios_recordatorio enable row level security;

revoke all on table public.envios_recordatorio from public, anon, authenticated;

-- ============================================================================
-- Ejemplo para registrar un voluntario desde Supabase:
-- 1) Crea el usuario en Authentication -> Users (con email y password).
-- 2) Ejecuta algo como:
-- insert into public.voluntarios (email, nombre, telefono, rol)
-- values ('elias@ejemplo.com', 'Elías Meza', '+56912345678', 'admin');
-- ============================================================================
