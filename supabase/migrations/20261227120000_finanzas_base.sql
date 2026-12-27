-- Finanzas, parte 1: datos fiscales del cliente, catálogo de cuentas y lista de
-- precios. Aditiva: no cambia nada de lo que ya existe.
begin;

create function public.is_finance() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and role in ('admin', 'finanzas') and active
  );
$$;
revoke all on function public.is_finance() from public;
grant execute on function public.is_finance() to authenticated, service_role;

-- 1. Datos fiscales -----------------------------------------------------------
alter table public.crm_accounts
  add column legal_name text,
  -- Extranjero: su identificación no es RNC ni cédula.
  add column is_foreign boolean not null default false,
  add column manager_name text,
  add column manager_id text,
  add column manager_phone text,
  add column manager_email text,
  -- Días de crédito. 0 = al contado.
  add column credit_days integer not null default 0 check (credit_days between 0 and 365);

-- 2. Catálogo de cuentas ------------------------------------------------------
create table public.ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  -- El primer dígito dice el grupo: 1 activo, 2 pasivo, 3 capital, 4 ingreso,
  -- 5 costo, 6 gasto.
  code text not null unique check (code ~ '^[1-6][0-9]{3,7}$'),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_ledger_accounts_updated_at
  before update on public.ledger_accounts
  for each row execute function public.set_updated_at();

insert into public.ledger_accounts (code, name) values
  ('1101', 'Caja'),
  ('1102', 'Banco en pesos'),
  ('1103', 'Banco en dólares'),
  ('1104', 'Cuentas por cobrar a clientes'),
  ('1105', 'ITBIS adelantado en compras'),
  ('1106', 'ITBIS retenido por clientes'),
  ('1107', 'Anticipos y retenciones de ISR a favor'),
  ('1108', 'Anticipos a suplidores'),
  ('1201', 'Equipos de grabación'),
  ('1202', 'Equipos de computación'),
  ('1203', 'Mobiliario'),
  ('1209', 'Depreciación acumulada'),
  ('2101', 'Cuentas por pagar a suplidores'),
  ('2102', 'ITBIS por pagar'),
  ('2103', 'Retenciones de ISR por pagar'),
  ('2104', 'Retenciones de ITBIS por pagar'),
  ('2105', 'Sueldos por pagar'),
  ('2106', 'TSS e INFOTEP por pagar'),
  ('2107', 'ISR por pagar'),
  ('2108', 'Anticipos de clientes'),
  ('2109', 'Cuentas por pagar a socios'),
  ('2201', 'Préstamos'),
  ('3101', 'Capital social'),
  ('3102', 'Reserva legal'),
  ('3103', 'Resultados acumulados'),
  ('3104', 'Resultado del ejercicio'),
  ('4101', 'Producción de video'),
  ('4102', 'Fotografía'),
  ('4103', 'Edición y postproducción'),
  ('4104', 'Alquiler de equipos a clientes'),
  ('4105', 'Otros servicios'),
  ('4109', 'Descuentos y devoluciones'),
  ('4201', 'Ganancia por cambio de moneda'),
  ('5101', 'Camarógrafos y colaboradores'),
  ('5102', 'Editores'),
  ('5103', 'Alquiler de equipos y locaciones'),
  ('5104', 'Transporte y comida de producción'),
  ('5105', 'Música y licencias'),
  ('6101', 'Sueldos'),
  ('6102', 'TSS e INFOTEP'),
  ('6103', 'Alquiler de oficina'),
  ('6104', 'Luz, agua, internet y teléfono'),
  ('6105', 'Programas y suscripciones'),
  ('6106', 'Publicidad'),
  ('6107', 'Combustible y transporte'),
  ('6108', 'Mantenimiento de equipos'),
  ('6109', 'Honorarios profesionales'),
  ('6110', 'Comisiones bancarias'),
  ('6111', 'Depreciación'),
  ('6112', 'Impuestos y tasas'),
  ('6113', 'Otros gastos'),
  ('6201', 'Pérdida por cambio de moneda');

-- 3. Servicios que se facturan ------------------------------------------------
-- Aparte de public.services, que es lo que se muestra en la web.
create table public.billing_services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- null = sin precio fijo en esa moneda: se escribe al facturar.
  price_dop numeric(12, 2) check (price_dop >= 0),
  price_usd numeric(12, 2) check (price_usd >= 0),
  taxable boolean not null default true,
  ledger_account_id uuid not null references public.ledger_accounts(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_billing_services_updated_at
  before update on public.billing_services
  for each row execute function public.set_updated_at();

-- Precio especial de un cliente. null = usa el estándar en esa moneda.
create table public.client_prices (
  account_id uuid not null references public.crm_accounts(id) on delete cascade,
  service_id uuid not null references public.billing_services(id) on delete cascade,
  price_dop numeric(12, 2) check (price_dop >= 0),
  price_usd numeric(12, 2) check (price_usd >= 0),
  primary key (account_id, service_id),
  check (price_dop is not null or price_usd is not null)
);
create index client_prices_service_idx on public.client_prices (service_id);

-- 4. Permisos -----------------------------------------------------------------
-- Finanzas ve y edita clientes (sin borrarlos) y solo lee cotizaciones.
create policy "finance_read_accounts" on public.crm_accounts
  for select to authenticated using ((select public.is_finance()));
create policy "finance_insert_accounts" on public.crm_accounts
  for insert to authenticated with check ((select public.is_finance()));
create policy "finance_update_accounts" on public.crm_accounts
  for update to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));
create policy "finance_read_quotes" on public.crm_quotes
  for select to authenticated using ((select public.is_finance()));
create policy "finance_read_quote_items" on public.crm_quote_items
  for select to authenticated using ((select public.is_finance()));

alter table public.ledger_accounts enable row level security;
alter table public.billing_services enable row level security;
alter table public.client_prices enable row level security;

create policy "finance_full_ledger_accounts" on public.ledger_accounts
  for all to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));
create policy "finance_full_billing_services" on public.billing_services
  for all to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));
create policy "finance_full_client_prices" on public.client_prices
  for all to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));

revoke all on public.ledger_accounts, public.billing_services, public.client_prices from anon;
grant all on public.ledger_accounts, public.billing_services, public.client_prices
  to authenticated, service_role;

commit;
