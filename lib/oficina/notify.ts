import { getSiteUrl } from "@/lib/seo/site-url";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Aviso por correo (Brevo transaccional). Devuelve false si no salió: el
// trabajo sigue su curso y queda anotado en el historial.
export async function sendNotice(n: {
  to: string;
  subject: string;
  lines: string[];
  button: { label: string; path: string };
}): Promise<boolean> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return false;
  const url = `${getSiteUrl()}${n.button.path}`;
  const html = `<!DOCTYPE html><html lang="es"><body style="margin:0;padding:32px 16px;background:#f4f4f2;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a1a"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px"><p style="margin:0 0 20px;font-weight:700;font-size:18px">Geraldino</p>${n.lines
    .filter(Boolean)
    .map((l) => `<p style="margin:0 0 14px;font-size:16px;line-height:24px;white-space:pre-line">${esc(l)}</p>`)
    .join("")}<p style="margin:26px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#f4662a;color:#fff;text-decoration:none;font-weight:600;padding:13px 24px;border-radius:8px">${esc(n.button.label)}</a></p></div></body></html>`;
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: "Geraldino", email: "hola@geraldinodr.com" },
        to: [{ email: n.to }],
        subject: n.subject,
        htmlContent: html,
        textContent: [...n.lines, url].join("\n\n"),
      }),
    });
    if (!res.ok) console.error("[oficina] correo:", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("[oficina] correo:", e);
    return false;
  }
}
