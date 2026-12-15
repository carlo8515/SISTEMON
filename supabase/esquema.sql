-- Esquema de la base de datos de SISTEMON (Supabase).
-- Cada tabla tiene seguridad por filas (RLS): cada usuario solo puede ver y cambiar lo suyo.

-- ---------- Perfiles ----------
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null default '' check (char_length(nombre) <= 60),
  creado timestamptz not null default now()
);
alter table public.perfiles enable row level security;
drop policy if exists "ver mi perfil" on public.perfiles;
create policy "ver mi perfil" on public.perfiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "editar mi perfil" on public.perfiles;
create policy "editar mi perfil" on public.perfiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- ---------- Actividad de la cuenta ----------
create table if not exists public.actividad (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (char_length(tipo) <= 100),
  ok boolean not null default true,
  dispositivo text check (char_length(dispositivo) <= 100),
  fecha timestamptz not null default now()
);
create index if not exists actividad_usuario_fecha on public.actividad (user_id, fecha desc);
alter table public.actividad enable row level security;
drop policy if exists "ver mi actividad" on public.actividad;
create policy "ver mi actividad" on public.actividad for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "registrar mi actividad" on public.actividad;
create policy "registrar mi actividad" on public.actividad for insert to authenticated with check ((select auth.uid()) = user_id);

-- ---------- Correos enviados ----------
create table if not exists public.correos_enviados (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  para text[] not null,
  cc text[] not null default '{}',
  asunto text not null check (char_length(asunto) <= 200),
  mensaje text not null check (char_length(mensaje) <= 20000),
  servicio text not null check (char_length(servicio) <= 30),
  fecha timestamptz not null default now()
);
create index if not exists correos_usuario_fecha on public.correos_enviados (user_id, fecha desc);
alter table public.correos_enviados enable row level security;
drop policy if exists "ver mis correos" on public.correos_enviados;
create policy "ver mis correos" on public.correos_enviados for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "guardar mis correos" on public.correos_enviados;
create policy "guardar mis correos" on public.correos_enviados for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "borrar mis correos" on public.correos_enviados;
create policy "borrar mis correos" on public.correos_enviados for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------- Borrador (uno por usuario) ----------
create table if not exists public.borradores (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  para text[] not null default '{}',
  cc text[] not null default '{}',
  asunto text not null default '' check (char_length(asunto) <= 200),
  mensaje text not null default '' check (char_length(mensaje) <= 20000),
  actualizado timestamptz not null default now()
);
alter table public.borradores enable row level security;
drop policy if exists "mi borrador" on public.borradores;
create policy "mi borrador" on public.borradores for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Acceso a las tablas solo para usuarios con sesión (nunca anónimos).
revoke all on public.perfiles, public.actividad, public.correos_enviados, public.borradores from anon;
grant select, update on public.perfiles to authenticated;
grant select, insert on public.actividad to authenticated;
grant select, insert, delete on public.correos_enviados to authenticated;
grant select, insert, update, delete on public.borradores to authenticated;

-- ---------- Al crear un usuario: perfil + primer evento ----------
create or replace function public.al_crear_usuario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles (id, nombre)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'nombre', ''), 60));
  insert into public.actividad (user_id, tipo) values (new.id, 'Cuenta creada');
  return new;
end;
$$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.al_crear_usuario();

-- ---------- Comprobar la contraseña actual (para acciones delicadas) ----------
create or replace function public.verificar_password(p text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users
    where id = auth.uid() and encrypted_password = extensions.crypt(p, encrypted_password)
  );
$$;
revoke execute on function public.verificar_password(text) from public, anon;
grant execute on function public.verificar_password(text) to authenticated;

-- ---------- Eliminar la propia cuenta (pide la contraseña) ----------
create or replace function public.eliminar_mi_cuenta(p text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.verificar_password(p) then
    return false;
  end if;
  delete from auth.users where id = auth.uid();
  return true;
end;
$$;
revoke execute on function public.eliminar_mi_cuenta(text) from public, anon;
grant execute on function public.eliminar_mi_cuenta(text) to authenticated;
