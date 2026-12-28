import { markSent606, unmarkSent606 } from "@/app/finanzas/actions";
import { load606 } from "@/lib/finanzas/load";
import { MONTH } from "@/lib/finanzas/shared";
import { financeRoute, result, rows } from "@/lib/movil/admin";
import { fail } from "@/lib/oficina/movil";
import { todayRD } from "@/lib/oficina/shared";

export const GET = financeRoute(async ({ db, mes }) => {
  if (!MONTH.test(mes)) return fail("Ese mes no es válido.", 400);
  const [r, sent] = await Promise.all([load606(mes), rows(db.from("dgii_reports").select("*").eq("period", `${mes}-01`))]);
  const ready = r.rncOk && !r.problems.length;
  return {
    rncOk: r.rncOk,
    count: r.count,
    repeated: r.repeated,
    withoutNcf: r.withoutNcf,
    totals: r.totals,
    problems: r.problems.map((p) => ({ expense: p.id, supplier: p.supplier, message: p.message })),
    over: mes < todayRD().slice(0, 7),
    ready,
    fileName: r.fileName,
    content: ready && r.count ? r.content : null,
    sentAt: sent[0]?.sent_at ?? null,
    changed: !!sent[0] && sent[0].content !== r.content,
  };
});

export const POST = financeRoute(async ({ mes, body }) => {
  if (body.action === "enviado") return result(await markSent606(mes));
  if (body.action === "no_enviado") return result(await unmarkSent606(mes));
  return fail("Datos inválidos.", 400);
});
