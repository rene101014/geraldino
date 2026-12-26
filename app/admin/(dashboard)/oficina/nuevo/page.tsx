import { createClient } from "@/lib/supabase/server";
import { JobForm } from "@/components/oficina/job-form";

export default async function NewJobPage() {
  const supabase = await createClient();
  const [accounts, team] = await Promise.all([
    supabase.from("crm_accounts").select("id, name").order("name"),
    supabase.from("team_members").select("*").order("name"),
  ]);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Nuevo trabajo</h1>
      <JobForm accounts={accounts.data ?? []} team={team.data ?? []} />
    </div>
  );
}
