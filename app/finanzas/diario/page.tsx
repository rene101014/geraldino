import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/data/crm";
import { unwrap } from "@/lib/data/fetch-or-throw";
import { formatDate } from "@/lib/finanzas/shared";
import { todayRD } from "@/lib/oficina/shared";
import { createClient } from "@/lib/supabase/server";

const PAGE = 1000;

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const { mes } = await searchParams;
  const month = typeof mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : todayRD().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;

  const db = await createClient();
  const [entriesRes, accountsRes] = await Promise.all([
    db.from("journal_entries").select("*").gte("entry_date", `${month}-01`).lt("entry_date", next).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(PAGE),
    db.from("ledger_accounts").select("id, code, name"),
  ]);
  const entries = unwrap(entriesRes, "el diario") ?? [];
  const accounts = new Map((unwrap(accountsRes, "las cuentas") ?? []).map((a) => [a.id, a]));
  // Por tandas: un asiento lleva pocas líneas y la base devuelve hasta 1000.
  const chunks = Array.from({ length: Math.ceil(entries.length / 100) }, (_, k) => entries.slice(k * 100, k * 100 + 100).map((e) => e.id));
  const lines = (await Promise.all(chunks.map((ids) => db.from("journal_lines").select("*").in("entry_id", ids).order("id")))).flatMap(
    (r) => unwrap(r, "los asientos") ?? [],
  );

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Diario</h1>
        <p className="mt-1 text-sm text-muted-foreground">Cada factura, cobro y nota de crédito se anota aquí sola, en pesos.</p>
      </div>
      <form className="flex gap-2">
        <Input name="mes" type="month" aria-label="Mes" defaultValue={month} className="max-w-48" />
        <Button type="submit" variant="outline">Ver mes</Button>
      </form>
      {entries.length === PAGE ? <p className="text-sm">Este mes tiene más de {PAGE} asientos: solo salen los más recientes.</p> : null}
      {entries.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {entries.map((e) => (
            <li key={e.id} className="space-y-2 p-4 text-sm">
              <p className="font-medium">{e.memo}</p>
              <p className="text-muted-foreground">{formatDate(e.entry_date)}</p>
              <table className="w-full">
                <thead className="sr-only"><tr><th>Cuenta</th><th>Debe</th><th>Haber</th></tr></thead>
                <tbody>
                  {lines.filter((l) => l.entry_id === e.id).sort((a, b) => Number(b.debit > 0) - Number(a.debit > 0)).map((l) => (
                    <tr key={l.id}>
                      <td className={l.credit ? "py-0.5 pl-6" : "py-0.5"}>{accounts.get(l.ledger_account_id)?.code} {accounts.get(l.ledger_account_id)?.name}</td>
                      <td className="w-28 text-right tabular-nums">{l.debit ? formatMoney(l.debit, "DOP") : ""}</td>
                      <td className="w-28 text-right tabular-nums">{l.credit ? formatMoney(l.credit, "DOP") : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No hay movimientos en este mes.</p>
      )}
    </div>
  );
}
