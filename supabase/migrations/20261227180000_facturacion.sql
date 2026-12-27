-- Finanzas, parte 2: facturas, notas de crédito, cobros y asientos contables.
-- Lo emitido no se edita ni se borra: se corrige con una nota de crédito. Por
-- eso emitir y cobrar son funciones: factura, saldo y asiento cambian juntos.
begin;

create table public.company_settings (
  id boolean primary key default true check (id),
  legal_name text not null default '',
  rnc text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  -- Cuentas de banco e instrucciones que salen al pie de la factura.
  payment_info text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.company_settings (id) values (true);
create trigger trg_company_settings_updated_at
  before update on public.company_settings
  for each row execute function public.set_updated_at();

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  -- Número interno, se asigna al emitir. El de la DGII es `ncf`.
  number text unique,
  status text not null default 'borrador' check (status in ('borrador', 'emitida')),
  -- Tipo de comprobante de la DGII: 31 crédito fiscal, 32 consumo, 34 nota de
  -- crédito, 44 régimen especial, 45 gubernamental, 46 exportación.
  ecf_type text not null check (ecf_type in ('31', '32', '34', '44', '45', '46')),
  ncf text unique,
  ncf_expires date,
  account_id uuid references public.crm_accounts(id) on delete set null,
  quote_id uuid references public.crm_quotes(id) on delete set null,
  -- Datos del cliente tal como estaban al emitir.
  client_name text,
  client_tax_id text,
  client_address text,
  currency text not null check (currency in ('DOP', 'USD')),
  exchange_rate numeric(7, 4) not null default 1 check (exchange_rate > 0),
  issue_date date not null,
  credit_days integer not null default 0 check (credit_days between 0 and 365),
  due_date date,
  subtotal numeric(12, 2) not null default 0,
  discount numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  -- Lo que falta por cobrar, en la moneda de la factura y en pesos a su tasa.
  balance numeric(12, 2) not null default 0,
  balance_dop numeric(14, 2) not null default 0,
  notes text,
  -- Solo notas de crédito.
  modifies_id uuid references public.invoices(id),
  reason text,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((ecf_type = '34') = (modifies_id is not null)),
  check ((status = 'emitida') = (number is not null)),
  check (currency = 'USD' or exchange_rate = 1)
);
create index invoices_account_idx on public.invoices (account_id);
create index invoices_quote_idx on public.invoices (quote_id);
create index invoices_modifies_idx on public.invoices (modifies_id);
create index invoices_date_idx on public.invoices (issue_date desc);
create trigger trg_invoices_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  position integer not null,
  service_id uuid references public.billing_services(id) on delete set null,
  ledger_account_id uuid not null references public.ledger_accounts(id),
  description text not null,
  quantity numeric(10, 2) not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  taxable boolean not null,
  line_total numeric(12, 2) not null
);
create index invoice_lines_invoice_idx on public.invoice_lines (invoice_id, position);

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id),
  paid_on date not null,
  -- En la moneda de la factura.
  amount numeric(12, 2) not null check (amount >= 0),
  withheld_isr numeric(12, 2) not null default 0 check (withheld_isr >= 0),
  withheld_itbis numeric(12, 2) not null default 0 check (withheld_itbis >= 0),
  exchange_rate numeric(7, 4) not null check (exchange_rate > 0),
  -- Pesos que este cobro le rebajó al saldo de la factura.
  applied_dop numeric(14, 2) not null,
  deposit_account_id uuid not null references public.ledger_accounts(id),
  reference text,
  voided_at timestamptz,
  created_at timestamptz not null default now()
);
create index invoice_payments_invoice_idx on public.invoice_payments (invoice_id);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  memo text not null,
  invoice_id uuid references public.invoices(id),
  payment_id uuid references public.invoice_payments(id),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index journal_entries_date_idx on public.journal_entries (entry_date desc, created_at desc);

create table public.journal_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  ledger_account_id uuid not null references public.ledger_accounts(id),
  -- Siempre en pesos.
  debit numeric(14, 2) not null default 0 check (debit >= 0),
  credit numeric(14, 2) not null default 0 check (credit >= 0),
  check ((debit = 0) <> (credit = 0))
);
create index journal_lines_entry_idx on public.journal_lines (entry_id);
create index journal_lines_account_idx on public.journal_lines (ledger_account_id);

-- Funciones -------------------------------------------------------------------
-- Los errores con código P0001 son mensajes para la persona que está usando la
-- pantalla; la app los muestra tal cual.

create function public.fin_today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Santo_Domingo')::date $$;

create function public.fin_check() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_finance() then
    raise exception 'No tienes permiso para hacer esto.' using errcode = '42501';
  end if;
end $$;

-- Un asiento. p_lines: [[código, debe, haber], ...]; ignora los ceros.
create function public.fin_post(p_date date, p_memo text, p_invoice uuid, p_payment uuid, p_lines jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_entry uuid; v_diff numeric; v_rows integer; v_wanted integer;
begin
  insert into public.journal_entries (entry_date, memo, invoice_id, payment_id, created_by)
  values (p_date, p_memo, p_invoice, p_payment, auth.uid()) returning id into v_entry;

  insert into public.journal_lines (entry_id, ledger_account_id, debit, credit)
  select v_entry, a.id, (l->>1)::numeric, (l->>2)::numeric
  from jsonb_array_elements(p_lines) l
  join public.ledger_accounts a on a.code = l->>0
  where (l->>1)::numeric <> (l->>2)::numeric;
  get diagnostics v_rows = row_count;

  select count(*) into v_wanted from jsonb_array_elements(p_lines) l
  where (l->>1)::numeric <> (l->>2)::numeric;
  select sum(debit - credit) into v_diff from public.journal_lines where entry_id = v_entry;
  if v_rows <> v_wanted or coalesce(v_diff, 0) <> 0 then
    raise exception 'El asiento contable no cuadra.' using errcode = 'P0002';
  end if;
end $$;

-- Crea o reemplaza un borrador y calcula sus totales.
create function public.save_invoice(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_account uuid := (p->>'account_id')::uuid;
  v_currency text := p->>'currency';
  v_sub numeric; v_taxable numeric; v_tax numeric;
  v_disc numeric := round(coalesce((p->>'discount')::numeric, 0), 2);
begin
  perform public.fin_check();
  if not exists (select 1 from public.crm_accounts where id = v_account) then
    raise exception 'Elige el cliente.';
  end if;
  if p->>'ecf_type' = '34' then raise exception 'Las notas de crédito salen de una factura.'; end if;
  if jsonb_array_length(p->'lines') = 0 then raise exception 'Agrega al menos una línea.'; end if;

  if v_id is null then
    insert into public.invoices (ecf_type, account_id, quote_id, currency, issue_date)
    values (p->>'ecf_type', v_account, (p->>'quote_id')::uuid, 'DOP', public.fin_today())
    returning id into v_id;
  else
    perform 1 from public.invoices where id = v_id and status = 'borrador' for update;
    if not found then raise exception 'Esta factura ya se emitió y no se puede cambiar.'; end if;
    delete from public.invoice_lines where invoice_id = v_id;
  end if;

  insert into public.invoice_lines
    (invoice_id, position, service_id, ledger_account_id, description, quantity, unit_price, taxable, line_total)
  select v_id, l.pos, s.id,
    coalesce(s.ledger_account_id, (select id from public.ledger_accounts where code = '4105')),
    l.v->>'description', (l.v->>'quantity')::numeric, (l.v->>'unit_price')::numeric, (l.v->>'taxable')::boolean,
    round(round((l.v->>'quantity')::numeric, 2) * round((l.v->>'unit_price')::numeric, 2), 2)
  from jsonb_array_elements(p->'lines') with ordinality l(v, pos)
  left join public.billing_services s on s.id = (l.v->>'service_id')::uuid;

  select sum(line_total), coalesce(sum(line_total) filter (where taxable), 0)
  into v_sub, v_taxable from public.invoice_lines where invoice_id = v_id;
  if v_disc < 0 or v_disc > v_sub then raise exception 'El descuento no puede pasar del subtotal.'; end if;
  -- El descuento se reparte entre lo gravado y lo exento.
  v_tax := case when v_sub = 0 then 0
    else round((v_taxable - v_disc * v_taxable / v_sub) * 0.18, 2) end;

  update public.invoices set
    ecf_type = p->>'ecf_type', account_id = v_account, currency = v_currency,
    exchange_rate = case when v_currency = 'USD' then (p->>'exchange_rate')::numeric else 1 end,
    issue_date = (p->>'issue_date')::date, credit_days = (p->>'credit_days')::integer,
    notes = p->>'notes', subtotal = v_sub, discount = v_disc, tax_amount = v_tax,
    total = v_sub - v_disc + v_tax
  where id = v_id;
  return v_id;
end $$;

create function public.fin_next_number(p_prefix text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  -- Correlativo sin huecos: dos a la vez esperan turno.
  perform pg_advisory_xact_lock(hashtext('fin_number_' || p_prefix));
  return (select p_prefix || '-' || lpad((coalesce(max(split_part(number, '-', 2)::integer), 0) + 1)::text, 6, '0')
          from public.invoices where number like p_prefix || '-%');
end $$;

create function public.issue_invoice(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  i public.invoices; c public.crm_accounts;
  v_number text; v_income jsonb; v_income_dop numeric; v_disc numeric; v_tax numeric; v_ar numeric;
begin
  perform public.fin_check();
  select * into i from public.invoices where id = p_id for update;
  if not found or i.status <> 'borrador' then raise exception 'Esta factura ya se emitió.'; end if;
  select * into c from public.crm_accounts where id = i.account_id;
  if not found then raise exception 'Elige el cliente.'; end if;
  if i.total <= 0 then raise exception 'El total tiene que ser mayor que cero.'; end if;
  if i.issue_date > public.fin_today() then raise exception 'La fecha de la factura no puede ser futura.'; end if;
  if i.currency = 'USD' and i.exchange_rate <= 1 then raise exception 'Pon la tasa del dólar.'; end if;
  if i.ecf_type in ('31', '44', '45') and (c.is_foreign or c.legal_name is null
      or regexp_replace(coalesce(c.rnc, ''), '[^0-9]', '', 'g') !~ '^([0-9]{9}|[0-9]{11})$') then
    raise exception 'Este comprobante exige razón social y RNC. Complétalos en la ficha del cliente.';
  end if;
  if i.ecf_type = '32' and i.total * i.exchange_rate >= 250000 and c.rnc is null then
    raise exception 'Desde RD$250,000 la DGII exige identificar al cliente. Pon su RNC, cédula o pasaporte en su ficha.';
  end if;
  if i.ecf_type in ('44', '46') and i.tax_amount > 0 then
    raise exception 'Este tipo de comprobante no lleva ITBIS. Quítalo de las líneas.';
  end if;

  v_number := public.fin_next_number('FAC');
  select jsonb_agg(jsonb_build_array(code, 0, dop)), sum(dop) into v_income, v_income_dop
  from (
    select a.code, round(sum(l.line_total) * i.exchange_rate, 2) as dop
    from public.invoice_lines l join public.ledger_accounts a on a.id = l.ledger_account_id
    where l.invoice_id = i.id group by a.code
  ) x;
  v_disc := round(i.discount * i.exchange_rate, 2);
  v_tax := round(i.tax_amount * i.exchange_rate, 2);
  v_ar := v_income_dop - v_disc + v_tax;

  update public.invoices set
    status = 'emitida', number = v_number, due_date = i.issue_date + i.credit_days,
    client_name = coalesce(c.legal_name, c.name), client_tax_id = c.rnc, client_address = c.address,
    balance = i.total, balance_dop = v_ar
  where id = i.id;

  perform public.fin_post(i.issue_date, 'Factura ' || v_number || ', ' || coalesce(c.legal_name, c.name), i.id, null,
    jsonb_build_array(jsonb_build_array('1104', v_ar, 0), jsonb_build_array('4109', v_disc, 0),
                      jsonb_build_array('2102', 0, v_tax)) || v_income);
end $$;

-- p_net null = todo lo que queda por acreditar.
create function public.credit_invoice(p_invoice uuid, p_net numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  i public.invoices; v_id uuid; v_number text; v_today date := public.fin_today();
  v_net_left numeric; v_tax_left numeric; v_net numeric; v_tax numeric; v_total numeric;
  v_dop numeric; v_tax_dop numeric;
begin
  perform public.fin_check();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Escribe el motivo.'; end if;
  select * into i from public.invoices where id = p_invoice for update;
  if not found or i.status <> 'emitida' or i.ecf_type = '34' then raise exception 'Solo se acredita una factura emitida.'; end if;

  select i.subtotal - i.discount - coalesce(sum(subtotal), 0), i.tax_amount - coalesce(sum(tax_amount), 0)
  into v_net_left, v_tax_left from public.invoices where modifies_id = i.id;
  v_net := coalesce(round(p_net, 2), v_net_left);
  if v_net_left <= 0 then raise exception 'Esta factura ya está acreditada completa.'; end if;
  if v_net <= 0 or v_net > v_net_left then
    raise exception 'El monto sin ITBIS tiene que estar entre 0.01 y %.', to_char(v_net_left, 'FM999,999,999,990.00');
  end if;
  v_tax := case when v_net = v_net_left then v_tax_left
    else least(v_tax_left, round(i.tax_amount * v_net / (i.subtotal - i.discount), 2)) end;
  v_total := v_net + v_tax;
  v_dop := case when v_total = i.balance then i.balance_dop else round(v_total * i.exchange_rate, 2) end;
  v_tax_dop := round(v_tax * i.exchange_rate, 2);

  v_number := public.fin_next_number('NC');
  insert into public.invoices
    (number, status, ecf_type, account_id, client_name, client_tax_id, client_address, currency, exchange_rate,
     issue_date, due_date, subtotal, tax_amount, total, modifies_id, reason)
  values (v_number, 'emitida', '34', i.account_id, i.client_name, i.client_tax_id, i.client_address, i.currency,
     i.exchange_rate, v_today, v_today, v_net, v_tax, v_total, i.id, trim(p_reason))
  returning id into v_id;
  insert into public.invoice_lines
    (invoice_id, position, ledger_account_id, description, quantity, unit_price, taxable, line_total)
  select v_id, 1, id, trim(p_reason), 1, v_net, v_tax > 0, v_net from public.ledger_accounts where code = '4109';

  update public.invoices set balance = balance - v_total, balance_dop = balance_dop - v_dop where id = i.id;
  -- Pasados 30 días la DGII no deja rebajar el ITBIS: ese impuesto lo asume la empresa.
  perform public.fin_post(v_today, 'Nota de crédito ' || v_number || ' a ' || i.number || ', ' || i.client_name, v_id, null,
    jsonb_build_array(
      jsonb_build_array('4109', v_dop - v_tax_dop, 0),
      jsonb_build_array(case when v_today - i.issue_date > 30 then '6112' else '2102' end, v_tax_dop, 0),
      jsonb_build_array('1104', 0, v_dop)));
  return v_id;
end $$;

create function public.add_invoice_payment(p_invoice uuid, p jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  i public.invoices; v_id uuid; v_bank public.ledger_accounts;
  v_date date := (p->>'paid_on')::date;
  v_amount numeric := round((p->>'amount')::numeric, 2);
  v_isr numeric := round((p->>'withheld_isr')::numeric, 2);
  v_itbis numeric := round((p->>'withheld_itbis')::numeric, 2);
  v_rate numeric; v_settled numeric; v_applied numeric;
  v_cash_dop numeric; v_isr_dop numeric; v_itbis_dop numeric; v_diff numeric;
begin
  perform public.fin_check();
  select * into i from public.invoices where id = p_invoice for update;
  if not found or i.status <> 'emitida' or i.ecf_type = '34' then raise exception 'Solo se cobra una factura emitida.'; end if;
  select * into v_bank from public.ledger_accounts where code = p->>'deposit_code' and code in ('1101', '1102', '1103');
  if not found then raise exception 'Elige dónde entró el dinero.'; end if;
  v_settled := v_amount + v_isr + v_itbis;
  if least(v_amount, v_isr, v_itbis) < 0 or v_settled <= 0 then raise exception 'Escribe el monto cobrado.'; end if;
  if v_settled > i.balance then raise exception 'El cobro pasa de lo que falta por pagar (%).', to_char(i.balance, 'FM999,999,999,990.00'); end if;
  if v_date < i.issue_date or v_date > public.fin_today() then
    raise exception 'La fecha del cobro va entre la de la factura y hoy.';
  end if;
  v_rate := case when i.currency = 'USD' then (p->>'exchange_rate')::numeric else 1 end;
  if i.currency = 'USD' and coalesce(v_rate, 0) <= 1 then raise exception 'Pon la tasa del dólar.'; end if;

  v_applied := case when v_settled = i.balance then i.balance_dop else round(v_settled * i.exchange_rate, 2) end;
  v_cash_dop := round(v_amount * v_rate, 2);
  v_isr_dop := round(v_isr * i.exchange_rate, 2);
  v_itbis_dop := round(v_itbis * i.exchange_rate, 2);
  -- Lo que el dólar subió o bajó entre la factura y el cobro.
  v_diff := v_cash_dop + v_isr_dop + v_itbis_dop - v_applied;

  insert into public.invoice_payments
    (invoice_id, paid_on, amount, withheld_isr, withheld_itbis, exchange_rate, applied_dop, deposit_account_id, reference)
  values (i.id, v_date, v_amount, v_isr, v_itbis, v_rate, v_applied, v_bank.id, nullif(trim(p->>'reference'), ''))
  returning id into v_id;
  update public.invoices set balance = balance - v_settled, balance_dop = balance_dop - v_applied where id = i.id;
  perform public.fin_post(v_date, 'Cobro de ' || i.number || ', ' || i.client_name, i.id, v_id,
    jsonb_build_array(
      jsonb_build_array(v_bank.code, v_cash_dop, 0),
      jsonb_build_array('1107', v_isr_dop, 0),
      jsonb_build_array('1106', v_itbis_dop, 0),
      jsonb_build_array('6201', greatest(-v_diff, 0), 0),
      jsonb_build_array('4201', 0, greatest(v_diff, 0)),
      jsonb_build_array('1104', 0, v_applied)));
end $$;

-- No borra: deja el cobro tachado y asienta lo contrario.
create function public.void_invoice_payment(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare pay public.invoice_payments; i public.invoices; v_lines jsonb;
begin
  perform public.fin_check();
  select * into i from public.invoices
  where id = (select invoice_id from public.invoice_payments where id = p_id) for update;
  select * into pay from public.invoice_payments where id = p_id for update;
  if not found or pay.voided_at is not null then raise exception 'Ese cobro ya está anulado.'; end if;
  select jsonb_agg(jsonb_build_array(a.code, l.credit, l.debit)) into v_lines
  from public.journal_entries e
  join public.journal_lines l on l.entry_id = e.id
  join public.ledger_accounts a on a.id = l.ledger_account_id
  where e.payment_id = pay.id;
  update public.invoice_payments set voided_at = now() where id = pay.id;
  update public.invoices set
    balance = balance + pay.amount + pay.withheld_isr + pay.withheld_itbis,
    balance_dop = balance_dop + pay.applied_dop
  where id = i.id;
  perform public.fin_post(public.fin_today(), 'Cobro anulado de ' || i.number || ', ' || i.client_name, i.id, pay.id, v_lines);
end $$;

-- Anota el comprobante de la DGII. Acepta serie E y serie B.
create function public.set_invoice_ncf(p_id uuid, p_ncf text, p_expires date) returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; v_ncf text := upper(trim(p_ncf));
begin
  perform public.fin_check();
  select * into i from public.invoices where id = p_id for update;
  if not found or i.status <> 'emitida' then raise exception 'Primero emite la factura.'; end if;
  if i.ncf is not null then raise exception 'Esta factura ya tiene comprobante.'; end if;
  if v_ncf !~ ('^(E' || i.ecf_type || '[0-9]{10}|B' ||
      (case i.ecf_type when '31' then '01' when '32' then '02' when '34' then '04'
                       when '44' then '14' when '45' then '15' else '16' end) || '[0-9]{8})$') then
    raise exception 'Ese número no corresponde a este tipo de comprobante (E% y 10 números).', i.ecf_type;
  end if;
  if exists (select 1 from public.invoices where ncf = v_ncf) then
    raise exception 'Ese comprobante ya está en otra factura.';
  end if;
  update public.invoices set ncf = v_ncf, ncf_expires = p_expires where id = p_id;
end $$;

-- Permisos ---------------------------------------------------------------------
-- Finanzas lee todo; escribir es solo por las funciones, salvo los datos de la
-- empresa y botar un borrador.
do $$
declare t text;
begin
  foreach t in array array['company_settings', 'invoices', 'invoice_lines', 'invoice_payments', 'journal_entries', 'journal_lines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "finance_read_%s" on public.%I for select to authenticated using ((select public.is_finance()))', t, t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant update on public.company_settings to authenticated;
create policy "finance_update_company" on public.company_settings
  for update to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));
grant delete on public.invoices to authenticated;
create policy "finance_delete_drafts" on public.invoices
  for delete to authenticated using (status = 'borrador' and (select public.is_finance()));

revoke all on function public.fin_today(), public.fin_check(), public.fin_next_number(text),
  public.fin_post(date, text, uuid, uuid, jsonb), public.save_invoice(uuid, jsonb), public.issue_invoice(uuid),
  public.credit_invoice(uuid, numeric, text), public.add_invoice_payment(uuid, jsonb),
  public.void_invoice_payment(uuid), public.set_invoice_ncf(uuid, text, date)
  from public, anon, authenticated;
grant execute on function public.save_invoice(uuid, jsonb), public.issue_invoice(uuid),
  public.credit_invoice(uuid, numeric, text), public.add_invoice_payment(uuid, jsonb),
  public.void_invoice_payment(uuid), public.set_invoice_ncf(uuid, text, date)
  to authenticated;

commit;
