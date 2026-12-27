import { saveClient } from "@/app/finanzas/actions";
import { ClientFields } from "@/components/finanzas/client-fields";
import { SaveForm } from "@/components/finanzas/save-form";

export default function NewFinanceClientPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Nuevo cliente</h1>
      <SaveForm action={saveClient.bind(null, null)} submit="Crear cliente" goTo="/finanzas/clientes">
        <ClientFields />
      </SaveForm>
    </div>
  );
}
