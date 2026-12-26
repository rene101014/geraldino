import { getValidAccessToken } from "@/lib/google/oauth";

// Escritura en Drive para la oficina. Con el permiso drive.file solo podemos
// tocar carpetas y archivos creados por esta app.

const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const ID = /^[a-zA-Z0-9_-]+$/;

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  parents?: string[];
  trashed?: boolean;
};

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await getValidAccessToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Drive ${res.status}: ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

async function findFolder(q: string): Promise<string | null> {
  const params = new URLSearchParams({
    q: `${q} and mimeType = '${FOLDER}' and trashed = false`,
    fields: "files(id)",
    orderBy: "createdTime",
    pageSize: "1",
  });
  const data = await api<{ files: { id: string }[] }>(`${FILES}?${params}`);
  return data.files[0]?.id ?? null;
}

export async function createFolder(
  name: string,
  parentId?: string,
  key?: string,
): Promise<string> {
  const data = await api<{ id: string }>(`${FILES}?fields=id`, {
    method: "POST",
    body: JSON.stringify({
      name,
      mimeType: FOLDER,
      ...(parentId ? { parents: [parentId] } : {}),
      ...(key ? { appProperties: { oficina: key } } : {}),
    }),
  });
  return data.id;
}

// Busca por una marca interna (no por nombre): René puede renombrar o mover
// la carpeta en Drive y la app la sigue encontrando.
export async function ensureFolder(
  key: string,
  name: string,
  parentId?: string,
): Promise<string> {
  const q = `appProperties has { key='oficina' and value='${key.replace(/[\\']/g, "")}' }`;
  return (await findFolder(q)) ?? createFolder(name, parentId, key);
}

export async function getFile(id: string): Promise<DriveFile> {
  if (!ID.test(id)) throw new Error("ID de archivo inválido");
  return api<DriveFile>(
    `${FILES}/${id}?fields=id,name,mimeType,size,parents,trashed`,
  );
}

export async function folderHasFiles(folderId: string): Promise<boolean> {
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false`,
    fields: "files(id)",
    pageSize: "1",
  });
  const data = await api<{ files: unknown[] }>(`${FILES}?${params}`);
  return data.files.length > 0;
}

export async function trashFile(id: string): Promise<void> {
  await api(`${FILES}/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ trashed: true }),
  });
}

// Abre una subida reanudable. El navegador manda los bytes directo a Google
// con la URL devuelta: los videos grandes nunca pasan por Vercel.
export async function startUpload(
  file: { name: string; mimeType: string; size: number },
  folderId: string,
  origin: string,
): Promise<string> {
  const token = await getValidAccessToken();
  const res = await fetch(`${UPLOAD}?uploadType=resumable&fields=id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": file.mimeType,
      "X-Upload-Content-Length": String(file.size),
      Origin: origin, // Google habilita CORS solo para este origen
    },
    body: JSON.stringify({ name: file.name, parents: [folderId] }),
  });
  const url = res.headers.get("location");
  if (!res.ok || !url) {
    throw new Error(`Drive no abrió la subida: ${res.status} ${await res.text()}`);
  }
  return url;
}

type Permission = { id: string; type: string; role: string; emailAddress?: string };

// Deja la carpeta compartida exactamente con estas personas (más el dueño).
// Devuelve los correos con los que Google no permitió compartir.
export async function syncFolderAccess(
  folderId: string,
  people: { email: string; role: "reader" | "writer" }[],
): Promise<string[]> {
  const base = `${FILES}/${folderId}/permissions`;
  const { permissions } = await api<{ permissions: Permission[] }>(
    `${base}?fields=permissions(id,type,role,emailAddress)&pageSize=100`,
  );
  const users = permissions.filter((p) => p.type === "user" && p.role !== "owner");
  const same = (p: Permission, t: { email: string; role: string }) =>
    p.emailAddress?.toLowerCase() === t.email.toLowerCase() && p.role === t.role;

  for (const p of users) {
    if (!people.some((t) => same(p, t))) {
      await api(`${base}/${p.id}`, { method: "DELETE" });
    }
  }
  const failed: string[] = [];
  for (const t of people) {
    if (users.some((p) => same(p, t))) continue;
    try {
      await api(`${base}?sendNotificationEmail=false`, {
        method: "POST",
        body: JSON.stringify({ type: "user", role: t.role, emailAddress: t.email }),
      });
    } catch (e) {
      console.error("[oficina] compartir carpeta:", e);
      failed.push(t.email);
    }
  }
  return failed;
}

export async function shareWithLink(folderId: string): Promise<void> {
  await api(`${FILES}/${folderId}/permissions`, {
    method: "POST",
    body: JSON.stringify({ type: "anyone", role: "reader" }),
  });
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
