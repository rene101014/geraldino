import type { CrmAccount, CrmProject } from "@/lib/data/crm";
import { ACCOUNT_STATUS_LABELS, ACCOUNT_TYPE_LABELS, PROJECT_STATUS_LABELS } from "@/lib/data/crm";
import { GALLERY_STATUS_LABELS, GALLERY_TYPE_LABELS, type Gallery } from "@/lib/data/galleries";
import { QUOTE_STATUS_LABELS, type Quote } from "@/lib/data/quotes";
import { getSiteUrl } from "@/lib/seo/site-url";

// Lo que la app recibe de cada cosa. Se arma a mano para que nunca salga, por
// ejemplo, la contraseña cifrada de una galería.

export const accountCard = (a: CrmAccount) => ({
  id: a.id,
  name: a.name,
  type: a.type,
  typeLabel: ACCOUNT_TYPE_LABELS[a.type] ?? a.type,
  status: a.status,
  statusLabel: ACCOUNT_STATUS_LABELS[a.status] ?? a.status,
  parentId: a.parent_id,
  contactName: a.contact_name,
});

export const projectCard = (p: CrmProject) => ({
  id: p.id,
  title: p.title,
  description: p.description,
  serviceId: p.service_id,
  status: p.status,
  statusLabel: PROJECT_STATUS_LABELS[p.status] ?? p.status,
  startDate: p.start_date,
  dueDate: p.due_date,
  budget: p.budget_amount === null ? null : Number(p.budget_amount),
  currency: p.currency,
  notes: p.notes,
});

export const quoteCard = (q: Quote) => ({
  id: q.id,
  number: q.quote_number,
  title: q.title,
  accountId: q.account_id,
  clientName: q.client_name,
  status: q.status,
  statusLabel: QUOTE_STATUS_LABELS[q.status] ?? q.status,
  total: Number(q.total),
  currency: q.currency,
  createdAt: q.created_at,
  validUntil: q.valid_until,
});

export const galleryCard = (g: Gallery) => ({
  id: g.id,
  title: g.title,
  clientName: g.client_name,
  type: g.type,
  typeLabel: GALLERY_TYPE_LABELS[g.type] ?? g.type,
  status: g.status,
  statusLabel: GALLERY_STATUS_LABELS[g.status] ?? g.status,
  isPrivate: g.visibility === "private",
  createdAt: g.created_at,
  url: `${getSiteUrl()}/g/${g.token}`,
});
