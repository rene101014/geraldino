-- Oficina virtual: equipo con roles, trabajos (camarógrafo -> editor -> cliente)
-- y permisos por rol. Hasta ahora TODO usuario autenticado era administrador;
-- desde aquí solo lo es quien tenga rol 'admin' en team_members.

begin;

-- 1. Equipo ------------------------------------------------------------------
create table public.team_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  whatsapp text,
  role text not null
    check (role in ('admin', 'camarografo', 'editor', 'finanzas')),
  active boolean not null default true,
  -- Último enlace de acceso enviado (freno a pedidos repetidos).
  last_link_at timestamptz,
  created_at timestamptz not null default now()
);

-- Las cuentas que ya existen son del estudio: conservan su acceso.
insert into public.team_members (user_id, name, email, role)
select id, 'René Geraldino', email, 'admin' from auth.users;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and role = 'admin' and active
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

-- 2. Cerrar las políticas "authenticated = todo" ------------------------------
do $$
declare p record;
begin
  for p in
    select tablename, policyname, cmd from pg_policies
    where schemaname = 'public' and roles = '{authenticated}'
  loop
    if p.cmd in ('ALL', 'UPDATE') then
      execute format('alter policy %I on public.%I using ((select public.is_admin())) with check ((select public.is_admin()))', p.policyname, p.tablename);
    elsif p.cmd = 'INSERT' then
      execute format('alter policy %I on public.%I with check ((select public.is_admin()))', p.policyname, p.tablename);
    else
      execute format('alter policy %I on public.%I using ((select public.is_admin()))', p.policyname, p.tablename);
    end if;
  end loop;
end $$;

-- El formulario de contacto también debe servir con una sesión abierta.
alter policy "anon_insert_lead" on public.contact_submissions to anon, authenticated;

alter policy "admin_insert_marketing_buckets" on storage.objects
  with check (bucket_id in ('portfolio', 'clients', 'site') and (select public.is_admin()));
alter policy "admin_update_marketing_buckets" on storage.objects
  using (bucket_id in ('portfolio', 'clients', 'site') and (select public.is_admin()));
alter policy "admin_delete_marketing_buckets" on storage.objects
  using (bucket_id in ('portfolio', 'clients', 'site') and (select public.is_admin()));
alter policy "admin_insert_mailing" on storage.objects
  with check (bucket_id = 'mailing' and (select public.is_admin()));
alter policy "admin_update_mailing" on storage.objects
  using (bucket_id = 'mailing' and (select public.is_admin()));
alter policy "admin_delete_mailing" on storage.objects
  using (bucket_id = 'mailing' and (select public.is_admin()));

-- 3. Trabajos de la oficina ---------------------------------------------------
create table public.office_jobs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  account_id uuid references public.crm_accounts(id) on delete set null,
  client_name text not null,
  client_email text,
  client_whatsapp text,
  shoot_date date not null,
  shoot_time text,
  location text,
  brief text,
  due_date date,
  camera_id uuid references public.team_members(user_id) on delete set null,
  editor_id uuid references public.team_members(user_id) on delete set null,
  -- true = René aprueba antes de que le llegue al cliente.
  requires_approval boolean not null default true,
  status text not null default 'programado'
    check (status in ('programado', 'en_edicion', 'en_revision', 'entregado', 'cancelado')),
  folder_id text,
  raw_folder_id text,
  refs_folder_id text,
  finals_folder_id text,
  -- URL del cliente: /entrega/<token>
  delivery_token text not null unique,
  delivered_at timestamptz,
  -- Último día en que se avisó de un atraso (un aviso por día como máximo).
  late_alert_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index office_jobs_camera_idx on public.office_jobs (camera_id, shoot_date);
create index office_jobs_editor_idx on public.office_jobs (editor_id, status);
create index office_jobs_status_idx on public.office_jobs (status, shoot_date);
create trigger trg_office_jobs_updated_at
  before update on public.office_jobs
  for each row execute function public.set_updated_at();

create table public.office_files (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.office_jobs(id) on delete cascade,
  kind text not null check (kind in ('raw', 'ref', 'final')),
  -- Archivo en Drive, o un enlace externo (solo referencias).
  drive_file_id text unique,
  url text,
  name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references public.team_members(user_id) on delete set null,
  created_at timestamptz not null default now(),
  check (drive_file_id is not null or url is not null)
);
create index office_files_job_idx on public.office_files (job_id, kind);

create table public.office_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.office_jobs(id) on delete cascade,
  actor_id uuid references public.team_members(user_id) on delete set null,
  message text not null,
  created_at timestamptz not null default now()
);
create index office_events_job_idx on public.office_events (job_id, created_at desc);

-- 4. RLS: solo admin. El equipo nunca lee estas tablas directamente: pasa por
-- el servidor, que comprueba a quién está asignado cada trabajo.
alter table public.team_members enable row level security;
alter table public.office_jobs enable row level security;
alter table public.office_files enable row level security;
alter table public.office_events enable row level security;

create policy "admin_full_team_members" on public.team_members
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin_full_office_jobs" on public.office_jobs
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin_full_office_files" on public.office_files
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin_full_office_events" on public.office_events
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.team_members, public.office_jobs, public.office_files,
  public.office_events from anon;
grant all on public.team_members, public.office_jobs, public.office_files,
  public.office_events to authenticated, service_role;

commit;
