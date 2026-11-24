-- Esquema e idempotencia para Agenda Perritos Comunitarios (Argos y Mosqueteros)
-- Ejecutar en Supabase SQL Editor.

create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  jornada text not null check (jornada in ('AM', 'PM')),
  grupo text not null default 'ambos' check (grupo in ('argos', 'mosqueteros', 'ambos')),
  nombre_voluntario text not null check (char_length(trim(nombre_voluntario)) > 0),
  nota text null,
  cupos integer not null default 1 check (cupos in (1, 2)),
  estado text not null default 'confirmada' check (estado in ('confirmada', 'cancelada')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Si la tabla ya existia antes de agregar grupos/zonas:
alter table public.reservas
  add column if not exists grupo text not null default 'ambos';

alter table public.reservas
  drop constraint if exists reservas_grupo_check;

alter table public.reservas
  add constraint reservas_grupo_check check (grupo in ('argos', 'mosqueteros', 'ambos'));

alter table public.reservas
  add column if not exists actualizado_en timestamptz not null default now();

create index if not exists idx_reservas_fecha_jornada_estado
  on public.reservas (fecha, jornada, estado);

-- Habilitar RLS: lectura publica de reservas confirmadas; escrituras solo via RPC
alter table public.reservas enable row level security;

drop policy if exists "Lectura publica de reservas confirmadas" on public.reservas;
create policy "Lectura publica de reservas confirmadas"
  on public.reservas
  for select
  to anon, authenticated
  using (estado = 'confirmada');

-- Limpiar posibles versiones anteriores antes de recrear funciones
drop function if exists public.crear_reserva_segura(date, text, text, text, integer, boolean);
drop function if exists public.crear_reserva_segura(date, text, text, text, integer, boolean, text);

create or replace function public.crear_reserva_segura(
  p_fecha date,
  p_jornada text,
  p_nombre text,
  p_nota text default null,
  p_max_cupos integer default 2,
  p_bloquear_jornada boolean default false,
  p_grupo text default 'ambos'
)
returns public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_cupos constant integer := 2;
  v_cupos_actuales integer;
  v_cupos_solicitados integer;
  v_reserva public.reservas;
begin
  if p_jornada not in ('AM', 'PM') then
    raise exception 'JORNADA_INVALIDA';
  end if;

  if p_grupo not in ('argos', 'mosqueteros', 'ambos') then
    raise exception 'GRUPO_INVALIDO';
  end if;

  if p_nombre is null or char_length(trim(p_nombre)) = 0 then
    raise exception 'NOMBRE_REQUERIDO';
  end if;

  -- Serializa reservas simultaneas para la misma fecha y jornada
  perform pg_advisory_xact_lock(hashtext(p_fecha::text || '|' || p_jornada));

  select coalesce(sum(cupos), 0)
    into v_cupos_actuales
    from public.reservas
   where fecha = p_fecha
     and jornada = p_jornada
     and estado = 'confirmada';

  if p_bloquear_jornada then
    if v_cupos_actuales >= v_max_cupos then
      raise exception 'SIN_CUPOS';
    end if;
    v_cupos_solicitados := v_max_cupos - v_cupos_actuales;
  else
    v_cupos_solicitados := 1;
    if v_cupos_actuales + v_cupos_solicitados > v_max_cupos then
      raise exception 'SIN_CUPOS';
    end if;
  end if;

  insert into public.reservas (
    fecha,
    jornada,
    grupo,
    nombre_voluntario,
    nota,
    cupos,
    estado
  )
  values (
    p_fecha,
    p_jornada,
    p_grupo,
    trim(p_nombre),
    nullif(trim(coalesce(p_nota, '')), ''),
    v_cupos_solicitados,
    'confirmada'
  )
  returning * into v_reserva;

  return v_reserva;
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
begin
  update public.reservas
     set estado = 'cancelada',
         actualizado_en = now()
   where id = p_id
     and estado = 'confirmada';

  return found;
end;
$$;

grant execute on function public.crear_reserva_segura(date, text, text, text, integer, boolean, text)
  to anon, authenticated;
grant execute on function public.cancelar_reserva_segura(uuid)
  to anon, authenticated;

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
