import { saveSupplier } from "@/app/finanzas/actions";
import { SaveForm } from "@/components/finanzas/save-form";
import { SupplierFields } from "@/components/finanzas/supplier-fields";
import { expenseAccounts } from "@/lib/finanzas/load";

export default async function NewSupplierPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Nuevo suplidor</h1>
      <SaveForm action={saveSupplier.bind(null, null)} submit="Agregar suplidor" goTo="/finanzas/suplidores">
        <SupplierFields accounts={await expenseAccounts()} />
      </SaveForm>
    </div>
  );
}
