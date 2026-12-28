import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { appMember, fail, noSession } from "@/lib/oficina/movil";
import { NO_PERMISSION } from "@/lib/oficina/shared";

type Db = Awaited<ReturnType<typeof createClient>>;
type Body = Record<string, unknown> & { action?: unknown };
// En las rutas sin [id], Next entrega `params` vacío.
type Context = { params: Promise<{ id?: string; mes?: string } | undefined> };

export class NotFound extends Error {}

// Rutas de la app según el rol. `db` lleva la sesión de la app,
// así que las reglas de la base de datos también se aplican.
type Run = (ctx: { db: Db; id: string; mes: string; body: Body }) => Promise<unknown>;
export const adminRoute = (run: Run) => roleRoute(["admin"], run);
export const financeRoute = (run: Run) => roleRoute(["admin", "finanzas"], run);

function roleRoute(roles: string[], run: Run) {
  return async (request: Request, { params }: Context) => {
    const me = await appMember(request);
    if (!me) return noSession();
    if (!roles.includes(me.role)) return fail(NO_PERMISSION, 403);
    const { id = "", mes = "" } = (await params) ?? {};
    if (id && !/^[0-9a-f-]{36}$/i.test(id)) return fail("Eso ya no existe.", 404);
    const body = request.method === "GET" ? {} : await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Datos inválidos.", 400);
    try {
      const result = await run({ db: await createClient(), id, mes, body: body as Body });
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (e) {
      if (e instanceof NotFound) return fail("Eso ya no existe.", 404);
      console.error("[movil]", e);
      return fail("Algo falló. Intenta de nuevo.", 500);
    }
  };
}

type Query<T> = PromiseLike<{ data: T; error: { message: string } | null }>;

// Un fallo de la base de datos nunca debe verse en la app como "no hay nada".
export async function rows<T>(query: Query<T[] | null>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// Para consultas que terminan en maybeSingle().
export async function one<T>(query: Query<T>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  if (!data) throw new NotFound();
  return data;
}

// Cambios y borrados que terminan en .select("id"): sin filas, no existía.
export async function changed(query: Query<{ id: string }[] | null>) {
  if (!(await rows(query)).length) throw new NotFound();
  return { ok: true };
}

// Respuesta de las acciones que comparte con la web.
export const result = (r: { error?: string | null; id?: string }) =>
  r.error ? fail(r.error, 422) : { ok: true, id: r.id ?? null };

export const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([id, name]) => ({ id, name }));
