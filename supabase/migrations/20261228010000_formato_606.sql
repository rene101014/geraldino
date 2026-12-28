-- Finanzas, parte 4: formato 606 (compras) para la DGII.
begin;

-- Una nota de débito tiene que decir a qué comprobante modifica.
alter table public.expenses add column modified_ncf text;

-- Lo que se mandó cada mes, para avisar si después cambió algo.
create table public.dgii_reports (
  period date primary key check (extract(day from period) = 1),
  content text not null,
  sent_at timestamptz not null default now()
);
alter table public.dgii_reports enable row level security;
revoke all on public.dgii_reports from anon, authenticated;
grant select, insert, update, delete on public.dgii_reports to authenticated;
grant all on public.dgii_reports to service_role;
create policy "finance_all_dgii_reports" on public.dgii_reports
  for all to authenticated
  using ((select public.is_finance())) with check ((select public.is_finance()));

create function public.set_modified_ncf(p_id uuid, p_ncf text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_ncf text := public.fin_ncf(p_ncf);
begin
  perform public.fin_check();
  if v_ncf is null or v_ncf !~ '^(E[0-9]{12}|B[0-9]{10})$' then
    raise exception 'Ese comprobante no es válido. Empieza con E y lleva 13 caracteres, o con B y lleva 11.';
  end if;
  update public.expenses set modified_ncf = v_ncf
  where id = p_id and voided_at is null and ncf ~ '^(E33|B03)' and ncf <> v_ncf;
  if not found then raise exception 'Solo una nota de débito lleva este dato.'; end if;
end $$;

-- Los comprobantes que van en el 606 de un mes, como estaban al cierre de ese
-- mes. Va lo facturado en el mes y, otra vez, lo de meses anteriores al que se
-- le retuvo en este. Respeta los permisos de quien la llama.
create function public.report_606(p_month date) returns jsonb
language sql stable set search_path = ''
as $$
  with m as (select date_trunc('month', p_month)::date as first,
                    (date_trunc('month', p_month) + interval '1 month')::date as next),
  pays as (
    select p.expense_id,
      sum(round(p.withheld_isr * p.exchange_rate, 2)) filter (where p.paid_on >= m.first) as isr,
      sum(round(p.withheld_itbis * p.exchange_rate, 2)) filter (where p.paid_on >= m.first) as itbis,
      max(p.paid_on) filter (where p.paid_on >= m.first and p.withheld_isr + p.withheld_itbis > 0) as withheld_on,
      array_agg(distinct p.isr_type) filter (where p.paid_on >= m.first and p.isr_type is not null) as isr_types,
      array_agg(distinct p.method) filter (where p.amount > 0) as methods,
      sum(p.amount + p.withheld_isr + p.withheld_itbis) as settled,
      max(p.paid_on) as last_paid
    from public.expense_payments p, m
    where p.voided_at is null and p.paid_on < m.next
    group by p.expense_id
  ),
  credits as (
    select c.modifies_id, sum(c.total) as total
    from public.expenses c, m
    where c.modifies_id is not null and c.voided_at is null and c.issue_date < m.next
    group by c.modifies_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'supplier', e.supplier_name, 'tax_id', e.supplier_tax_id, 'type', e.dgii_type, 'ncf', e.ncf,
    'modified', coalesce(o.ncf, e.modified_ncf), 'credit', e.modifies_id is not null, 'issued', e.issue_date,
    'services', round(e.services_amount * e.exchange_rate, 2), 'goods', round(e.goods_amount * e.exchange_rate, 2),
    'tax', round(e.tax_amount * e.exchange_rate, 2), 'creditable', e.tax_creditable,
    'selective', round(e.selective_tax * e.exchange_rate, 2), 'other', round(e.other_taxes * e.exchange_rate, 2),
    'tip', round(e.tip * e.exchange_rate, 2),
    'isr', coalesce(p.isr, 0), 'itbis', coalesce(p.itbis, 0), 'isr_types', coalesce(to_jsonb(p.isr_types), '[]'),
    'withheld_on', p.withheld_on,
    'paid_on', case when coalesce(p.settled, 0) + coalesce(c.total, 0) >= e.total then p.last_paid end,
    'methods', coalesce(to_jsonb(p.methods), '[]'),
    'credited', c.total is not null,
    'owed', coalesce(p.settled, 0) + coalesce(c.total, 0) < e.total
  ) order by e.issue_date, e.ncf, e.id), '[]')
  from public.expenses e
  cross join m
  left join public.expenses o on o.id = e.modifies_id
  left join pays p on p.expense_id = e.id
  left join credits c on c.modifies_id = e.id
  where e.voided_at is null and e.issue_date < m.next
    and (e.issue_date >= m.first or p.withheld_on is not null)
$$;

revoke all on function public.set_modified_ncf(uuid, text), public.report_606(date) from public, anon, authenticated;
grant execute on function public.set_modified_ncf(uuid, text), public.report_606(date) to authenticated;

commit;
