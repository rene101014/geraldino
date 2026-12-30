-- CIELO · The Final Chapter — gestión de mesas, taburetes, pagos y entradas.
--
-- * Las tablas viven en el esquema `cielo`, que la API no expone. Nadie las
--   lee ni escribe directo: todo pasa por las funciones public.cielo_*, que
--   exigen ser admin activo en team_members (public.is_admin).
-- * Importes en centavos (bigint). Nunca decimales flotantes.
-- * No cambia tablas, datos ni permisos de los módulos existentes.
-- * Reversión: supabase/rollback/20261230170000_cielo_eventos_down.sql

begin;

create schema cielo;
revoke all on schema cielo from public, anon, authenticated;

-- Quién hace la operación. Sale de team_members: entra todo admin activo.
create type cielo.admin as (user_id uuid, nombre text);

create table cielo.mesas (
  id text primary key,
  zona text not null check (zona in ('Rooftop', 'Room')),
  numero int not null check (numero between 1 and 14),
  precio_cents bigint not null default 3000000 check (precio_cents >= 0),
  version int not null default 1,
  unique (zona, numero)
);
insert into cielo.mesas (id, zona, numero)
select z || ' ' || n, z, n
from unnest(array['Rooftop', 'Room']) z, generate_series(1, 14) n;

create table cielo.ventas (
  id uuid primary key default gen_random_uuid(),
  mesa_id text references cielo.mesas (id),
  taburete_no int unique,
  nombre text not null check (length(btrim(nombre)) between 1 and 100),
  telefono text not null default '' check (length(telefono) <= 40),
  nota text not null default '' check (length(nota) <= 1000),
  personas int not null check (personas > 0),
  dentro int not null default 0,
  base_cents bigint not null check (base_cents >= 0),
  -- Solo reservas antiguas de Cielo.html con taburetes incluidos en la mesa.
  extra_cantidad int not null default 0 check (extra_cantidad >= 0),
  extra_precio_cents bigint not null default 0 check (extra_precio_cents >= 0),
  estado text not null default 'activa' check (estado in ('activa', 'cancelada')),
  version int not null default 1,
  import_key text unique,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  cancelado_en timestamptz,
  cancelado_por uuid,
  cancelado_motivo text,
  check (num_nonnulls(mesa_id, taburete_no) = 1),
  check (dentro between 0 and personas),
  check (mesa_id is null or personas <= 8 + extra_cantidad)
);
-- Garantía final contra reservas duplicadas de una misma mesa.
create unique index ventas_mesa_activa on cielo.ventas (mesa_id) where estado = 'activa';

create table cielo.taburete_lineas (
  venta_id uuid not null references cielo.ventas (id),
  posicion int not null,
  cantidad int not null check (cantidad > 0),
  precio_cents bigint not null check (precio_cents >= 0),
  primary key (venta_id, posicion)
);

create table cielo.pagos (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references cielo.ventas (id),
  monto_cents bigint not null check (monto_cents > 0),
  metodo text not null check (metodo in ('Efectivo', 'Transferencia', 'Tarjeta', 'Otro')),
  referencia text not null default '',
  creado_en timestamptz not null default now(),
  usuario_id uuid,
  usuario text not null,
  anulado_en timestamptz,
  anulado_por uuid,
  anulado_usuario text,
  anulado_motivo text,
  check ((anulado_en is null) = (anulado_motivo is null))
);
create index pagos_venta on cielo.pagos (venta_id);

create table cielo.entradas (
  id bigint generated always as identity primary key,
  venta_id uuid not null references cielo.ventas (id),
  cantidad int not null check (cantidad <> 0),
  creado_en timestamptz not null default now(),
  usuario_id uuid,
  usuario text not null
);
create index entradas_venta on cielo.entradas (venta_id);

create table cielo.movimientos (
  id bigint generated always as identity primary key,
  uid uuid not null unique default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  venta_id uuid references cielo.ventas (id),
  etiqueta text not null,
  nombre text not null default '',
  accion text not null,
  monto_cents bigint not null default 0,
  detalle text not null default '',
  usuario_id uuid,
  usuario text not null,
  import_key text unique
);

-- El historial es de solo agregar: ni siquiera una función puede reescribirlo.
create function cielo.inmutable() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'El historial no se puede modificar ni borrar.';
end $$;
create trigger movimientos_inmutables before update or delete on cielo.movimientos
  for each row execute function cielo.inmutable();
create trigger entradas_inmutables before update or delete on cielo.entradas
  for each row execute function cielo.inmutable();
create trigger pagos_sin_borrado before delete on cielo.pagos
  for each row execute function cielo.inmutable();

-- Idempotencia: cada operación llega con un UUID del cliente. Si se reintenta,
-- se devuelve el resultado guardado y no se cobra ni se reserva dos veces.
create table cielo.operaciones (
  op uuid primary key,
  usuario_id uuid not null,
  huella text not null,
  resultado jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);

create table cielo.respaldos (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  datos jsonb not null
);

alter table cielo.mesas enable row level security;
alter table cielo.ventas enable row level security;
alter table cielo.taburete_lineas enable row level security;
alter table cielo.pagos enable row level security;
alter table cielo.entradas enable row level security;
alter table cielo.movimientos enable row level security;
alter table cielo.operaciones enable row level security;
alter table cielo.respaldos enable row level security;

-- Única tabla visible: un contador, sin datos de clientes ni de dinero. Los
-- dispositivos escuchan sus cambios por Realtime y vuelven a pedir su vista.
create table public.cielo_revision (
  id smallint primary key default 1 check (id = 1),
  rev bigint not null default 1,
  actualizado_en timestamptz not null default now()
);
insert into public.cielo_revision (id) values (1);
alter table public.cielo_revision enable row level security;
revoke all on public.cielo_revision from public, anon, authenticated;
grant select on public.cielo_revision to authenticated;

-- ───────────────────────── Funciones internas ─────────────────────────

create function cielo.exigir() returns cielo.admin
language plpgsql stable security definer set search_path = '' as $$
declare p cielo.admin;
begin
  if not public.is_admin() then
    raise exception 'No tienes acceso a este evento.' using errcode = '42501';
  end if;
  select user_id, name into p.user_id, p.nombre
  from public.team_members where user_id = auth.uid();
  return p;
end $$;

create function cielo.dinero(c bigint) returns text
language sql immutable set search_path = '' as $$
  select 'RD$' || case when c % 100 = 0 then to_char(c / 100, 'FM999,999,999,990')
                       else to_char(c / 100.0, 'FM999,999,999,990.00') end
$$;

create function cielo.entero(v jsonb, campo text, minimo bigint, maximo bigint) returns bigint
language plpgsql immutable set search_path = '' as $$
declare n numeric;
begin
  if v is null or jsonb_typeof(v) <> 'number' then
    raise exception 'Valor no válido: %.', campo;
  end if;
  n := (v #>> '{}')::numeric;
  if n <> trunc(n) or n < minimo or n > maximo then
    raise exception 'Valor no válido: %.', campo;
  end if;
  return n::bigint;
end $$;

create function cielo.total(v cielo.ventas) returns bigint
language sql immutable set search_path = '' as $$
  select v.base_cents + v.extra_cantidad * v.extra_precio_cents
$$;

create function cielo.pagado(p_venta uuid) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(monto_cents), 0)::bigint from cielo.pagos
  where venta_id = p_venta and anulado_en is null
$$;

create function cielo.etiqueta(v cielo.ventas) returns text
language sql immutable set search_path = '' as $$
  select coalesce(v.mesa_id, 'Taburete ' || v.taburete_no)
$$;

create function cielo.desglose(p_venta uuid) returns text
language sql stable set search_path = '' as $$
  select string_agg(cantidad || ' × ' || cielo.dinero(precio_cents), ' + ' order by posicion)
  from cielo.taburete_lineas where venta_id = p_venta
$$;

-- Copia en el mismo formato de "Guardar copia" de Cielo.html, así que se puede
-- volver a importar. `uid` evita duplicados al hacerlo.
create function cielo.copia() returns jsonb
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
      ) || case when v.taburete_no is null then '{}'::jsonb else jsonb_build_object('groups',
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

-- Abre una operación. Bloquea la revisión, así que las escrituras del evento
-- van en fila, y detecta reintentos. Devuelve el resultado previo o null.
create function cielo.abrir(p_op uuid, p_huella text) returns jsonb
language plpgsql set search_path = '' as $$
declare o cielo.operaciones;
begin
  if p_op is null then raise exception 'Falta el identificador de la operación.'; end if;
  perform 1 from public.cielo_revision where id = 1 for update;
  select * into o from cielo.operaciones where op = p_op;
  if o.op is null then
    insert into cielo.operaciones (op, usuario_id, huella) values (p_op, auth.uid(), md5(p_huella));
    return null;
  end if;
  if o.usuario_id <> auth.uid() or o.huella <> md5(p_huella) then
    raise exception 'CONFLICTO: Esta operación ya se guardó con otros datos. Cierra y revisa antes de repetirla.';
  end if;
  return o.resultado || '{"repetida": true}'::jsonb;
end $$;

create function cielo.cerrar(p_op uuid, p_resultado jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  update cielo.operaciones set resultado = p_resultado where op = p_op;
  update public.cielo_revision set rev = rev + 1, actualizado_en = now() where id = 1;
  -- Respaldo automático: como máximo uno cada 10 minutos de actividad.
  if not exists (select 1 from cielo.respaldos where creado_en > now() - interval '10 minutes') then
    insert into cielo.respaldos (datos) values (cielo.copia());
  end if;
  return p_resultado;
end $$;

create function cielo.anotar(v cielo.ventas, p_accion text, p_monto bigint, p_detalle text, p cielo.admin)
returns void language sql set search_path = '' as $$
  insert into cielo.movimientos (venta_id, etiqueta, nombre, accion, monto_cents, detalle, usuario_id, usuario)
  values (v.id, cielo.etiqueta(v), v.nombre, p_accion, p_monto, p_detalle, p.user_id, p.nombre)
$$;

-- ───────────────────────── API ─────────────────────────

create function public.cielo_estado() returns jsonb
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
        'id', v.id, 'mesa_id', v.mesa_id, 'taburete_no', v.taburete_no, 'nombre', v.nombre,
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

-- Crea o edita una reserva de mesa o una venta de taburetes, con un abono opcional.
create function public.cielo_guardar_venta(p_op uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p cielo.admin; r jsonb; v cielo.ventas; m cielo.mesas; nueva boolean; es_mesa boolean;
  v_base bigint; v_personas bigint; v_monto bigint := 0; v_metodo text; v_ref text;
  v_pagado bigint; l jsonb; i int := 0; v_lineas jsonb := p_datos -> 'lineas'; v_detalle text; v_debe bigint;
begin
  p := cielo.exigir();
  r := cielo.abrir(p_op, 'venta' || coalesce(p_datos::text, ''));
  if r is not null then return r; end if;

  nueva := p_datos ->> 'venta_id' is null;
  if nueva then
    es_mesa := p_datos ->> 'mesa_id' is not null;
  else
    select * into v from cielo.ventas where id = (p_datos ->> 'venta_id')::uuid for update;
    if v.id is null or v.estado <> 'activa' then
      raise exception 'CONFLICTO: Esta reserva ya no está activa. Revisa los datos actualizados.';
    end if;
    if v.version is distinct from cielo.entero(p_datos -> 'version', 'versión', 1, 2000000000) then
      raise exception 'CONFLICTO: Otra persona modificó esta reserva mientras la editabas. Revisa los datos actualizados y repite tu cambio.';
    end if;
    es_mesa := v.mesa_id is not null;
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
      raise exception 'Indica la cantidad y el precio de los taburetes.';
    end if;
    v_base := 0; v_personas := 0;
    for l in select * from jsonb_array_elements(v_lineas) loop
      v_personas := v_personas + cielo.entero(l -> 'cantidad', 'cantidad de taburetes', 1, 500);
      v_base := v_base + cielo.entero(l -> 'cantidad', 'cantidad de taburetes', 1, 500)
                       * cielo.entero(l -> 'precio_cents', 'precio del taburete', 0, 1000000000);
    end loop;
  end if;

  if length(btrim(coalesce(p_datos ->> 'nombre', ''))) not between 1 and 100 then
    raise exception 'Escribe el nombre del cliente.';
  end if;
  if not nueva and v_personas < v.dentro then
    raise exception 'Ya entraron % personas: la cantidad no puede ser menor.', v.dentro;
  end if;

  if nueva then
    insert into cielo.ventas (mesa_id, taburete_no, nombre, telefono, nota, personas, base_cents, creado_por)
    values (case when es_mesa then m.id end,
            case when not es_mesa then (select coalesce(max(taburete_no), 0) + 1 from cielo.ventas) end,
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
    || ' · ' || v.personas || case when es_mesa then ' personas' else ' taburetes' end;
  if nueva then
    perform cielo.anotar(v, 'Reserva', 0, v_detalle, p);
  elsif v_monto = 0 then
    perform cielo.anotar(v, 'Actualización', 0, v_detalle, p);
  end if;
  if v_monto > 0 then
    perform cielo.anotar(v, 'Pago', v_monto, btrim(v_metodo || ' ' || v_ref) || ' · ' || v_detalle, p);
  end if;
  return cielo.cerrar(p_op, jsonb_build_object('venta_id', v.id, 'etiqueta', cielo.etiqueta(v)));
end $$;

create function public.cielo_precio_mesa(p_op uuid, p_mesa text, p_version int, p_precio_cents bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p cielo.admin; r jsonb; m cielo.mesas;
begin
  p := cielo.exigir();
  r := cielo.abrir(p_op, concat_ws('|', 'precio', p_mesa, p_version, p_precio_cents));
  if r is not null then return r; end if;
  if p_precio_cents is null or p_precio_cents not between 0 and 10000000000 then
    raise exception 'Valor no válido: precio de la mesa.';
  end if;
  select * into m from cielo.mesas where id = p_mesa for update;
  if m.id is null then raise exception 'Esa mesa no existe.'; end if;
  if m.version is distinct from p_version
     or exists (select 1 from cielo.ventas where mesa_id = m.id and estado = 'activa') then
    raise exception 'CONFLICTO: % cambió mientras la editabas. Revisa los datos actualizados.', m.id;
  end if;
  update cielo.mesas set precio_cents = p_precio_cents, version = version + 1 where id = m.id;
  insert into cielo.movimientos (etiqueta, nombre, accion, detalle, usuario_id, usuario)
  values (m.id, 'Sin reserva', 'Precio de mesa',
    cielo.dinero(m.precio_cents) || ' → ' || cielo.dinero(p_precio_cents), p.user_id, p.nombre);
  return cielo.cerrar(p_op, jsonb_build_object('mesa_id', m.id));
end $$;

-- Suma o corrige entradas. Es un incremento, no un valor fijo: dos puertas
-- registrando a la vez no se pisan.
create function public.cielo_registrar_entrada(p_op uuid, p_venta uuid, p_cantidad int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p cielo.admin; r jsonb; v cielo.ventas;
begin
  p := cielo.exigir();
  r := cielo.abrir(p_op, concat_ws('|', 'entrada', p_venta, p_cantidad));
  if r is not null then return r; end if;
  if coalesce(p_cantidad, 0) = 0 or abs(p_cantidad) > 500 then
    raise exception 'Indica cuántas personas entran.';
  end if;
  select * into v from cielo.ventas where id = p_venta for update;
  if v.id is null or v.estado <> 'activa' then
    raise exception 'CONFLICTO: Esta reserva ya no está activa.';
  end if;
  if v.dentro + p_cantidad > v.personas then
    raise exception 'Solo quedan % entradas en esta reserva.', v.personas - v.dentro;
  end if;
  if v.dentro + p_cantidad < 0 then
    raise exception 'No puedes descontar más personas de las que entraron.';
  end if;
  update cielo.ventas set dentro = dentro + p_cantidad where id = v.id returning * into v;
  insert into cielo.entradas (venta_id, cantidad, usuario_id, usuario)
  values (v.id, p_cantidad, p.user_id, p.nombre);
  perform cielo.anotar(v, case when p_cantidad > 0 then 'Entrada' else 'Corrección de entrada' end, 0,
    case when p_cantidad > 0 then '+' else '' end || p_cantidad || ' · ' || v.dentro || '/' || v.personas || ' dentro', p);
  return cielo.cerrar(p_op, jsonb_build_object('venta_id', v.id, 'dentro', v.dentro));
end $$;

create function public.cielo_anular_pago(p_op uuid, p_pago uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p cielo.admin; r jsonb; g cielo.pagos; v cielo.ventas;
begin
  p := cielo.exigir();
  r := cielo.abrir(p_op, concat_ws('|', 'anular', p_pago, p_motivo));
  if r is not null then return r; end if;
  if length(btrim(coalesce(p_motivo, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo de la anulación.';
  end if;
  select * into g from cielo.pagos where id = p_pago for update;
  if g.id is null then raise exception 'Ese pago no existe.'; end if;
  if g.anulado_en is not null then raise exception 'CONFLICTO: Ese pago ya estaba anulado.'; end if;
  update cielo.pagos set anulado_en = now(), anulado_por = p.user_id,
    anulado_usuario = p.nombre, anulado_motivo = btrim(p_motivo) where id = g.id;
  update cielo.ventas set version = version + 1 where id = g.venta_id returning * into v;
  perform cielo.anotar(v, 'Anulación', -g.monto_cents,
    btrim(g.metodo || ' ' || g.referencia) || ' · Motivo: ' || btrim(p_motivo), p);
  return cielo.cerrar(p_op, jsonb_build_object('venta_id', v.id));
end $$;

create function public.cielo_cancelar_venta(p_op uuid, p_venta uuid, p_version int, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p cielo.admin; r jsonb; v cielo.ventas;
begin
  p := cielo.exigir();
  r := cielo.abrir(p_op, concat_ws('|', 'cancelar', p_venta, p_version, p_motivo));
  if r is not null then return r; end if;
  if length(btrim(coalesce(p_motivo, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo de la cancelación.';
  end if;
  select * into v from cielo.ventas where id = p_venta for update;
  if v.id is null or v.estado <> 'activa' or v.version is distinct from p_version then
    raise exception 'CONFLICTO: Esta reserva cambió. Revisa los datos actualizados.';
  end if;
  if cielo.pagado(v.id) > 0 then raise exception 'Tiene pagos registrados. Anúlalos antes de cancelar.'; end if;
  if v.dentro > 0 then raise exception 'Ya entraron personas con esta reserva.'; end if;
  update cielo.ventas set estado = 'cancelada', version = version + 1, cancelado_en = now(),
    cancelado_por = p.user_id, cancelado_motivo = btrim(p_motivo) where id = v.id returning * into v;
  perform cielo.anotar(v, 'Cancelación', 0, 'Motivo: ' || btrim(p_motivo), p);
  return cielo.cerrar(p_op, jsonb_build_object('venta_id', v.id));
end $$;

create function public.cielo_respaldo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform cielo.exigir();
  return cielo.copia();
end $$;

-- Importa el JSON de "Guardar copia". Con p_aplicar = false solo valida y
-- resume. Nunca reemplaza lo que ya está en el sistema.
create function public.cielo_importar(p_op uuid, p_datos jsonb, p_aplicar boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p cielo.admin; r jsonb; k text; t jsonb; g jsonb; pg jsonb; v cielo.ventas; llave text;
  es_mesa boolean; n int; base bigint; pers bigint; qty bigint; unit bigint; sum_c bigint; sum_t bigint; pag bigint;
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
    if not es_mesa and k !~ '^Taburete [1-9][0-9]{0,5}$' then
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
        if exists (select 1 from cielo.ventas where taburete_no = n) then
          select max(taburete_no) + 1 into n from cielo.ventas;
        end if;
      end if;
      insert into cielo.ventas (mesa_id, taburete_no, nombre, telefono, nota, personas, dentro,
        base_cents, extra_cantidad, extra_precio_cents, import_key, creado_por)
      values (case when es_mesa then k end, case when not es_mesa then n end, btrim(t ->> 'name'),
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

-- ───────────────────────── Permisos ─────────────────────────

-- Postgres y Supabase dan EXECUTE por defecto; se quita y se da uno a uno.
revoke all on all functions in schema cielo from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
           where pronamespace = 'public'::regnamespace and proname like 'cielo\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

create policy cielo_revision_admins on public.cielo_revision
  for select to authenticated using ((select public.is_admin()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.cielo_revision;
  end if;
end $$;

commit;
