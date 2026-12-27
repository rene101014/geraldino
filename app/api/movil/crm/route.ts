import { createAccount } from "@/app/admin/(dashboard)/crm/actions";
import { adminRoute, result, rows } from "@/lib/movil/admin";
import { accountCard } from "@/lib/movil/cards";
import { toFormData } from "@/lib/oficina/movil";

export const GET = adminRoute(async ({ db }) => ({
  accounts: (await rows(db.from("crm_accounts").select("*").order("name"))).map(accountCard),
}));

export const POST = adminRoute(async ({ body }) =>
  result(await createAccount({ error: null, success: false }, toFormData(body))),
);
