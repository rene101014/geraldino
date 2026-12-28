import { load606 } from "@/lib/finanzas/load";
import { MONTH } from "@/lib/finanzas/shared";
import { isFinance } from "@/lib/auth/member";

export async function GET(req: Request) {
  const month = new URL(req.url).searchParams.get("mes") ?? "";
  if (!MONTH.test(month)) return new Response("Mes inválido", { status: 400 });
  // Las rutas no pasan por el layout: aquí se comprueba el permiso.
  if (!(await isFinance())) return new Response("No encontrado", { status: 404 });
  const report = await load606(month);
  if (!report.rncOk || !report.count || report.problems.length) return new Response("El reporte tiene datos por corregir", { status: 409 });
  return new Response(report.content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${report.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
