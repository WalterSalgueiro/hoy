-- Esquema de la app de tareas en Supabase.
-- Una sola tabla genérica: cada registro local (tarea, sesión, imagen) se guarda como JSON,
-- con su tabla de origen, su id y la marca "actualizada" para mezclar por registro.

create table if not exists public.registros (
  user_id     uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  tabla       text   not null,
  id          text   not null,
  datos       jsonb  not null,
  actualizada bigint not null default 0,
  primary key (user_id, tabla, id)
);

-- Para pedir solo lo que cambió desde la última sincronización.
create index if not exists registros_cambios on public.registros (user_id, actualizada);

alter table public.registros enable row level security;

grant select, insert, update, delete on public.registros to authenticated;
revoke all on public.registros from anon;

drop policy if exists "dueño lee" on public.registros;
drop policy if exists "dueño agrega" on public.registros;
drop policy if exists "dueño cambia" on public.registros;
drop policy if exists "dueño borra" on public.registros;

create policy "dueño lee" on public.registros
  for select to authenticated using (user_id = (select auth.uid()));
create policy "dueño agrega" on public.registros
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "dueño cambia" on public.registros
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dueño borra" on public.registros
  for delete to authenticated using (user_id = (select auth.uid()));

-- Imágenes: bucket privado; cada usuario solo usa su carpeta (<user_id>/<archivo>).
insert into storage.buckets (id, name, public)
values ('imagenes', 'imagenes', false)
on conflict (id) do nothing;

drop policy if exists "imagenes dueño lee" on storage.objects;
drop policy if exists "imagenes dueño sube" on storage.objects;
drop policy if exists "imagenes dueño cambia" on storage.objects;
drop policy if exists "imagenes dueño borra" on storage.objects;

create policy "imagenes dueño lee" on storage.objects
  for select to authenticated
  using (bucket_id = 'imagenes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "imagenes dueño sube" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'imagenes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "imagenes dueño cambia" on storage.objects
  for update to authenticated
  using (bucket_id = 'imagenes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "imagenes dueño borra" on storage.objects
  for delete to authenticated
  using (bucket_id = 'imagenes' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Marca de servidor para traer solo lo que cambió, y protección "gana lo más reciente":
-- si llega una versión más vieja que la guardada, se ignora.
alter table public.registros add column if not exists modificado timestamptz not null default now();
create index if not exists registros_modificado on public.registros (user_id, modificado);

create or replace function public.registros_al_guardar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.actualizada < old.actualizada then
    return null;
  end if;
  new.modificado := now();
  return new;
end $$;

drop trigger if exists registros_al_guardar on public.registros;
create trigger registros_al_guardar before insert or update on public.registros
  for each row execute function public.registros_al_guardar();
