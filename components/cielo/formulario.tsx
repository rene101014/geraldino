"use client";

import { useRef, useState } from "react";
import { ErrorCielo, llamar } from "@/lib/cielo/api";
import type { Mesa, Venta } from "@/lib/cielo/tipos";
import { aCentavos, BANCOS, conBanco, desglose, dinero, etiqueta, fechaHora, METODOS } from "@/lib/cielo/util";

type Props = {
  mesa?: Mesa;
  boleta?: boolean;
  /** Versión que se está editando. */
  venta?: Venta;
  /** La misma venta según el último dato sincronizado. */
  actual?: Venta;
  alTerminar: (mensaje: string) => Promise<void>;
  alCambiar: () => Promise<void>;
  alRefrescar: () => Promise<void>;
};

export function Formulario({ mesa, boleta, venta, actual, alTerminar, alCambiar, alRefrescar }: Props) {
  const [precio, setPrecio] = useState(String((venta?.base_cents ?? mesa?.precio_cents ?? 0) / 100));
  const [lineas, setLineas] = useState(
    venta?.lineas.length
      ? venta.lineas.map((l, i) => ({ k: i, cantidad: String(l.cantidad), precio: String(l.precio_cents / 100) }))
      : [{ k: 0, cantidad: "1", precio: "" }],
  );
  const [nombre, setNombre] = useState(venta?.nombre ?? "");
  const [telefono, setTelefono] = useState(venta?.telefono ?? "");
  const [personas, setPersonas] = useState(String(venta?.personas ?? 8));
  const [nota, setNota] = useState(venta?.nota ?? "");
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState("");
  const [banco, setBanco] = useState("");
  const [otroBanco, setOtroBanco] = useState("");
  const [referencia, setReferencia] = useState("");
  const [error, setError] = useState<ErrorCielo | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Una operación conserva su identificador mientras no se confirme: si se cae
  // la señal y se reintenta, el servidor reconoce que es la misma.
  const ops = useRef(new Map<string, string>());
  const enCurso = useRef(false);
  const opDe = (clave: string) => {
    if (!ops.current.has(clave)) ops.current.set(clave, crypto.randomUUID());
    return ops.current.get(clave)!;
  };
  const ejecutar = async (clave: string, f: (op: string) => Promise<void>) => {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    setError(null);
    try {
      await f(opDe(clave));
      ops.current.delete(clave);
    } catch (err) {
      setError(err instanceof ErrorCielo ? err : new ErrorCielo("Algo falló. Intenta de nuevo.", "red"));
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  };

  const grupos = lineas.map((l) => ({ cantidad: Number(l.cantidad), precio_cents: aCentavos(l.precio) }));
  const extra = (venta?.extra_cantidad ?? 0) * (venta?.extra_precio_cents ?? 0);
  const base = mesa ? aCentavos(precio) : grupos.reduce((a, g) => a + g.cantidad * g.precio_cents, 0);
  const total = base + extra;
  const pagado = venta?.pagado_cents ?? 0;
  const pago = aCentavos(monto);
  const saldo = total - pagado - pago;
  const cupo = mesa ? 8 + (venta?.extra_cantidad ?? 0) : grupos.reduce((a, g) => a + g.cantidad, 0);
  const id = mesa?.id ?? (venta ? etiqueta(venta) : boleta ? "Boletas" : "Taburetes");
  const unidad = (n: number) => (boleta ? "boleta" : "taburete") + (n === 1 ? "" : "s");
  const vieja = venta && (!actual || actual.version !== venta.version);
  const dentro = actual?.dentro ?? venta?.dentro ?? 0;
  const reservado = actual?.personas ?? venta?.personas ?? 0;

  const destino = (banco === "Otro" ? otroBanco : banco).trim();

  const guardar = () => {
    if (saldo < 0) {
      setError(new ErrorCielo("El pago supera el saldo pendiente.", "validacion"));
      return;
    }
    if (pago && !metodo) {
      setError(new ErrorCielo("Selecciona el método de pago.", "validacion"));
      return;
    }
    if (pago && banco === "Otro" && !destino) {
      setError(new ErrorCielo("Escribe el nombre del banco.", "validacion"));
      return;
    }
    if (pago && !confirm(`¿Registrar ${dinero(pago)} en ${id} por ${metodo}${destino ? ` · ${destino}` : ""}?`)) return;
    void ejecutar("guardar", async (op) => {
      const r = await llamar<{ etiqueta: string }>("cielo_guardar_venta", {
        p_op: op,
        p_datos: {
          venta_id: venta?.id ?? null,
          mesa_id: mesa?.id ?? null,
          ...(boleta ? { tipo: "boleta" } : {}),
          version: venta?.version ?? null,
          nombre, telefono, nota,
          ...(mesa ? { personas: Number(personas), base_cents: base } : { lineas: grupos }),
          pago: pago ? { monto_cents: pago, metodo, referencia: conBanco(destino, referencia) } : null,
        },
      });
      await alTerminar(`${r.etiqueta} · ${nombre}: ${pago ? `pago de ${dinero(pago)} registrado.` : "guardado."}`);
    });
  };

  const entrada = (n: number) =>
    void ejecutar(`entrada${n}`, async (op) => {
      await llamar("cielo_registrar_entrada", { p_op: op, p_venta: venta!.id, p_cantidad: n });
      await alCambiar();
    });

  return (
    <>
      {vieja && !ocupado ? (
        <div className="aviso" role="status">
          Otra persona cambió esta reserva.{" "}
          <button type="button" onClick={alRefrescar}>Ver datos actualizados</button>
        </div>
      ) : null}

      {venta ? (
        <div className="row between paso" style={{ marginBottom: 14 }}>
          <button type="button" disabled={ocupado || dentro <= 0} aria-label="Descontar una entrada"
            onClick={() => confirm("¿Descontar 1 persona?") && entrada(-1)}>−1</button>
          <b aria-live="polite">{dentro} / {reservado}<br /><small>dentro</small></b>
          <button type="button" className="on" disabled={ocupado || dentro >= reservado} onClick={() => entrada(1)}>
            +1 entrada
          </button>
          {reservado - dentro > 1 ? (
            <button type="button" disabled={ocupado} onClick={() => entrada(reservado - dentro)}>
              Todos (+{reservado - dentro})
            </button>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={(e) => { e.preventDefault(); guardar(); }}>
        {mesa ? (
          <div className="row">
            <label>Precio de la mesa (RD$)
              <input required type="number" inputMode="decimal" min="0" step=".01" value={precio}
                onChange={(e) => setPrecio(e.target.value)} />
            </label>
            {venta ? null : (
              <button type="button" disabled={ocupado || base === mesa.precio_cents || precio === "" || base < 0}
                onClick={() => {
                  if ((nombre || telefono || nota || pago) && !confirm("Solo se guardará el precio de la mesa. ¿Descartar los otros campos?")) return;
                  void ejecutar("precio", async (op) => {
                    await llamar("cielo_precio_mesa", {
                      p_op: op, p_mesa: mesa.id, p_version: mesa.version, p_precio_cents: base,
                    });
                    await alTerminar(`${mesa.id}: precio ${dinero(base)}.`);
                  });
                }}>
                Guardar solo precio
              </button>
            )}
          </div>
        ) : (
          <>
            {lineas.map((l, i) => {
              const cambiar = (c: Partial<typeof l>) =>
                setLineas((ls) => ls.map((o) => (o.k === l.k ? { ...o, ...c } : o)));
              return (
                <div key={l.k} className="row tier">
                  <label>Cantidad
                    <input required type="number" inputMode="numeric" min="1" max="500" step="1" value={l.cantidad}
                      onChange={(e) => cambiar({ cantidad: e.target.value })} />
                  </label>
                  <label>Precio por unidad (RD$)
                    <input required type="number" inputMode="decimal" min="0" step=".01" value={l.precio}
                      onChange={(e) => cambiar({ precio: e.target.value })} />
                  </label>
                  {i ? (
                    <button type="button" className="remove"
                      onClick={() => setLineas((ls) => ls.filter((o) => o.k !== l.k))}>Quitar</button>
                  ) : null}
                </div>
              );
            })}
            <button type="button" style={{ marginBottom: 12 }}
              onClick={() => setLineas((ls) => [...ls, { k: Math.max(...ls.map((o) => o.k)) + 1, cantidad: "1", precio: "" }])}>
              + Agregar otro precio
            </button>
          </>
        )}

        {extra ? (
          <small>Reserva anterior con {venta?.extra_cantidad} taburetes incluidos · {dinero(extra)}</small>
        ) : null}

        <div className="c-bill" aria-live="polite">
          <div className="row between"><span>Total {dinero(total)}</span><span>Abonado {dinero(pagado)}</span></div>
          <b className={saldo < 0 ? "danger" : ""}>
            {saldo < 0 ? "Exceso de pago " : "Saldo pendiente "}{dinero(Math.abs(saldo))}
          </b>
          <small>{mesa ? `Capacidad · ${cupo} personas` : `${cupo} ${unidad(cupo)} · ${desglose(grupos)}`}</small>
        </div>

        <div className="row">
          <label>{boleta ? "Comprador" : "Cliente"}
            <input required maxLength={100} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label>Teléfono
            <input type="tel" maxLength={40} autoComplete="off" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          </label>
        </div>
        {mesa ? (
          <label>Personas previstas
            <input required type="number" inputMode="numeric" min={Math.max(1, dentro)} max={cupo} value={personas}
              onChange={(e) => setPersonas(e.target.value)} />
          </label>
        ) : null}
        <label>Notas
          <textarea rows={2} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
        <label>Nuevo pago (RD$)
          <input type="number" inputMode="decimal" min="0" step=".01" placeholder="0" value={monto}
            onChange={(e) => setMonto(e.target.value)} />
        </label>
        <small>Método de pago</small>
        <div className="methods">
          {METODOS.map((m) => (
            <label key={m}>
              <input type="radio" name="metodo" checked={metodo === m} onChange={() => setMetodo(m)} />{m}
            </label>
          ))}
        </div>
        <label>Banco donde se depositó
          <select value={banco} onChange={(e) => setBanco(e.target.value)}>
            <option value="">Sin banco</option>
            {BANCOS.map((b) => <option key={b}>{b}</option>)}
            <option>Otro</option>
          </select>
        </label>
        {banco === "Otro" ? (
          <label>Nombre del banco
            <input maxLength={40} value={otroBanco} onChange={(e) => setOtroBanco(e.target.value)} />
          </label>
        ) : null}
        <label>Referencia
          <input maxLength={150} value={referencia} onChange={(e) => setReferencia(e.target.value)} />
        </label>

        {error ? (
          <div className="aviso error" role="alert" ref={(el) => el?.scrollIntoView({ block: "center" })}>
            {error.message}{" "}
            {error.tipo === "conflicto" ? (
              <button type="button" onClick={alRefrescar}>Ver datos actualizados</button>
            ) : null}
          </div>
        ) : null}
        <button className="on ancho" disabled={ocupado}>
          {ocupado ? "Guardando…" : venta ? "Guardar cambios" : mesa ? "Registrar reserva" : "Registrar venta"}
        </button>
      </form>

      {venta?.pagos.map((p) => (
        <div key={p.id} className="log">
          <span className={p.anulado_en ? "anulado" : ""}>
            {dinero(p.monto_cents)} · {p.metodo} {p.referencia}
          </span>
          <br />
          <small>{fechaHora(p.fecha)} · {p.usuario}</small>{" "}
          {p.anulado_en ? (
            <small className="danger">
              <br />Anulado por {p.anulado_usuario} · {fechaHora(p.anulado_en)} · {p.anulado_motivo}
            </small>
          ) : (
            <ConMotivo boton="Anular" confirmar="Anular pago" ocupado={ocupado}
              texto={`Motivo para anular ${dinero(p.monto_cents)} en ${id} (solo corrige el registro)`}
              alConfirmar={(motivo) => void ejecutar(`anular${p.id}${motivo}`, async (op) => {
                await llamar("cielo_anular_pago", { p_op: op, p_pago: p.id, p_motivo: motivo });
                await alTerminar(`${id}: pago de ${dinero(p.monto_cents)} anulado.`);
              })} />
          )}
        </div>
      ))}

      {venta ? (
        <>
          <hr />
          {pagado || dentro ? (
            <small>
              {pagado
                ? `Para cancelar ${boleta ? "esta venta" : "esta reserva"}, primero anula sus pagos (${dinero(pagado)}).`
                : `No se puede cancelar: ya ${dentro === 1 ? "entró 1 persona" : `entraron ${dentro} personas`}.`}
            </small>
          ) : (
            <ConMotivo boton={boleta ? "Cancelar venta" : "Cancelar reserva"} confirmar="Sí, cancelar" ocupado={ocupado}
              texto={boleta
                ? `Motivo para cancelar las boletas de ${venta.nombre}`
                : `Motivo para cancelar la reserva de ${venta.nombre}${mesa ? ` y liberar ${id}` : ""}`}
              alConfirmar={(motivo) => void ejecutar(`cancelar${motivo}`, async (op) => {
                await llamar("cielo_cancelar_venta", {
                  p_op: op, p_venta: venta.id, p_version: venta.version, p_motivo: motivo,
                });
                await alTerminar(`${id}: ${boleta ? "venta" : "reserva"} cancelada.`);
              })} />
          )}
        </>
      ) : null}
    </>
  );
}

// Pide el motivo dentro de la página. Con prompt() no pasaba nada, ni un aviso,
// si se dejaba vacío o si el navegador bloqueaba la ventana.
function ConMotivo({ boton, confirmar, texto, ocupado, alConfirmar }: {
  boton: string; confirmar: string; texto: string; ocupado: boolean; alConfirmar: (motivo: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [falta, setFalta] = useState(false);
  if (!abierto) {
    return <button type="button" className="danger" disabled={ocupado} onClick={() => setAbierto(true)}>{boton}</button>;
  }
  return (
    <form noValidate className="aviso" ref={(el) => el?.scrollIntoView({ block: "nearest" })} onSubmit={(e) => {
      e.preventDefault();
      const limpio = motivo.trim();
      setFalta(limpio.length < 3);
      if (limpio.length >= 3) alConfirmar(limpio);
    }}>
      <label>{texto}
        <input autoFocus maxLength={300} value={motivo} aria-invalid={falta} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {falta ? <p className="danger" role="alert">Escribe el motivo (al menos 3 letras).</p> : null}
      <div className="row">
        <button className="danger" disabled={ocupado}>{ocupado ? "Un momento…" : confirmar}</button>
        <button type="button" disabled={ocupado} onClick={() => setAbierto(false)}>Volver</button>
      </div>
    </form>
  );
}
