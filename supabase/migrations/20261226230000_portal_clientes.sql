-- Portal de clientes: usuarios ligados a una cuenta del CRM, solicitudes de
-- agenda y entrega del material crudo al cliente. Aditiva; RLS no cambia: estos
-- roles tampoco leen tablas directamente, todo pasa por el servidor.
begin;

-- 'cliente' = dueño de la cuenta; 'cliente_editor' = su editor, solo descarga.
alter table public.team_members
  add column account_id uuid references public.crm_accounts(id) on delete cascade;
alter table public.team_members drop constraint team_members_role_check;
alter table public.team_members add constraint team_members_role_check
  check (role in ('admin', 'camarografo', 'editor', 'finanzas', 'cliente', 'cliente_editor'));
alter table public.team_members add constraint team_members_account_check
  check ((role in ('cliente', 'cliente_editor')) = (account_id is not null));
create index team_members_account_idx on public.team_members (account_id);

alter table public.office_jobs
  -- Quién lo pidió desde el portal (null = lo creó el estudio).
  add column requested_by uuid references public.team_members(user_id) on delete set null,
  -- Editor del cliente al que este le pasó el material.
  add column client_editor_id uuid references public.team_members(user_id) on delete set null;
-- solicitado = pedido por el cliente, sin confirmar.
-- en_cliente = el material crudo se le entregó al cliente y él lo edita.
alter table public.office_jobs drop constraint office_jobs_status_check;
alter table public.office_jobs add constraint office_jobs_status_check
  check (status in ('solicitado', 'programado', 'en_edicion', 'en_cliente',
                    'en_revision', 'entregado', 'cancelado'));
create index office_jobs_account_idx on public.office_jobs (account_id);
create index office_jobs_client_editor_idx on public.office_jobs (client_editor_id);

commit;
