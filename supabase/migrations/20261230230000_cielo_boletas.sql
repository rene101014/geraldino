-- CIELO · boletas vendidas fuera de Purpl.
--
-- Una boleta es una venta más (cielo.ventas), con su número propio, y usa los
-- mismos pagos, entradas, anulaciones e historial que los taburetes.
-- Solo agrega una columna: no modifica ninguna reserva existente.
-- Reversión: basta con revertir el commit. La versión anterior de la pantalla
-- funciona igual con esta base de datos.

begin;

alter table cielo.ventas add column boleta_no int unique;

-- Antes: mesa o taburete. Ahora: mesa, taburete o boleta (exactamente uno).
do $$
declare c text;
begin
  select conname into strict c from pg_constraint
  where conrelid = 'cielo.ventas'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%num_nonnulls%';
  execute format('alter table cielo.ventas drop constraint %I', c);
end $$;
alter table cielo.ventas add constraint ventas_un_solo_tipo
  check (num_nonnulls(mesa_id, taburete_no, boleta_no) = 1);

create or replace function cielo.etiqueta(v cielo.ventas) returns text
language sql immutable set search_path = '' as $$
  select coalesce(v.mesa_id, 'Taburete ' || v.taburete_no, 'Boleta ' || v.boleta_no)
$$;

create or replace function cielo.copia() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'generado', now(),
    'tables', coalesce((
      select jsonb_object_agg(cielo.etiqueta(v), jsonb_build_object(
        'uid', v.id, 'name', v.nombre, 'phone', v.telefono, 'size', v.personas,
        'in', v.dentro, 'note', v.nota, 'base', v.base_cents,
        'qty', v.extra_cantidad, 'unit', v.extra_precio_cents,
        'pay', coalesce((select jsonb_agg(jsonb_build_object(
            'amount', p.monto_cents, 'detail', btrim(p.metodo || ' ' || p.referencia),
            'date', p.creado_en) order by p.creado_en)
          from cielo.pagos p where p.venta_id = v.id and p.anulado_en is null), '[]'::jsonb)
      ) || case when v.mesa_id is not null then '{}'::jsonb else jsonb_build_object('groups',
          (select jsonb_agg(jsonb_build_object('count', l.cantidad, 'rate', l.precio_cents) order by l.posicion)
           from cielo.taburete_lineas l where l.venta_id = v.id)) end)
      from cielo.ventas v where v.estado = 'activa'), '{}'::jsonb),
    'rates', (select jsonb_object_agg(id, precio_cents) from cielo.mesas),
    'log', coalesce((
      select jsonb_agg(jsonb_build_object('uid', m.uid, 'date', m.creado_en, 'id', m.etiqueta,
        'name', m.nombre, 'action', m.accion, 'amount', m.monto_cents,
        'detail', m.detalle, 'user', m.usuario) order by m.id desc)
      from cielo.movimientos m), '[]'::jsonb),
    'pagos_anulados', coalesce((select jsonb_agg(to_jsonb(p)) from cielo.pagos p where p.anulado_en is not null), '[]'::jsonb),
    'reservas_canceladas', coalesce((select jsonb_agg(to_jsonb(v)) from cielo.ventas v where v.estado = 'cancelada'), '[]'::jsonb)
  )
$$;

create or replace function public.cielo_estado() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p cielo.admin; r jsonb;
begin
  p := cielo.exigir();
  r := jsonb_build_object('nombre', p.nombre,
    'rev', (select rev from public.cielo_revision where id = 1));
  return r || jsonb_build_object(
    'mesas', (select jsonb_agg(jsonb_build_object('id', id, 'zona', zona, 'numero', numero,
        'precio_cents', precio_cents, 'version', version) order by zona = 'Room', numero) from cielo.mesas),
    'ventas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'mesa_id', v.mesa_id, 'taburete_no', v.taburete_no, 'boleta_no', v.boleta_no, 'nombre', v.nombre,
        'telefono', v.telefono, 'nota', v.nota, 'personas', v.personas, 'dentro', v.dentro,
        'version', v.version, 'base_cents', v.base_cents, 'extra_cantidad', v.extra_cantidad,
        'extra_precio_cents', v.extra_precio_cents,
        'total_cents', cielo.total(v), 'pagado_cents', cielo.pagado(v.id),
        'lineas', coalesce((select jsonb_agg(jsonb_build_object('cantidad', l.cantidad,
            'precio_cents', l.precio_cents) order by l.posicion)
          from cielo.taburete_lineas l where l.venta_id = v.id), '[]'::jsonb),
        'pagos', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'monto_cents', g.monto_cents,
            'metodo', g.metodo, 'referencia', g.referencia, 'fecha', g.creado_en, 'usuario', g.usuario,
            'anulado_en', g.anulado_en, 'anulado_usuario', g.anulado_usuario,
            'anulado_motivo', g.anulado_motivo) order by g.creado_en, g.id)
          from cielo.pagos g where g.venta_id = v.id), '[]'::jsonb)) order by v.creado_en, v.id)
      from cielo.ventas v where v.estado = 'activa'), '[]'::jsonb),
    'movimientos', coalesce((select jsonb_agg(x.j order by x.id desc) from (
        select id, jsonb_build_object('id', id, 'fecha', creado_en, 'etiqueta', etiqueta,
          'nombre', nombre, 'accion', accion, 'monto_cents', monto_cents, 'detalle', detalle,
          'usuario', usuario) j
        from cielo.movimientos order by id desc limit 1000) x), '[]'::jsonb));
end $$;

create or replace function public.cielo_guardar_venta(p_op uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p cielo.admin; r jsonb; v cielo.ventas; m cielo.mesas; nueva boolean; es_mesa boolean; es_boleta boolean;
  v_base bigint; v_personas bigint; v_monto bigint := 0; v_metodo text; v_ref text;
  v_pagado bigint; l jsonb; i int := 0; v_lineas jsonb := p_datos -> 'lineas'; v_detalle text; v_debe bigint;
begin
  p := cielo.exigir();
  r := cielo.abrir(p_op, 'venta' || coalesce(p_datos::text, ''));
  if r is not null then return r; end if;

  nueva := p_datos ->> 'venta_id' is null;
  if nueva then
    es_mesa := p_datos ->> 'mesa_id' is not null;
    es_boleta := not es_mesa and coalesce(p_datos ->> 'tipo', '') = 'boleta';
  else
    select * into v from cielo.ventas where id = (p_datos ->> 'venta_id')::uuid for update;
    if v.id is null or v.estado <> 'activa' then
      raise exception 'CONFLICTO: Esta reserva ya no está activa. Revisa los datos actualizados.';
    end if;
    if v.version is distinct from cielo.entero(p_datos -> 'version', 'versión', 1, 2000000000) then
      raise exception 'CONFLICTO: Otra persona modificó esta reserva mientras la editabas. Revisa los datos actualizados y repite tu cambio.';
    end if;
    es_mesa := v.mesa_id is not null;
    es_boleta := v.boleta_no is not null;
  end if;

  if es_mesa then
    select * into m from cielo.mesas
      where id = coalesce(v.mesa_id, p_datos ->> 'mesa_id') for update;
    if m.id is null then raise exception 'Esa mesa no existe.'; end if;
    if nueva and exists (select 1 from cielo.ventas where mesa_id = m.id and estado = 'activa') then
      raise exception 'CONFLICTO: % ya fue reservada por otra persona.', m.id;
    end if;
    v_base := cielo.entero(p_datos -> 'base_cents', 'precio de la mesa', 0, 10000000000);
    v_personas := cielo.entero(p_datos -> 'personas', 'personas', 1, 8 + coalesce(v.extra_cantidad, 0));
  else
    if jsonb_typeof(v_lineas) is distinct from 'array' or jsonb_array_length(v_lineas) not between 1 and 30 then
      raise exception 'Indica la cantidad y el precio por unidad.';
    end if;
    v_base := 0; v_personas := 0;
    for l in select * from jsonb_array_elements(v_lineas) loop
      v_personas := v_personas + cielo.entero(l -> 'cantidad', 'cantidad', 1, 500);
      v_base := v_base + cielo.entero(l -> 'cantidad', 'cantidad', 1, 500)
                       * cielo.entero(l -> 'precio_cents', 'precio por unidad', 0, 1000000000);
    end loop;
  end if;

  if length(btrim(coalesce(p_datos ->> 'nombre', ''))) not between 1 and 100 then
    raise exception 'Escribe el nombre del cliente.';
  end if;
  if not nueva and v_personas < v.dentro then
    raise exception 'Ya entraron % personas: la cantidad no puede ser menor.', v.dentro;
  end if;

  if nueva then
    insert into cielo.ventas (mesa_id, taburete_no, boleta_no, nombre, telefono, nota, personas, base_cents, creado_por)
    values (case when es_mesa then m.id end,
            case when not es_mesa and not es_boleta then (select coalesce(max(taburete_no), 0) + 1 from cielo.ventas) end,
            case when es_boleta then (select coalesce(max(boleta_no), 0) + 1 from cielo.ventas) end,
            btrim(p_datos ->> 'nombre'), btrim(coalesce(p_datos ->> 'telefono', '')),
            coalesce(p_datos ->> 'nota', ''), v_personas, v_base, p.user_id)
    returning * into v;
  else
    update cielo.ventas set nombre = btrim(p_datos ->> 'nombre'),
      telefono = btrim(coalesce(p_datos ->> 'telefono', '')), nota = coalesce(p_datos ->> 'nota', ''),
      personas = v_personas, base_cents = v_base, version = version + 1
    where id = v.id returning * into v;
  end if;

  if es_mesa then
    if m.precio_cents <> v_base then
      update cielo.mesas set precio_cents = v_base, version = version + 1 where id = m.id;
    end if;
  else
    delete from cielo.taburete_lineas where venta_id = v.id;
    for l in select * from jsonb_array_elements(v_lineas) loop
      i := i + 1;
      insert into cielo.taburete_lineas values (v.id, i, (l ->> 'cantidad')::numeric::int, (l ->> 'precio_cents')::numeric::bigint);
    end loop;
  end if;

  v_pagado := cielo.pagado(v.id);
  if v_pagado > cielo.total(v) then
    raise exception 'El total no puede ser menor que lo ya abonado (%).', cielo.dinero(v_pagado);
  end if;

  if jsonb_typeof(p_datos -> 'pago') = 'object' then
    v_debe := cielo.total(v) - v_pagado;
    v_monto := cielo.entero(p_datos #> '{pago,monto_cents}', 'monto del pago', 1, 10000000000);
    v_metodo := p_datos #>> '{pago,metodo}';
    v_ref := left(btrim(coalesce(p_datos #>> '{pago,referencia}', '')), 200);
    if v_metodo is null or v_metodo not in ('Efectivo', 'Transferencia', 'Tarjeta') then
      raise exception 'Selecciona el método de pago.';
    end if;
    if v_monto > v_debe then
      raise exception 'El pago supera el saldo pendiente (%).', cielo.dinero(v_debe);
    end if;
    insert into cielo.pagos (venta_id, monto_cents, metodo, referencia, usuario_id, usuario)
    values (v.id, v_monto, v_metodo, v_ref, p.user_id, p.nombre);
  end if;

  v_detalle := case when es_mesa then 'Mesa ' || cielo.dinero(v.base_cents)
      || case when v.extra_cantidad > 0 then ' · Extras ' || cielo.dinero(v.extra_cantidad * v.extra_precio_cents) else '' end
    else cielo.desglose(v.id) || ' = ' || cielo.dinero(v.base_cents) end
    || ' · ' || v.personas || case when es_mesa then ' personas' when es_boleta then ' boletas' else ' taburetes' end;
  if nueva then
    perform cielo.anotar(v, case when es_boleta then 'Venta' else 'Reserva' end, 0, v_detalle, p);
  elsif v_monto = 0 then
    perform cielo.anotar(v, 'Actualización', 0, v_detalle, p);
  end if;
  if v_monto > 0 then
    perform cielo.anotar(v, 'Pago', v_monto, btrim(v_metodo || ' ' || v_ref) || ' · ' || v_detalle, p);
  end if;
  return cielo.cerrar(p_op, jsonb_build_object('venta_id', v.id, 'etiqueta', cielo.etiqueta(v)));
end $$;

create or replace function public.cielo_importar(p_op uuid, p_datos jsonb, p_aplicar boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p cielo.admin; r jsonb; k text; t jsonb; g jsonb; pg jsonb; v cielo.ventas; llave text;
  es_mesa boolean; es_boleta boolean; n int; base bigint; pers bigint; qty bigint; unit bigint; sum_c bigint; sum_t bigint; pag bigint;
  nuevas jsonb := '[]'; existentes jsonb := '[]'; conflictos jsonb := '[]';
  precios int := 0; movs int := 0; c_pagos int := 0; monto bigint := 0; fecha timestamptz; met text; i int;
begin
  p := cielo.exigir();
  if p_aplicar then
    r := cielo.abrir(p_op, 'importar' || p_datos::text);
    if r is not null then return r; end if;
  end if;
  if jsonb_typeof(p_datos) is distinct from 'object'
     or jsonb_typeof(p_datos -> 'tables') is distinct from 'object'
     or jsonb_typeof(p_datos -> 'log') is distinct from 'array' then
    raise exception 'Este archivo no es una copia de Cielo.';
  end if;

  for k, t in select key, value from jsonb_each(p_datos -> 'tables') order by length(key), key loop
    es_mesa := exists (select 1 from cielo.mesas where id = k);
    es_boleta := k like 'Boleta %';
    if not es_mesa and k !~ '^(Taburete|Boleta) [1-9][0-9]{0,5}$' then
      raise exception 'La copia tiene una mesa desconocida: %.', left(k, 40);
    end if;
    if jsonb_typeof(t) <> 'object' or length(btrim(coalesce(t ->> 'name', ''))) not between 1 and 100
       or jsonb_typeof(t -> 'pay') is distinct from 'array' then
      raise exception 'Los datos de % están incompletos.', k;
    end if;
    qty := cielo.entero(coalesce(t -> 'qty', '0'), k || ' (extras)', 0, 500);
    unit := cielo.entero(coalesce(t -> 'unit', '0'), k || ' (precio extra)', 0, 1000000000);
    base := cielo.entero(coalesce(t -> 'base', case when es_mesa then '3000000'::jsonb end), k || ' (precio)', 0, 10000000000);
    pers := cielo.entero(t -> 'size', k || ' (personas)', 1, case when es_mesa then 8 + qty else 15000 end);
    perform cielo.entero(t -> 'in', k || ' (entradas)', 0, pers);
    if not es_mesa then
      if qty > 0 then raise exception 'Los datos de % no son válidos.', k; end if;
      sum_c := 0; sum_t := 0;
      for g in select * from jsonb_array_elements(coalesce(t -> 'groups', jsonb_build_array(jsonb_build_object('count', 1, 'rate', base)))) loop
        sum_c := sum_c + cielo.entero(g -> 'count', k || ' (cantidad)', 1, 500);
        sum_t := sum_t + cielo.entero(g -> 'count', k || ' (cantidad)', 1, 500) * cielo.entero(g -> 'rate', k || ' (precio)', 0, 1000000000);
      end loop;
      if sum_c <> pers or sum_t <> base then raise exception 'El desglose de % no cuadra con su total.', k; end if;
    end if;
    pag := 0;
    for pg in select * from jsonb_array_elements(t -> 'pay') loop
      pag := pag + cielo.entero(pg -> 'amount', k || ' (pago)', 1, 10000000000);
      begin
        if (pg ->> 'date')::timestamptz is null then raise exception 'x'; end if;
      exception when others then raise exception 'Un pago de % no tiene fecha válida.', k; end;
    end loop;
    if pag > base + qty * unit then raise exception 'Los pagos de % superan su total.', k; end if;

    -- Identidad estable de la reserva: su uid (copias nuevas) o la fecha en que
    -- se creó según el historial (copias de Cielo.html).
    llave := coalesce(t ->> 'uid',
      k || '@' || (select max(e ->> 'date') from jsonb_array_elements(p_datos -> 'log') e
                   where e ->> 'id' = k and e ->> 'action' = 'Reserva'),
      k || '#' || md5(concat_ws('|', lower(btrim(t ->> 'name')), t ->> 'phone', t -> 'pay' #>> '{0,date}')));

    g := jsonb_build_object('id', k, 'nombre', btrim(t ->> 'name'), 'total_cents', base + qty * unit, 'pagado_cents', pag);
    select * into v from cielo.ventas where import_key = llave or id::text = llave limit 1;
    if v.id is not null then
      existentes := existentes || jsonb_build_array(g || jsonb_build_object('cambio',
        v.estado = 'activa' and (cielo.pagado(v.id) <> pag or cielo.total(v) <> base + qty * unit)));
      continue;
    end if;
    if es_mesa and exists (select 1 from cielo.ventas where mesa_id = k and estado = 'activa') then
      conflictos := conflictos || jsonb_build_array(g || jsonb_build_object('ocupada_por',
        (select nombre from cielo.ventas where mesa_id = k and estado = 'activa')));
      continue;
    end if;
    nuevas := nuevas || jsonb_build_array(g);
    monto := monto + pag; c_pagos := c_pagos + jsonb_array_length(t -> 'pay');

    if p_aplicar then
      if not es_mesa then
        n := split_part(k, ' ', 2)::int;
        if exists (select 1 from cielo.ventas where case when es_boleta then boleta_no else taburete_no end = n) then
          select max(case when es_boleta then boleta_no else taburete_no end) + 1 into n from cielo.ventas;
        end if;
      end if;
      insert into cielo.ventas (mesa_id, taburete_no, boleta_no, nombre, telefono, nota, personas, dentro,
        base_cents, extra_cantidad, extra_precio_cents, import_key, creado_por)
      values (case when es_mesa then k end, case when not es_mesa and not es_boleta then n end, case when es_boleta then n end, btrim(t ->> 'name'),
        left(btrim(coalesce(t ->> 'phone', '')), 40), left(coalesce(t ->> 'note', ''), 1000), pers,
        (t ->> 'in')::numeric::int, base, qty, unit, llave, p.user_id) returning * into v;
      if es_mesa then
        update cielo.mesas set precio_cents = base, version = version + 1 where id = k;
      else
        i := 0;
        for g in select * from jsonb_array_elements(coalesce(t -> 'groups', jsonb_build_array(jsonb_build_object('count', 1, 'rate', base)))) loop
          i := i + 1;
          insert into cielo.taburete_lineas values (v.id, i, (g ->> 'count')::numeric::int, (g ->> 'rate')::numeric::bigint);
        end loop;
      end if;
      for pg in select * from jsonb_array_elements(t -> 'pay') loop
        met := split_part(btrim(coalesce(pg ->> 'detail', '')), ' ', 1);
        if met not in ('Efectivo', 'Transferencia', 'Tarjeta') then met := 'Otro'; end if;
        insert into cielo.pagos (venta_id, monto_cents, metodo, referencia, creado_en, usuario_id, usuario)
        values (v.id, (pg ->> 'amount')::numeric::bigint, met,
          left(case when met = 'Otro' then coalesce(pg ->> 'detail', '')
               else btrim(substr(btrim(pg ->> 'detail'), length(met) + 1)) end, 200),
          (pg ->> 'date')::timestamptz, p.user_id, 'Importado por ' || p.nombre);
      end loop;
      if v.dentro > 0 then
        insert into cielo.entradas (venta_id, cantidad, usuario_id, usuario)
        values (v.id, v.dentro, p.user_id, 'Importado por ' || p.nombre);
      end if;
      perform cielo.anotar(v, 'Importación', 0,
        case when cielo.etiqueta(v) <> k then 'Antes ' || k || ' · ' else '' end
        || 'Total ' || cielo.dinero(cielo.total(v)) || ' · Abonado ' || cielo.dinero(pag), p);
    end if;
  end loop;

  -- Precios personalizados: solo en mesas que nadie ha tocado en el sistema.
  if jsonb_typeof(p_datos -> 'rates') = 'object' then
    for k, t in select key, value from jsonb_each(p_datos -> 'rates') loop
      if not exists (select 1 from cielo.mesas where id = k) then
        raise exception 'La copia tiene un precio para una mesa desconocida.';
      end if;
      base := cielo.entero(t, k || ' (precio)', 0, 10000000000);
      if exists (select 1 from cielo.mesas where id = k and version = 1 and precio_cents <> base)
         and not (p_datos -> 'tables') ? k then
        precios := precios + 1;
        if p_aplicar then
          update cielo.mesas set precio_cents = base, version = version + 1 where id = k;
        end if;
      end if;
    end loop;
  end if;

  -- El historial anterior se conserva con su fecha original (del más viejo al más nuevo).
  for t, i in select value, ordinality from jsonb_array_elements(p_datos -> 'log') with ordinality order by ordinality desc loop
    begin
      fecha := (t ->> 'date')::timestamptz;
      base := coalesce((t ->> 'amount')::numeric::bigint, 0);
      if fecha is null or t ->> 'id' is null then raise exception 'x'; end if;
    exception when others then raise exception 'El historial de la copia tiene un registro no válido.'; end;
    llave := coalesce(t ->> 'uid', md5(concat_ws('|', t ->> 'date', t ->> 'id', t ->> 'name', t ->> 'action', t ->> 'amount', t ->> 'detail')));
    if not exists (select 1 from cielo.movimientos where import_key = llave or uid::text = llave) then
      movs := movs + 1;
      if p_aplicar then
        insert into cielo.movimientos (creado_en, etiqueta, nombre, accion, monto_cents, detalle, usuario_id, usuario, import_key)
        values (fecha, left(t ->> 'id', 40), left(coalesce(t ->> 'name', ''), 100), left(coalesce(t ->> 'action', ''), 60),
          base, left(coalesce(t ->> 'detail', ''), 1000), p.user_id, coalesce(left(t ->> 'user', 80), 'Copia anterior'), llave)
        on conflict (import_key) do nothing;
      end if;
    end if;
  end loop;

  r := jsonb_build_object('nuevas', nuevas, 'existentes', existentes, 'conflictos', conflictos,
    'precios', precios, 'movimientos', movs, 'pagos', c_pagos, 'monto_cents', monto);
  if p_aplicar then return cielo.cerrar(p_op, r); end if;
  return r;
end $$;

commit;
