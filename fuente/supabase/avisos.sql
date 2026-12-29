-- Avisos con la app cerrada. Cada minuto, si hay celulares anotados, se llama a la función "avisos",
-- que mira qué está por empezar y manda la notificación. Se puede correr más de una vez.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Celulares anotados para recibir avisos, con su antelación elegida.
create table if not exists public.avisos_celulares (
  endpoint text primary key check (endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/'),
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  claves   jsonb not null, -- { p256dh, auth }
  config   jsonb not null, -- { activo, cita, tarea, rutina } (minutos; -1 = no avisar)
  zona     text not null default 'America/Argentina/Buenos_Aires',
  creado   timestamptz not null default now()
);
create index if not exists avisos_celulares_usuario on public.avisos_celulares (user_id);
alter table public.avisos_celulares enable row level security;
revoke all on public.avisos_celulares from anon;
grant select, insert, update, delete on public.avisos_celulares to authenticated;
drop policy if exists "dueño maneja sus celulares" on public.avisos_celulares;
create policy "dueño maneja sus celulares" on public.avisos_celulares
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Lo ya avisado, para no repetir. Solo lo usa el servidor.
create table if not exists public.avisos_enviados (
  endpoint text not null references public.avisos_celulares (endpoint) on delete cascade,
  clave    text not null,
  cuando   timestamptz not null default now(),
  primary key (endpoint, clave)
);
alter table public.avisos_enviados enable row level security;
revoke all on public.avisos_enviados from anon, authenticated;

-- Claves del envío (las crea la función la primera vez) y la contraseña con la que el reloj la llama. Solo servidor.
create table if not exists public.avisos_servidor (
  id int primary key default 1 check (id = 1),
  llave_reloj text not null default (gen_random_uuid()::text || gen_random_uuid()::text),
  vapid jsonb
);
alter table public.avisos_servidor enable row level security;
revoke all on public.avisos_servidor from anon, authenticated;
insert into public.avisos_servidor (id) values (1) on conflict do nothing;
grant select, insert, update, delete on public.avisos_celulares, public.avisos_enviados, public.avisos_servidor to service_role;

-- Lo que puede tener horario o es la "Sí o sí hoy", sin notas ni nada que la función no necesite.
create or replace function public.avisos_tareas(usuario uuid) returns setof jsonb
language sql stable set search_path = '' as $$
  select datos - 'notas' - 'hechaA' from public.registros
  where user_id = usuario and tabla = 'tareas'
    and (datos->>'estado' = 'rutina' or (datos->>'estado' = 'activa' and (datos->>'hora' is not null or datos->>'inicio' is not null or jsonb_typeof(datos->'siosi') = 'object')))
$$;
revoke all on function public.avisos_tareas(uuid) from public, anon, authenticated;
grant execute on function public.avisos_tareas(uuid) to service_role;
grant select on public.registros to service_role;

select cron.schedule('avisos-hoy', '* * * * *', $$
  select net.http_post(
    url := 'https://ulclegdqtromavbzoimw.supabase.co/functions/v1/avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reloj', s.llave_reloj),
    body := '{}'::jsonb, timeout_milliseconds := 20000)
  from public.avisos_servidor s where exists (select 1 from public.avisos_celulares)
$$);
select cron.schedule('avisos-hoy-limpieza', '17 5 * * *', $$
  delete from public.avisos_enviados where cuando < now() - interval '3 days';
  delete from cron.job_run_details where end_time < now() - interval '3 days';
$$);
