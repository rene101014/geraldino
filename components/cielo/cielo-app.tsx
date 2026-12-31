"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ErrorCielo, llamar, supabaseCielo } from "@/lib/cielo/api";
import type { Estado, Mesa, ResumenImportacion, Venta } from "@/lib/cielo/tipos";
import {
  descargar, desglose, dinero, ESTADOS, ESTADOS_BOL, ESTADOS_TAB, fechaHora, generarCsv, nivel,
} from "@/lib/cielo/util";
import { Formulario } from "./formulario";
import plano from "./plano.webp";
import portada from "./portada.webp";
import "./cielo.css";

const ZONAS = ["Rooftop", "Room"] as const;
// Posición de cada mesa sobre el plano original (1080 × 1450).
const PUNTOS = [
  [[167, 582], [168, 632], [168, 697], [168, 749], [168, 816], [169, 870], [169, 936], [169, 991], [256, 744], [256, 809], [401, 599], [461, 599], [520, 599], [580, 599]],
  [[727, 598], [803, 598], [884, 600], [960, 600], [980, 639], [981, 715], [981, 784], [981, 855], [981, 926], [981, 990], [722, 775], [719, 844], [718, 912], [719, 989]],
];
const RECORTES = [[80, 519, 572, 555], [653, 533, 390, 550]];
const CADA_MS = 5000;

// Cambia la `key` del formulario para abrirlo limpio cada vez.
let claves = 0;
const nuevaClave = () => ++claves;

const suma = (vs: Venta[], f: (v: Venta) => number) => vs.reduce((a, v) => a + f(v), 0);

type Panel =
  | { tipo: "mesa"; mesa: Mesa; venta?: Venta; clave: number }
  | { tipo: "venta"; boleta: boolean; venta?: Venta; clave: number }
  | { tipo: "movimientos" }
  | { tipo: "importar"; op: string; datos: unknown; resumen: ResumenImportacion };

export function CieloApp() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [enLinea, setEnLinea] = useState(true);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);
  const [zona, setZona] = useState(0);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const rev = useRef(0);
  const archivo = useRef<HTMLInputElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);

  const cargar = useCallback(async () => {
    try {
      const e = await llamar<Estado>("cielo_estado");
      // Una respuesta lenta no debe pisar una más nueva.
      if (e.rev >= rev.current) {
        rev.current = e.rev;
        setEstado(e);
      }
      setEnLinea(true);
      return e;
    } catch (err) {
      setEnLinea(false);
      if (err instanceof ErrorCielo && err.tipo !== "red") {
        setAviso({ texto: err.message, error: true });
      }
      return null;
    }
  }, []);

  // Realtime avisa al instante. La consulta cada 5 s del contador cubre los
  // cortes de señal y los teléfonos que suspenden la conexión.
  useEffect(() => {
    const sb = supabaseCielo();
    let vivo = true;
    let revisando = false;
    const revisar = async () => {
      if (document.hidden || revisando) return;
      revisando = true;
      const { data, error } = await sb.from("cielo_revision").select("rev").maybeSingle();
      if (vivo) {
        if (error || !data) setEnLinea(false);
        else if (Number(data.rev) !== rev.current) await cargar();
        else setEnLinea(true);
      }
      revisando = false;
    };
    const canal = sb
      .channel("cielo")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cielo_revision" }, revisar)
      .subscribe();
    void revisar();
    const reloj = setInterval(revisar, CADA_MS);
    const sinRed = () => setEnLinea(false);
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("online", revisar);
    window.addEventListener("offline", sinRed);
    return () => {
      vivo = false;
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("online", revisar);
      window.removeEventListener("offline", sinRed);
      void sb.removeChannel(canal);
    };
  }, [cargar]);

  const abierto = panel !== null;
  useEffect(() => {
    const d = dialogo.current;
    if (abierto && !d?.open) d?.showModal();
    if (!abierto && d?.open) d.close();
  }, [abierto]);

  const estilo = { "--portada": `url(${portada.src})` } as CSSProperties;
  if (!estado) {
    return (
      <div className="cielo" style={estilo}>
        <main>
          <Encabezado />
          <p className="aviso" role="status">
            {aviso?.texto ?? (enLinea ? "Cargando reservas…" : "Sin conexión. Reintentando…")}
          </p>
        </main>
      </div>
    );
  }

  const { mesas, ventas, movimientos } = estado;
  const ventaDe = (id: string) => ventas.find((v) => v.mesa_id === id);
  const taburetes = ventas.filter((v) => v.taburete_no);
  const boletas = ventas.filter((v) => v.boleta_no);
  const vendido = suma(ventas, (v) => v.total_cents);
  const cobrado = suma(ventas, (v) => v.pagado_cents);
  const porMetodo = (m: string) =>
    ventas.flatMap((v) => v.pagos).filter((p) => p.metodo === m && !p.anulado_en)
      .reduce((a, p) => a + p.monto_cents, 0);
  const cuenta = [0, 0, 0, 0];
  mesas.forEach((m) => cuenta[nivel(ventaDe(m.id))]++);

  const abrirMesa = (mesa: Mesa) =>
    setPanel({ tipo: "mesa", mesa, venta: ventaDe(mesa.id), clave: nuevaClave() });
  const abrirVenta = (boleta: boolean, venta?: Venta) =>
    setPanel({ tipo: "venta", boleta, venta, clave: nuevaClave() });

  const refrescarPanel = async () => {
    const e = await cargar();
    if (!e) return;
    setPanel((p) => {
      if (p?.tipo === "mesa") {
        return {
          ...p, clave: nuevaClave(), mesa: e.mesas.find((m) => m.id === p.mesa.id) ?? p.mesa,
          venta: e.ventas.find((v) => v.mesa_id === p.mesa.id),
        };
      }
      if (p?.tipo === "venta") {
        const venta = e.ventas.find((v) => v.id === p.venta?.id);
        return p.venta && !venta ? null : { ...p, venta, clave: nuevaClave() };
      }
      return p;
    });
  };

  const intentar = async (f: () => Promise<void>) => {
    setOcupado(true);
    try {
      await f();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : "Algo falló.", error: true });
    } finally {
      setOcupado(false);
    }
  };

  const elegirCopia = (f?: File) =>
    f && intentar(async () => {
      if (f.size > 5_000_000) throw new Error("El archivo es demasiado grande.");
      let datos: unknown;
      try {
        datos = JSON.parse(await f.text());
      } catch {
        throw new Error("Ese archivo no es una copia JSON válida.");
      }
      const op = crypto.randomUUID();
      const resumen = await llamar<ResumenImportacion>("cielo_importar", {
        p_op: op, p_datos: datos, p_aplicar: false,
      });
      setPanel({ tipo: "importar", op, datos, resumen });
    });

  const [x, y, w, h] = RECORTES[zona];
  const deZona = mesas.filter((m) => m.zona === ZONAS[zona]);
  const q = busca.toLowerCase().trim();
  const directorio = mesas.filter((m) => {
    const v = ventaDe(m.id);
    return (filtro === "" || Number(filtro) === nivel(v)) &&
      `${m.id} ${v?.nombre ?? ""} ${v?.telefono ?? ""}`.toLowerCase().includes(q);
  });

  return (
    <div className="cielo" style={estilo}>
      <main>
        <Encabezado />
        <div className="row between" style={{ marginTop: 12 }}>
          <small className={enLinea ? "estado" : "estado mal"} role="status">
            <i />{enLinea ? "Sincronizado" : "Sin conexión · reintentando"} · {estado.nombre}
          </small>
          <Link href="/admin">← Panel</Link>
        </div>
        {aviso ? (
          <div className={aviso.error ? "aviso error row between" : "aviso row between"} role="alert">
            <span style={{ flex: 1 }}>{aviso.texto}</span>
            <button type="button" onClick={() => setAviso(null)}>Cerrar</button>
          </div>
        ) : null}

        <div className="c-stats">
          {[
            ["Mesas disponibles", `${cuenta[0]} / 28`],
            ["Total cobrado", dinero(cobrado)],
            ["Saldo pendiente", dinero(vendido - cobrado)],
            ["Personas dentro", `${suma(ventas, (v) => v.dentro)} / ${suma(ventas, (v) => v.personas)}`],
          ].map(([a, b]) => (
            <article key={a}><small>{a}</small><b>{b}</b></article>
          ))}
        </div>
        <div className="c-extras finanzas">
          {[
            ["Total vendido", dinero(vendido)],
            ...["Efectivo", "Transferencia", "Tarjeta"].map((m) => [m, dinero(porMetodo(m))]),
            ...(porMetodo("Otro") ? [["Otro", dinero(porMetodo("Otro"))]] : []),
            ["Mesas reservadas", cuenta[1]],
            ["Mesas abonadas", cuenta[2]],
            ["Mesas pagadas", cuenta[3]],
            ["Taburetes vendidos", suma(taburetes, (v) => v.personas)],
            ["Boletas fuera de Purpl", suma(boletas, (v) => v.personas)],
          ].map(([a, b]) => (
            <span key={a}><small>{a}</small>{b}</span>
          ))}
        </div>

        <Ventas
          titulo="Taburetes" boton="+ Vender taburetes" letra="T" unidad="taburete"
          estados={ESTADOS_TAB} ventas={taburetes} alAbrir={(v) => abrirVenta(false, v)}
          vacio="Indica cuántos taburetes compra cada cliente y el precio por unidad."
        />
        <Ventas
          titulo="Boletas fuera de Purpl" boton="+ Vender boletas" letra="B" unidad="boleta"
          estados={ESTADOS_BOL} ventas={boletas} alAbrir={(v) => abrirVenta(true, v)}
          vacio="Registra aquí las boletas que vendas directo. Las de Purpl no se incluyen."
        />

        <div className="grid">
          <section>
            <div className="row between">
              <h2>Mapa de mesas</h2>
              <div className="row">
                {ZONAS.map((z, i) => (
                  <button key={z} className={zona === i ? "on" : ""} aria-pressed={zona === i} onClick={() => setZona(i)}>
                    {z}
                  </button>
                ))}
              </div>
            </div>
            <div className={zona ? "c-map" : "c-map roof"} style={{ aspectRatio: `${w}/${h}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- recorte por posición sobre el plano */}
              <img
                alt="Plano original de Cielo"
                src={plano.src}
                style={{ width: `${108000 / w}%`, left: `${(-100 * x) / w}%`, top: `${(-100 * y) / h}%` }}
              />
              {deZona.map((m) => {
                const v = ventaDe(m.id);
                const [a, b] = PUNTOS[zona][m.numero - 1];
                return (
                  <button
                    key={m.id}
                    className={`dot s${nivel(v)}`}
                    style={{ left: `${((a - x) * 100) / w}%`, top: `${((b - y) * 100) / h}%` }}
                    aria-label={`${m.id} · ${ESTADOS[nivel(v)]} ${v?.nombre ?? ""}`}
                    onClick={() => abrirMesa(m)}
                  >
                    {m.numero}
                  </button>
                );
              })}
            </div>
            <div className="row c-legend">
              {ESTADOS.map((s, i) => <small key={s}><i className={`s${i}`} />{s}</small>)}
            </div>
            <hr />
            <small>
              {ZONAS[zona]} · {deZona.filter((m) => !ventaDe(m.id)).length} de 14 disponibles · Open bar{" "}
              {zona ? "toda la noche" : "hasta las 3 a. m."}
            </small>
          </section>

          <section>
            <div className="row between"><h2>Directorio</h2><small>Ambas zonas</small></div>
            <div className="row">
              <input className="c-q" type="search" placeholder="Nombre, teléfono o mesa" aria-label="Buscar"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
              <select className="c-filter" aria-label="Estado" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
                <option value="">Todas</option>
                {ESTADOS.map((s, i) => <option key={s} value={i}>{s}</option>)}
              </select>
            </div>
            <div className="c-list">
              {directorio.map((m) => {
                const v = ventaDe(m.id);
                return (
                  <button key={m.id} className="item" onClick={() => abrirMesa(m)}>
                    <span className={`num s${nivel(v)}`}>{m.numero}</span>
                    <span>
                      {v?.nombre ?? m.id}<br />
                      <small>{v ? `${m.id} · ${v.dentro}/${v.personas} dentro${v.extra_cantidad ? ` · ${v.extra_cantidad} tab.` : ""}` : "8 personas"}</small>
                    </span>
                    <span className="right">
                      {ESTADOS[nivel(v)]}<br />
                      <small>{v ? `Debe ${dinero(v.total_cents - v.pagado_cents)}` : dinero(m.precio_cents)}</small>
                    </span>
                  </button>
                );
              })}
              {directorio.length ? null : "Sin coincidencias"}
            </div>
          </section>
        </div>

        <footer>
          <div>Sincronizado entre todos los dispositivos<br />Descarga una copia al cierre de cada turno.</div>
          <div className="row">
            <button onClick={() => setPanel({ tipo: "movimientos" })}>Movimientos</button>
            <button onClick={() => descargar(generarCsv(estado), "csv")}>Exportar CSV</button>
            <button disabled={ocupado} onClick={() => archivo.current?.click()}>Importar copia</button>
            <input
              hidden ref={archivo} type="file" accept=".json,application/json"
              onChange={(e) => {
                void elegirCopia(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button className="on" disabled={ocupado}
              onClick={() => intentar(async () => descargar(JSON.stringify(await llamar("cielo_respaldo")), "json"))}>
              Guardar copia
            </button>
          </div>
        </footer>
      </main>

      <dialog ref={dialogo} onClose={() => setPanel(null)}>
        {panel ? (
          <>
            <div className="row between" style={{ marginBottom: 14 }}>
              <h2>
                {panel.tipo === "mesa" ? panel.mesa.id
                  : panel.tipo === "venta" ? tituloVenta(panel.boleta, panel.venta)
                  : panel.tipo === "movimientos" ? "Movimientos" : "Importar copia"}
              </h2>
              <button type="button" onClick={() => setPanel(null)}>Cerrar</button>
            </div>
            {panel.tipo === "mesa" || panel.tipo === "venta" ? (
              <Formulario
                key={panel.clave}
                mesa={panel.tipo === "mesa" ? panel.mesa : undefined}
                boleta={panel.tipo === "venta" && panel.boleta}
                venta={panel.venta}
                actual={panel.venta && ventas.find((v) => v.id === panel.venta?.id)}
                alTerminar={async (texto) => {
                  setPanel(null);
                  setAviso({ texto });
                  await cargar();
                }}
                alCambiar={async () => void (await cargar())}
                alRefrescar={refrescarPanel}
              />
            ) : panel.tipo === "movimientos" ? (
              <>
                {movimientos.map((m) => (
                  <div key={m.id} className="log">
                    {m.etiqueta} · {m.nombre}<br />
                    {m.accion} {m.monto_cents ? dinero(m.monto_cents) : ""}<br />
                    <small>{m.detalle}<br />{fechaHora(m.fecha)} · {m.usuario}</small>
                  </div>
                ))}
                {movimientos.length ? null : "Sin movimientos"}
              </>
            ) : (
              <Importacion
                resumen={panel.resumen}
                ocupado={ocupado}
                alConfirmar={() => intentar(async () => {
                  const r = await llamar<ResumenImportacion>("cielo_importar", {
                    p_op: panel.op, p_datos: panel.datos, p_aplicar: true,
                  });
                  setPanel(null);
                  setAviso({ texto: `Importación lista. Reservas: ${r.nuevas.length} · Pagos: ${r.pagos}.` });
                  await cargar();
                })}
              />
            )}
          </>
        ) : null}
      </dialog>
    </div>
  );
}

const tituloVenta = (boleta: boolean, v?: Venta) =>
  boleta
    ? v ? `Boletas B${v.boleta_no}` : "Vender boletas"
    : v ? `Venta T${v.taburete_no}` : "Vender taburetes";

function Ventas({ titulo, boton, letra, unidad, estados, ventas, vacio, alAbrir }: {
  titulo: string; boton: string; letra: "T" | "B"; unidad: string; estados: readonly string[];
  ventas: Venta[]; vacio: string; alAbrir: (v?: Venta) => void;
}) {
  const [busca, setBusca] = useState("");
  const q = busca.toLowerCase().trim();
  const lista = ventas.filter((v) =>
    `${letra}${v.boleta_no ?? v.taburete_no} ${v.nombre} ${v.telefono}`.toLowerCase().includes(q));
  const cantidad = (n: number) => `${n} ${unidad}${n === 1 ? "" : "s"}`;
  return (
    <section className="c-stools">
      <div className="row between">
        <h2>{titulo}</h2>
        <button className="on" onClick={() => alAbrir()}>{boton}</button>
      </div>
      <div className="c-summary">
        {cantidad(suma(ventas, (v) => v.personas))} · {ventas.length}{" "}
        {ventas.length === 1 ? "venta" : "ventas"} · Total {dinero(suma(ventas, (v) => v.total_cents))}{" "}
        · {dinero(suma(ventas, (v) => v.pagado_cents))} cobrados ·{" "}
        {dinero(suma(ventas, (v) => v.total_cents - v.pagado_cents))} pendientes
      </div>
      {ventas.length > 5 || q ? (
        <input type="search" placeholder="Nombre o teléfono" aria-label={`Buscar en ${titulo}`}
          value={busca} onChange={(e) => setBusca(e.target.value)} />
      ) : null}
      <div className="c-stoolList">
        {lista.toReversed().map((v) => (
          <button key={v.id} className="item" onClick={() => alAbrir(v)}>
            <span className={`num s${nivel(v)}`}>{letra}{v.boleta_no ?? v.taburete_no}</span>
            <span>
              {v.nombre}<br />
              <small>{cantidad(v.personas)} · {desglose(v.lineas)} · {v.dentro}/{v.personas} dentro</small>
            </span>
            <span className="right">
              {estados[nivel(v)]}<br /><small>Debe {dinero(v.total_cents - v.pagado_cents)}</small>
            </span>
          </button>
        ))}
        {lista.length ? null : <small>{ventas.length ? "Sin coincidencias" : vacio}</small>}
      </div>
    </section>
  );
}

function Encabezado() {
  return (
    <header>
      <strong>CIELO &nbsp; / &nbsp; 31 DIC 2026</strong>
      <h1>The Final Chapter</h1>
      <p>Mesas y taburetes &nbsp; · &nbsp; Santo Domingo</p>
      <small>8 personas por mesa &nbsp; · &nbsp; Taburetes independientes</small>
    </header>
  );
}

function Importacion({ resumen: r, ocupado, alConfirmar }: {
  resumen: ResumenImportacion; ocupado: boolean; alConfirmar: () => void;
}) {
  const nada = !r.nuevas.length && !r.precios && !r.movimientos;
  return (
    <>
      <div className="c-bill">
        <b>{r.nuevas.length} {r.nuevas.length === 1 ? "reserva nueva" : "reservas nuevas"}</b>
        Pagos: {r.pagos} por {dinero(r.monto_cents)} · Precios de mesa: {r.precios} · Historial: {r.movimientos}
      </div>
      {r.nuevas.map((f) => (
        <div key={f.id} className="log">
          {f.id} · {f.nombre}<br />
          <small>Total {dinero(f.total_cents)} · Abonado {dinero(f.pagado_cents)}</small>
        </div>
      ))}
      {r.conflictos.length ? (
        <div className="aviso error">
          No se importarán porque la mesa ya está ocupada:
          {r.conflictos.map((f) => (
            <div key={f.id}>{f.id} · {f.nombre} (ocupada por {f.ocupada_por})</div>
          ))}
        </div>
      ) : null}
      {r.existentes.length ? (
        <p>
          <small>
            {r.existentes.length} ya estaban en el sistema y no se duplican.
            {r.existentes.some((f) => f.cambio)
              ? ` Con montos distintos en la copia, revísalas a mano: ${r.existentes.filter((f) => f.cambio).map((f) => f.id).join(", ")}.`
              : ""}
          </small>
        </p>
      ) : null}
      <button className="on ancho" style={{ marginTop: 12 }} disabled={ocupado || nada} onClick={alConfirmar}>
        {nada ? "No hay nada nuevo que importar" : ocupado ? "Importando…" : "Confirmar importación"}
      </button>
    </>
  );
}
