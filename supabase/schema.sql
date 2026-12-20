-- =============================================================================
-- Kairo — Esquema Postgres + RLS + Storage para Supabase
-- Pega este script completo en el SQL Editor de tu proyecto Supabase y ejecútalo.
-- Es idempotente: puedes volver a correrlo sin romper tablas existentes.
-- =============================================================================

-- 1. Función helper para updated_at
create or replace function public.kairo_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 2. TABLAS DE DOMINIO (todas aisladas por user_id)
-- =============================================================================

-- profiles (1 fila por usuario)
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null default 'Atleta',
  fecha_inicio_ciclo text not null default to_char(current_date, 'YYYY-MM-DD'),
  peso numeric(6,2) not null default 75,
  estatura integer not null default 175,
  edad integer not null default 25,
  objetivo text not null default 'Recomposición corporal y disciplina diaria',
  estilo_moda text not null default 'Minimalismo urbano monocromático',
  paleta_colores jsonb not null default '["#09090B","#FAFAFA","#52525B","#1E293B","#A8A29E"]'::jsonb,
  meta_sueno_horas numeric(4,2) not null default 7.5,
  hora_dormir_obj text not null default '23:15',
  hora_despertar_obj text not null default '06:45',
  kcal_meta integer not null default 2400,
  prot_meta integer not null default 160,
  carb_meta integer not null default 240,
  grasa_meta integer not null default 75,
  presupuesto_mensual numeric(12,2) not null default 1200,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.kairo_set_updated_at();

-- schedule_blocks
create table if not exists public.schedule_blocks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  dia_semana integer not null check (dia_semana between 0 and 6),
  hora_inicio text not null,
  duracion_min integer not null check (duracion_min > 0),
  titulo text not null,
  categoria text not null check (categoria in ('gym','comida','sueno','habito','ocio','proyecto')),
  source text not null check (source in ('manual','nutrition_agent','gym_agent','sleep')),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_schedule_blocks_user_day
  on public.schedule_blocks (user_id, dia_semana, hora_inicio);

-- sleep_logs
create table if not exists public.sleep_logs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  fecha text not null,
  hora_dormir text not null,
  hora_despertar text not null,
  calidad integer not null check (calidad between 1 and 5),
  notas text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_sleep_logs_user_fecha
  on public.sleep_logs (user_id, fecha desc);

-- habit_logs
create table if not exists public.habit_logs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha text not null,
  skincare_am boolean not null default false,
  skincare_pm boolean not null default false,
  agua_ml integer not null default 0,
  agua_meta_ml integer not null default 3000,
  pasos integer not null default 0,
  pasos_meta integer not null default 10000,
  cardio_min integer not null default 0,
  notas text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, fecha)
);

-- workout_splits
create table if not exists public.workout_splits (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  nombre text not null,
  dia_sugerido text not null,
  ejercicios jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- exercise_logs
create table if not exists public.exercise_logs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  fecha text not null,
  ejercicio_id text not null,
  sets jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_exercise_logs_user_fecha
  on public.exercise_logs (user_id, fecha desc);
create index if not exists idx_exercise_logs_user_ejercicio
  on public.exercise_logs (user_id, ejercicio_id, fecha desc);

-- meal_plan_slots
create table if not exists public.meal_plan_slots (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  nombre text not null,
  hora_sugerida text not null,
  kcal_obj integer not null default 0,
  prot_obj integer not null default 0,
  carb_obj integer not null default 0,
  grasa_obj integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meal_plan_slots_user_hora
  on public.meal_plan_slots (user_id, hora_sugerida);

-- meal_logs (foto_path referencia opcionalmente a Supabase Storage en vez de base64)
create table if not exists public.meal_logs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  fecha text not null,
  slot_id text not null,
  descripcion text not null,
  gramos integer not null default 0,
  kcal integer not null default 0,
  prot integer not null default 0,
  carb integer not null default 0,
  grasa integer not null default 0,
  origen text not null check (origen in ('foto','texto','manual')),
  foto_path text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meal_logs_user_fecha
  on public.meal_logs (user_id, fecha);

-- wardrobe_items (foto_path apunta al bucket privado `kairo-media`, sin base64 en Postgres)
create table if not exists public.wardrobe_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  nombre text not null,
  tipo text not null,
  color text not null,
  corte text not null,
  ocasion text not null,
  notas_estilo text not null default '',
  foto_path text not null default '',
  fecha_guardado text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_wardrobe_items_user_fecha
  on public.wardrobe_items (user_id, fecha_guardado desc);

-- finance_tx
create table if not exists public.finance_tx (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  fecha text not null,
  tipo text not null check (tipo in ('ingreso','gasto')),
  monto numeric(12,2) not null check (monto >= 0),
  categoria text not null,
  nota text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_finance_tx_user_fecha
  on public.finance_tx (user_id, fecha desc);

-- =============================================================================
-- 3. ROW LEVEL SECURITY (RLS) — auth.uid() = user_id en todas las tablas
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.schedule_blocks enable row level security;
alter table public.sleep_logs enable row level security;
alter table public.habit_logs enable row level security;
alter table public.workout_splits enable row level security;
alter table public.exercise_logs enable row level security;
alter table public.meal_plan_slots enable row level security;
alter table public.meal_logs enable row level security;
alter table public.wardrobe_items enable row level security;
alter table public.finance_tx enable row level security;

-- Helper idempotente para recrear políticas CRUD
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'schedule_blocks',
    'sleep_logs',
    'habit_logs',
    'workout_splits',
    'exercise_logs',
    'meal_plan_slots',
    'meal_logs',
    'wardrobe_items',
    'finance_tx'
  ] loop
    execute format('drop policy if exists "%s_select_own" on public.%I', tbl, tbl);
    execute format('drop policy if exists "%s_insert_own" on public.%I', tbl, tbl);
    execute format('drop policy if exists "%s_update_own" on public.%I', tbl, tbl);
    execute format('drop policy if exists "%s_delete_own" on public.%I', tbl, tbl);

    execute format(
      'create policy "%s_select_own" on public.%I for select using (auth.uid() = user_id)',
      tbl, tbl
    );
    execute format(
      'create policy "%s_insert_own" on public.%I for insert with check (auth.uid() = user_id)',
      tbl, tbl
    );
    execute format(
      'create policy "%s_update_own" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      tbl, tbl
    );
    execute format(
      'create policy "%s_delete_own" on public.%I for delete using (auth.uid() = user_id)',
      tbl, tbl
    );
  end loop;
end $$;

-- =============================================================================
-- 4. SUPABASE STORAGE — Bucket privado para prendas y fotos de comidas
--    Estructura de rutas: {auth.uid()}/wardrobe/{id}.jpg y {auth.uid()}/meals/{id}.jpg
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('kairo-media', 'kairo-media', false)
on conflict (id) do nothing;

drop policy if exists "kairo_media_select_own" on storage.objects;
drop policy if exists "kairo_media_insert_own" on storage.objects;
drop policy if exists "kairo_media_update_own" on storage.objects;
drop policy if exists "kairo_media_delete_own" on storage.objects;

create policy "kairo_media_select_own"
  on storage.objects for select
  using (bucket_id = 'kairo-media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "kairo_media_insert_own"
  on storage.objects for insert
  with check (bucket_id = 'kairo-media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "kairo_media_update_own"
  on storage.objects for update
  using (bucket_id = 'kairo-media' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'kairo-media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "kairo_media_delete_own"
  on storage.objects for delete
  using (bucket_id = 'kairo-media' and auth.uid()::text = (storage.foldername(name))[1]);
