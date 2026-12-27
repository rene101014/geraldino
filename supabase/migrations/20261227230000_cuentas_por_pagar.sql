-- Finanzas, parte 3: suplidores, gastos, pagos con retenciones y movimientos
-- manuales. Mismo principio que las facturas: gasto, saldo y asiento cambian
-- juntos, y lo registrado no se edita: se anula.
begin;

insert into public.ledger_accounts (code, name) values ('2110', 'Tarjeta de crédito por pagar')
on conflict (code) do nothing;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- 'persona' = persona física: a esa se le retiene.
  kind text not null check (kind in ('empresa', 'persona', 'exterior')),
  tax_id text,
  phone text,
  email text,
  address text,
  -- Banco y número de cuenta para pagarle.
  bank_info text,
  credit_days integer not null default 0 check (credit_days between 0 and 365),
  -- Cuenta que se propone al registrarle un gasto.
  ledger_account_id uuid references public.ledger_accounts(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index suppliers_tax_id_idx on public.suppliers (tax_id) where kind <> 'exterior';
create trigger trg_suppliers_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  supplier_id uuid not null references public.suppliers(id),
  -- Como estaban al registrar.
  supplier_name text not null,
  supplier_tax_id text,
  description text not null,
  -- Comprobante del suplidor. Sin él, el gasto no va al 606.
  ncf text,
  -- "Tipo de bienes y servicios comprados" del 606.
  dgii_type text not null check (dgii_type in ('01','02','03','04','05','06','07','08','09','10','11')),
  ledger_account_id uuid not null references public.ledger_accounts(id),
  issue_date date not null,
  due_date date not null,
  currency text not null check (currency in ('DOP', 'USD')),
  exchange_rate numeric(7, 4) not null check (exchange_rate > 0),
  services_amount numeric(12, 2) not null check (services_amount >= 0),
  goods_amount numeric(12, 2) not null check (goods_amount >= 0),
  tax_amount numeric(12, 2) not null check (tax_amount >= 0),
  -- true = el ITBIS se descuenta del que cobramos; false = es parte del costo.
  tax_creditable boolean not null,
  selective_tax numeric(12, 2) not null default 0 check (selective_tax >= 0),
  other_taxes numeric(12, 2) not null default 0 check (other_taxes >= 0),
  tip numeric(12, 2) not null default 0 check (tip >= 0),
  total numeric(12, 2) not null check (total > 0),
  balance numeric(12, 2) not null,
  balance_dop numeric(14, 2) not null,
  -- Nota de crédito que nos dio el suplidor.
  modifies_id uuid references public.expenses(id),
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (currency = 'USD' or exchange_rate = 1)
);
create unique index expenses_ncf_idx on public.expenses (supplier_id, ncf) where voided_at is null;
create index expenses_date_idx on public.expenses (issue_date desc);
create index expenses_modifies_idx on public.expenses (modifies_id);
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

create table public.expense_payments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id),
  paid_on date not null,
  -- En la moneda del gasto.
  amount numeric(12, 2) not null check (amount >= 0),
  withheld_isr numeric(12, 2) not null default 0 check (withheld_isr >= 0),
  withheld_itbis numeric(12, 2) not null default 0 check (withheld_itbis >= 0),
  -- "Tipo de retención en ISR" del 606: 1 alquileres, 2 honorarios, 3 otras rentas.
  isr_type text check (isr_type in ('1', '2', '3')),
  -- "Forma de pago" del 606: 1 efectivo, 2 transferencia o cheque, 3 tarjeta.
  method text not null check (method in ('1', '2', '3')),
  exchange_rate numeric(7, 4) not null check (exchange_rate > 0),
  applied_dop numeric(14, 2) not null,
  source_account_id uuid not null references public.ledger_accounts(id),
  reference text,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((withheld_isr > 0) = (isr_type is not null))
);
create index expense_payments_expense_idx on public.expense_payments (expense_id);
create index expense_payments_date_idx on public.expense_payments (paid_on);

alter table public.journal_entries
  add column expense_id uuid references public.expenses(id),
  add column expense_payment_id uuid references public.expense_payments(id);

-- Funciones -------------------------------------------------------------------

-- Igual que fin_post, para gastos.
create function public.fin_post_expense(p_date date, p_memo text, p_expense uuid, p_payment uuid, p_lines jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_mark uuid := gen_random_uuid();
begin
  -- fin_post no devuelve el asiento: se reconoce por una marca y se limpia.
  perform public.fin_post(p_date, v_mark::text, null, null, p_lines);
  update public.journal_entries
  set memo = p_memo, expense_id = p_expense, expense_payment_id = p_payment
  where memo = v_mark::text;
end $$;

create function public.fin_ncf(p_ncf text) returns text
language sql immutable set search_path = ''
as $$ select nullif(upper(regexp_replace(coalesce(p_ncf, ''), '\s', '', 'g')), '') $$;

create function public.fin_expense_number() returns text
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('fin_number_GAS'));
  return (select 'GAS-' || lpad((coalesce(max(split_part(number, '-', 2)::integer), 0) + 1)::text, 6, '0')
          from public.expenses);
end $$;

create function public.pay_expense(p_expense uuid, p jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  e public.expenses; v_id uuid; v_source public.ledger_accounts;
  v_date date := (p->>'paid_on')::date;
  v_amount numeric := round((p->>'amount')::numeric, 2);
  v_isr numeric := round((p->>'withheld_isr')::numeric, 2);
  v_itbis numeric := round((p->>'withheld_itbis')::numeric, 2);
  v_rate numeric; v_settled numeric; v_applied numeric;
  v_cash_dop numeric; v_isr_dop numeric; v_itbis_dop numeric; v_diff numeric;
  v_prev_isr numeric; v_prev_itbis numeric;
begin
  perform public.fin_check();
  select * into e from public.expenses where id = p_expense for update;
  if not found or e.voided_at is not null or e.modifies_id is not null then raise exception 'Este gasto no se puede pagar.'; end if;
  select * into v_source from public.ledger_accounts
  where code = p->>'source_code' and code in ('1101', '1102', '1103', '2110', '2109');
  if not found then raise exception 'Elige de dónde salió el dinero.'; end if;

  v_settled := v_amount + v_isr + v_itbis;
  if least(v_amount, v_isr, v_itbis) < 0 or v_settled <= 0 then raise exception 'Escribe el monto pagado.'; end if;
  if v_settled > e.balance then
    raise exception 'El pago y lo retenido pasan de lo que se debe (%).', to_char(e.balance, 'FM999,999,999,990.00');
  end if;
  if v_date < e.issue_date or v_date > public.fin_today() then
    raise exception 'La fecha del pago va entre la del gasto y hoy.';
  end if;
  select coalesce(sum(withheld_isr), 0), coalesce(sum(withheld_itbis), 0) into v_prev_isr, v_prev_itbis
  from public.expense_payments where expense_id = e.id and voided_at is null;
  if v_itbis > 0 and v_prev_itbis + v_itbis > e.tax_amount then raise exception 'No se puede retener más ITBIS del que trae la factura.'; end if;
  if v_isr > 0 and v_prev_isr + v_isr > e.services_amount + e.goods_amount then raise exception 'El ISR retenido pasa del monto de la factura.'; end if;
  if v_isr > 0 and p->>'isr_type' is null then raise exception 'Elige por qué se retiene ISR.'; end if;

  v_rate := case when e.currency = 'USD' then (p->>'exchange_rate')::numeric else 1 end;
  if e.currency = 'USD' and coalesce(v_rate, 0) <= 1 then raise exception 'Pon la tasa del dólar.'; end if;

  v_applied := case when v_settled = e.balance then e.balance_dop else round(v_settled * e.exchange_rate, 2) end;
  v_cash_dop := round(v_amount * v_rate, 2);
  v_isr_dop := round(v_isr * v_rate, 2);
  v_itbis_dop := round(v_itbis * v_rate, 2);
  -- Positivo: el dólar subió y costó más pesos.
  v_diff := v_cash_dop + v_isr_dop + v_itbis_dop - v_applied;

  insert into public.expense_payments
    (expense_id, paid_on, amount, withheld_isr, withheld_itbis, isr_type, method, exchange_rate, applied_dop, source_account_id, reference)
  values (e.id, v_date, v_amount, v_isr, v_itbis, case when v_isr > 0 then p->>'isr_type' end,
    case v_source.code when '1101' then '1' when '2110' then '3' else '2' end,
    v_rate, v_applied, v_source.id, nullif(trim(p->>'reference'), ''))
  returning id into v_id;
  update public.expenses set balance = balance - v_settled, balance_dop = balance_dop - v_applied where id = e.id;
  perform public.fin_post_expense(v_date, 'Pago de ' || e.number || ', ' || e.supplier_name, e.id, v_id,
    jsonb_build_array(
      jsonb_build_array('2101', v_applied, 0),
      jsonb_build_array('6201', greatest(v_diff, 0), 0),
      jsonb_build_array('4201', 0, greatest(-v_diff, 0)),
      jsonb_build_array(v_source.code, 0, v_cash_dop),
      jsonb_build_array('2103', 0, v_isr_dop),
      jsonb_build_array('2104', 0, v_itbis_dop)));
end $$;

-- Registra un gasto y, si ya se pagó, su pago: los dos o ninguno.
create function public.add_expense(p jsonb, p_payment jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  s public.suppliers; a public.ledger_accounts; v_id uuid; v_number text;
  v_ncf text := public.fin_ncf(p->>'ncf');
  v_date date := (p->>'issue_date')::date;
  v_services numeric := round((p->>'services_amount')::numeric, 2);
  v_goods numeric := round((p->>'goods_amount')::numeric, 2);
  v_tax numeric := round((p->>'tax_amount')::numeric, 2);
  v_selective numeric := round((p->>'selective_tax')::numeric, 2);
  v_other numeric := round((p->>'other_taxes')::numeric, 2);
  v_tip numeric := round((p->>'tip')::numeric, 2);
  v_creditable boolean := (p->>'tax_creditable')::boolean and round((p->>'tax_amount')::numeric, 2) > 0;
  v_rate numeric; v_total numeric; v_total_dop numeric; v_tax_dop numeric;
begin
  perform public.fin_check();
  select * into s from public.suppliers where id = (p->>'supplier_id')::uuid;
  if not found then raise exception 'Elige el suplidor.'; end if;
  select * into a from public.ledger_accounts where id = (p->>'ledger_account_id')::uuid and code ~ '^(12|5|6)';
  if not found then raise exception 'Elige la cuenta del gasto.'; end if;
  if v_date > public.fin_today() then raise exception 'La fecha del gasto no puede ser futura.'; end if;
  v_rate := case when p->>'currency' = 'USD' then (p->>'exchange_rate')::numeric else 1 end;
  if p->>'currency' = 'USD' and coalesce(v_rate, 0) <= 1 then raise exception 'Pon la tasa del dólar.'; end if;

  if v_ncf ~ '^(E32|B02)' then
    raise exception 'Una factura de consumo no sirve para impuestos. Pídele al suplidor una de crédito fiscal, o deja el comprobante vacío.';
  elsif v_ncf ~ '^(E34|B04)' then
    raise exception 'Esa es una nota de crédito. Regístrala desde el gasto que corrige.';
  elsif v_ncf !~ '^(E(31|33|41|43|44|45|46|47)[0-9]{10}|B(01|03|11|13|14|15|16|17)[0-9]{8})$' then
    raise exception 'Ese comprobante no es válido. Empieza con E y lleva 13 caracteres, o con B y lleva 11.';
  end if;
  if v_ncf is not null and s.kind <> 'exterior' and s.tax_id is null then
    raise exception 'Para usar el comprobante hace falta el RNC o la cédula del suplidor. Ponlo en su ficha.';
  end if;
  if exists (select 1 from public.expenses where supplier_id = s.id and ncf = v_ncf and voided_at is null) then
    raise exception 'Ese comprobante de % ya está registrado.', s.name;
  end if;
  if v_services + v_goods <= 0 then raise exception 'Escribe el monto sin impuestos.'; end if;
  if v_tax > (v_services + v_goods) * 0.18 + 1 then raise exception 'El ITBIS pasa del 18%% del monto.'; end if;
  if v_creditable and (v_ncf is null or v_ncf !~ '^(E(31|33|41|45)|B(01|03|11|15))') then
    raise exception 'Sin un comprobante de crédito fiscal, el ITBIS no se puede descontar. Quita esa marca.';
  end if;

  v_total := v_services + v_goods + v_tax + v_selective + v_other + v_tip;
  v_total_dop := round(v_total * v_rate, 2);
  v_tax_dop := case when v_creditable then round(v_tax * v_rate, 2) else 0 end;
  v_number := public.fin_expense_number();
  insert into public.expenses
    (number, supplier_id, supplier_name, supplier_tax_id, description, ncf, dgii_type, ledger_account_id, issue_date, due_date,
     currency, exchange_rate, services_amount, goods_amount, tax_amount, tax_creditable, selective_tax, other_taxes, tip,
     total, balance, balance_dop)
  values (v_number, s.id, s.name, s.tax_id, trim(p->>'description'), v_ncf, p->>'dgii_type', a.id, v_date,
     v_date + (p->>'credit_days')::integer, p->>'currency', v_rate, v_services, v_goods, v_tax, v_creditable,
     v_selective, v_other, v_tip, v_total, v_total, v_total_dop)
  returning id into v_id;
  perform public.fin_post_expense(v_date, 'Gasto ' || v_number || ', ' || s.name, v_id, null,
    jsonb_build_array(
      jsonb_build_array(a.code, v_total_dop - v_tax_dop, 0),
      jsonb_build_array('1105', v_tax_dop, 0),
      jsonb_build_array('2101', 0, v_total_dop)));
  if p_payment is not null then perform public.pay_expense(v_id, p_payment); end if;
  return v_id;
end $$;

-- Nota de crédito que nos dio el suplidor.
create function public.credit_expense(p_expense uuid, p_ncf text, p_date date, p_net numeric, p_tax numeric) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  e public.expenses; v_code text; v_id uuid; v_number text; v_ncf text := public.fin_ncf(p_ncf);
  v_net numeric := round(p_net, 2); v_tax numeric := round(p_tax, 2); v_total numeric := round(p_net, 2) + round(p_tax, 2);
  v_net_left numeric; v_tax_left numeric; v_services numeric; v_dop numeric; v_tax_dop numeric;
begin
  perform public.fin_check();
  select * into e from public.expenses where id = p_expense for update;
  if not found or e.voided_at is not null or e.modifies_id is not null then raise exception 'Este gasto no admite notas de crédito.'; end if;
  if v_ncf is null or v_ncf !~ '^(E34[0-9]{10}|B04[0-9]{8})$' then raise exception 'El comprobante de una nota de crédito empieza con E34 o B04.'; end if;
  if exists (select 1 from public.expenses where supplier_id = e.supplier_id and ncf = v_ncf and voided_at is null) then
    raise exception 'Esa nota de crédito ya está registrada.';
  end if;
  if p_date < e.issue_date or p_date > public.fin_today() then raise exception 'La fecha va entre la del gasto y hoy.'; end if;
  select e.services_amount + e.goods_amount - coalesce(sum(services_amount + goods_amount), 0), e.tax_amount - coalesce(sum(tax_amount), 0)
  into v_net_left, v_tax_left from public.expenses where modifies_id = e.id and voided_at is null;
  if v_net <= 0 or v_net > v_net_left or v_tax < 0 or v_tax > v_tax_left then
    raise exception 'La nota no puede pasar de % más % de ITBIS.', to_char(v_net_left, 'FM999,999,999,990.00'), to_char(v_tax_left, 'FM999,999,999,990.00');
  end if;
  v_services := round(v_net * e.services_amount / (e.services_amount + e.goods_amount), 2);
  v_dop := case when v_total = e.balance then e.balance_dop else round(v_total * e.exchange_rate, 2) end;
  v_tax_dop := case when e.tax_creditable then round(v_tax * e.exchange_rate, 2) else 0 end;
  select code into v_code from public.ledger_accounts where id = e.ledger_account_id;

  v_number := public.fin_expense_number();
  insert into public.expenses
    (number, supplier_id, supplier_name, supplier_tax_id, description, ncf, dgii_type, ledger_account_id, issue_date, due_date,
     currency, exchange_rate, services_amount, goods_amount, tax_amount, tax_creditable, total, balance, balance_dop, modifies_id)
  values (v_number, e.supplier_id, e.supplier_name, e.supplier_tax_id, 'Nota de crédito a ' || e.number, v_ncf, e.dgii_type,
     e.ledger_account_id, p_date, p_date, e.currency, e.exchange_rate, v_services, v_net - v_services, v_tax, e.tax_creditable,
     v_total, 0, 0, e.id)
  returning id into v_id;
  update public.expenses set balance = balance - v_total, balance_dop = balance_dop - v_dop where id = e.id;
  perform public.fin_post_expense(p_date, 'Nota de crédito ' || v_number || ' a ' || e.number || ', ' || e.supplier_name, v_id, null,
    jsonb_build_array(
      jsonb_build_array('2101', v_dop, 0),
      jsonb_build_array(v_code, 0, v_dop - v_tax_dop),
      jsonb_build_array('1105', 0, v_tax_dop)));
  return v_id;
end $$;

create function public.void_expense_payment(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare pay public.expense_payments; e public.expenses; v_lines jsonb;
begin
  perform public.fin_check();
  select * into e from public.expenses
  where id = (select expense_id from public.expense_payments where id = p_id) for update;
  select * into pay from public.expense_payments where id = p_id for update;
  if not found or pay.voided_at is not null then raise exception 'Ese pago ya está anulado.'; end if;
  select jsonb_agg(jsonb_build_array(a.code, l.credit, l.debit)) into v_lines
  from public.journal_entries j
  join public.journal_lines l on l.entry_id = j.id
  join public.ledger_accounts a on a.id = l.ledger_account_id
  where j.expense_payment_id = pay.id;
  update public.expense_payments set voided_at = now() where id = pay.id;
  update public.expenses set
    balance = balance + pay.amount + pay.withheld_isr + pay.withheld_itbis,
    balance_dop = balance_dop + pay.applied_dop
  where id = e.id;
  perform public.fin_post_expense(public.fin_today(), 'Pago anulado de ' || e.number || ', ' || e.supplier_name, e.id, pay.id, v_lines);
end $$;

create function public.void_expense(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare e public.expenses; v_lines jsonb; v_payable numeric;
begin
  perform public.fin_check();
  -- Siempre primero el gasto original: evita que dos anulaciones se crucen.
  perform 1 from public.expenses where id = (select modifies_id from public.expenses where id = p_id) for update;
  select * into e from public.expenses where id = p_id for update;
  if not found or e.voided_at is not null then raise exception 'Este gasto ya está anulado.'; end if;
  if exists (select 1 from public.expense_payments where expense_id = e.id and voided_at is null) then
    raise exception 'Primero anula sus pagos.';
  end if;
  if exists (select 1 from public.expenses where modifies_id = e.id and voided_at is null) then
    raise exception 'Primero anula sus notas de crédito.';
  end if;
  select jsonb_agg(jsonb_build_array(a.code, l.credit, l.debit)), sum(l.debit) filter (where a.code = '2101')
  into v_lines, v_payable
  from public.journal_entries j
  join public.journal_lines l on l.entry_id = j.id
  join public.ledger_accounts a on a.id = l.ledger_account_id
  where j.expense_id = e.id and j.expense_payment_id is null;
  update public.expenses set voided_at = now(), balance = 0, balance_dop = 0 where id = e.id;
  if e.modifies_id is not null then
    update public.expenses set balance = balance + e.total, balance_dop = balance_dop + v_payable where id = e.modifies_id;
  end if;
  perform public.fin_post_expense(public.fin_today(), 'Anulado ' || e.number || ', ' || e.supplier_name, e.id, null, v_lines);
end $$;

-- Lo que no es factura ni gasto: pagar la tarjeta o los impuestos, pasar dinero
-- entre cuentas, aportes de los socios. Por cobrar y por pagar no se tocan aquí
-- porque dejarían de coincidir con sus facturas y gastos.
create function public.add_movement(p_date date, p_from text, p_to text, p_amount numeric, p_memo text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.fin_check();
  if coalesce(trim(p_memo), '') = '' then raise exception 'Escribe qué fue el movimiento.'; end if;
  if round(p_amount, 2) <= 0 then raise exception 'Escribe el monto.'; end if;
  if p_date > public.fin_today() then raise exception 'La fecha no puede ser futura.'; end if;
  if p_from = p_to then raise exception 'Elige dos cuentas distintas.'; end if;
  if p_from in ('1104', '2101') or p_to in ('1104', '2101') then
    raise exception 'Lo que se cobra o se debe se registra en su factura o en su gasto.';
  end if;
  if (select count(*) from public.ledger_accounts where code in (p_from, p_to) and active) <> 2 then
    raise exception 'Elige las dos cuentas.';
  end if;
  perform public.fin_post(p_date, trim(p_memo), null, null,
    jsonb_build_array(jsonb_build_array(p_to, p_amount, 0), jsonb_build_array(p_from, 0, p_amount)));
end $$;

-- Permisos ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['suppliers', 'expenses', 'expense_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "finance_read_%s" on public.%I for select to authenticated using ((select public.is_finance()))', t, t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant insert, update on public.suppliers to authenticated;
create policy "finance_insert_suppliers" on public.suppliers
  for insert to authenticated with check ((select public.is_finance()));
create policy "finance_update_suppliers" on public.suppliers
  for update to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));

revoke all on function public.fin_post_expense(date, text, uuid, uuid, jsonb), public.fin_ncf(text),
  public.fin_expense_number(), public.pay_expense(uuid, jsonb), public.add_expense(jsonb, jsonb),
  public.credit_expense(uuid, text, date, numeric, numeric), public.void_expense_payment(uuid),
  public.void_expense(uuid), public.add_movement(date, text, text, numeric, text)
  from public, anon, authenticated;
grant execute on function public.pay_expense(uuid, jsonb), public.add_expense(jsonb, jsonb),
  public.credit_expense(uuid, text, date, numeric, numeric), public.void_expense_payment(uuid),
  public.void_expense(uuid), public.add_movement(date, text, text, numeric, text)
  to authenticated;

commit;
