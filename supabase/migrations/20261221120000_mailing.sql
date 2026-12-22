-- Módulo Mailing: correos de email marketing armados con IA y enviados por Brevo.
-- Multimarca: cada marca (las fiestas, la casa productora, clientes) tiene su
-- guía de estilo, remitente y su propia cuenta de Brevo. La API key de Brevo
-- NUNCA se guarda aquí: la fila solo guarda el NOMBRE de la variable de
-- entorno de Vercel que la contiene (BREVO_API_KEY o BREVO_API_KEY_<MARCA>).

-- =====================================================================
-- 1. Marcas
-- =====================================================================
create table public.mail_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Guía de estilo y tono que la IA sigue al escribir y diseñar.
  style_guide text not null default '',
  -- Un correo de ejemplo de la marca (HTML) que la IA usa como referencia.
  example_html text,
  sender_name text not null,
  sender_email text not null,
  reply_to text,
  -- Nombre de la variable de entorno con la API key de Brevo de esta marca.
  brevo_key_env text not null default 'BREVO_API_KEY'
    check (brevo_key_env ~ '^BREVO_API_KEY(_[A-Z0-9]+)?$'),
  -- Lista de Brevo que se propone por defecto al enviar.
  default_list_id integer,
  -- Correo al que se mandan las pruebas.
  test_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- 2. Correos (borradores con su conversación con la IA)
-- =====================================================================
create table public.mail_drafts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.mail_brands(id) on delete restrict,
  title text not null default 'Correo nuevo',
  -- Conversación: [{role: 'user'|'assistant', text, images?: string[], at}]
  messages jsonb not null default '[]'::jsonb,
  subject text,
  preview_text text,
  html text,
  -- Campaña creada en Brevo para este correo (se crea al mandar la primera prueba o al enviar).
  brevo_campaign_id integer,
  list_id integer,
  status text not null default 'borrador'
    check (status in ('borrador', 'programada', 'enviada')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  -- Costo acumulado de la IA para este correo, en USD (estimado por tokens).
  ai_cost_usd numeric(10, 4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index mail_drafts_brand_idx on public.mail_drafts (brand_id);
create index mail_drafts_updated_idx on public.mail_drafts (updated_at desc);

create trigger trg_mail_brands_updated_at
  before update on public.mail_brands
  for each row execute function public.set_updated_at();

create trigger trg_mail_drafts_updated_at
  before update on public.mail_drafts
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 3. RLS: admin autenticado con acceso total; público (anon) sin acceso.
-- =====================================================================
alter table public.mail_brands enable row level security;
alter table public.mail_drafts enable row level security;

create policy "admin_full_mail_brands" on public.mail_brands
  for all to authenticated using (true) with check (true);
create policy "admin_full_mail_drafts" on public.mail_drafts
  for all to authenticated using (true) with check (true);

grant all on public.mail_brands, public.mail_drafts
  to authenticated, service_role;

-- =====================================================================
-- 4. Bucket público para imágenes de los correos (flyers, logos)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mailing', 'mailing', true, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "public_read_mailing" on storage.objects
  for select to public using (bucket_id = 'mailing');
create policy "admin_insert_mailing" on storage.objects
  for insert to authenticated with check (bucket_id = 'mailing');
create policy "admin_update_mailing" on storage.objects
  for update to authenticated using (bucket_id = 'mailing');
create policy "admin_delete_mailing" on storage.objects
  for delete to authenticated using (bucket_id = 'mailing');

-- =====================================================================
-- 5. Marca inicial: las fiestas (lista 3 = "PROVENZA - Asistentes previos")
-- =====================================================================
insert into public.mail_brands
  (name, style_guide, example_html, sender_name, sender_email, reply_to,
   brevo_key_env, default_list_id, test_email)
values (
  'Fiestas René Geraldino',
  $guia$Marca de las fiestas de René Geraldino (con Raymond Smith como coproductor en algunas).
Público: gente joven de Santo Domingo (RD) que ya fue a nuestras fiestas. Hablamos como un pana: "Klk", tuteo, frases cortas, nada corporativo. Español dominicano natural, sin exagerar la jerga.
Estilo visual: elegante y oscuro. Fondo casi negro (#0d0c0a), tarjetas #17150f, dorado #d2b682 (oscuro #a88d5c), texto #d9d3c7. Títulos en serif (Georgia), texto en sans-serif del sistema. Botón principal dorado con texto oscuro.
Estructura típica: flyer arriba (enlazado), titular corto de dos líneas con la segunda en dorado e itálica, un párrafo, la oferta en una tarjeta con borde dorado, botón, cierre "Nos vemos el ..." y la firma con los logos.
Llamado a la acción: casi siempre WhatsApp 829-360-2012 (https://wa.me/18293602012?text=... con un mensaje ya escrito) o la compra de boletas en PURPL.
Firma (logos René Geraldino + Raymond Smith): https://img.mailinblue.com/11975895/images/content_library/original/6b20056a55be12a262353504.png
Pie: dirección del lugar y el enlace de baja {{ unsubscribe }} ("No quiero recibir más").$guia$,
  $ejemplo$<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>The Final Chapter · Mesas</title>
<style>
  @media only screen and (max-width: 620px) {
    .container { width: 100% !important; }
    .px { padding-left: 22px !important; padding-right: 22px !important; }
    .h1 { font-size: 36px !important; line-height: 40px !important; }
    .col { display: block !important; width: 100% !important; box-sizing: border-box; }
  }
</style>
</head>
<body style="margin:0; padding:0; background-color:#000000;">

<div style="display:none; max-height:0; overflow:hidden; opacity:0; color:#000000;">
  Mesa para 8 en Cielo a RD$27,000 en vez de RD$30,000. Solo por este correo, hasta el 28 de diciembre.
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#000000;">
<tr><td align="center">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px; background-color:#0d0c0a;">

  <!-- Barra exclusiva -->
  <tr><td align="center" style="background-color:#d2b682; padding:10px 20px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:12px; font-weight:bold; letter-spacing:3px; color:#0d0c0a; text-transform:uppercase;">
    Solo por este correo &middot; Válido hasta el 28 de diciembre
  </td></tr>

  <!-- Flyer -->
  <tr><td style="padding:0;">
    <a href="https://wa.me/18293602012?text=Klk%2C%20me%20lleg%C3%B3%20el%20correo%20de%20The%20Final%20Chapter.%20Quiero%20mi%20mesa%20con%20el%2010%25%20de%20descuento.%20M%C3%A1ndame%20el%20mapa%20y%20las%20que%20quedan." target="_blank" style="text-decoration:none;">
      <img src="https://panel.purpl.do/public/eventImage/6b19e387c70f717a6be26317.webp" width="600" alt="The Final Chapter · Cielo · Jueves 31 de diciembre" style="display:block; width:100%; max-width:600px; height:auto; border:0;">
    </a>
  </td></tr>

  <!-- Gancho -->
  <tr><td class="px" style="padding:40px 48px 0 48px;">
    <div class="h1" style="font-family:Georgia, 'Times New Roman', serif; font-size:42px; line-height:46px; color:#ffffff; margin:0 0 22px 0;">
      Tú armas el grupo.<br><span style="color:#d2b682; font-style:italic;">Nosotros te bajamos el 10%.</span>
    </div>
    <p style="margin:0 0 16px 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:16px; line-height:26px; color:#d9d3c7;">Klk. Como estás en nuestra lista, te tenemos algo que no vamos a publicar en ningún lado: <strong style="color:#ffffff;">10% de descuento en tu mesa</strong> para The Final Chapter, este 31 de diciembre en Cielo. <strong style="color:#ffffff;">Válido hasta el 28 de diciembre.</strong></p>
  </td></tr>

  <!-- Oferta -->
  <tr><td class="px" style="padding:28px 40px 0 40px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#17150f; border:1px solid #a88d5c; border-radius:10px;">
      <tr><td align="center" style="padding:30px 28px 8px 28px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;">
        <div style="font-size:14px; color:#d2b682; letter-spacing:2px; text-transform:uppercase;">Mesa para 8</div>
        <div style="font-size:20px; color:#6f695f; text-decoration:line-through; padding-top:10px;">RD$30,000</div>
        <div style="font-family:Georgia, 'Times New Roman', serif; font-size:52px; line-height:58px; color:#ffffff;">RD$27,000</div>
        <div style="font-size:15px; color:#d9d3c7; padding-top:4px;">Sale a <strong style="color:#d2b682;">RD$3,375 por cabeza</strong>, entrada incluida</div>
      </td></tr>
      <tr><td style="padding:22px 28px 0 28px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #2e2a20;">
          <tr><td style="padding:18px 0 0 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:15px; line-height:26px; color:#d9d3c7;">
            ✓&nbsp; 8 entradas<br>
            ✓&nbsp; RD$25,000 en consumibles<br>
            ✓&nbsp; Mesa en el Rooftop o en el Room<br>
            ✓&nbsp; Llegan todos juntos después de la cena
          </td></tr>
        </table>
      </td></tr>
      <tr><td align="center" style="padding:26px 28px 0 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
          <tr><td bgcolor="#d2b682" style="background-color:#d2b682; border-radius:6px;">
            <a href="https://wa.me/18293602012?text=Klk%2C%20me%20lleg%C3%B3%20el%20correo%20de%20The%20Final%20Chapter.%20Quiero%20mi%20mesa%20con%20el%2010%25%20de%20descuento.%20M%C3%A1ndame%20el%20mapa%20y%20las%20que%20quedan." target="_blank" style="display:inline-block; padding:16px 34px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:16px; font-weight:bold; color:#0d0c0a; text-decoration:none;">Apartar mi mesa con el 10%</a>
          </td></tr>
        </table>
      </td></tr>
      <tr><td align="center" style="padding:14px 28px 28px 28px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:13px; line-height:20px; color:#8c857a;">
        Por WhatsApp al 829-360-2012 · Te mandamos el mapa y las mesas que quedan.
      </td></tr>
    </table>
  </td></tr>

  <!-- Cómo funciona -->
  <tr><td class="px" style="padding:36px 48px 0 48px;">
    <p style="margin:0 0 16px 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:16px; line-height:26px; color:#d9d3c7;"><strong style="color:#ffffff;">¿Cómo funciona?</strong> Tú apartas la mesa, cada quien te pasa lo suyo y listo. El descuento es solo para quien recibe este correo, vale hasta el <strong style="color:#ffffff;">lunes 28 de diciembre</strong> y mientras queden mesas. Las mejores se van primero.</p>
  </td></tr>

  <!-- Firma -->
  <tr><td class="px" align="center" style="padding:32px 48px 0 48px;">
    <p style="margin:0 0 20px 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:16px; line-height:24px; color:#d9d3c7; text-align:center;">Nos vemos el 31 de diciembre.</p>
    <img src="https://img.mailinblue.com/11975895/images/content_library/original/6b20056a55be12a262353504.png" width="300" height="80" alt="René Geraldino · Raymond Smith" style="display:block; margin:0 auto; border:0; width:300px; max-width:100%; height:auto;">
  </td></tr>

  <!-- Footer -->
  <tr><td class="px" style="padding:36px 48px 36px 48px;">
    <p style="margin:0; padding-top:18px; border-top:1px solid #2a2720; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:12px; line-height:18px; color:#6f695f;">
      Cielo · <a href="https://maps.google.com/?q=Cielo+Av+27+de+Febrero+194+Santo+Domingo" target="_blank" style="color:#6f695f;">Av. 27 de Febrero 194, Santo Domingo</a><br>
      Te llega porque estás en nuestra lista. <a href="{{ unsubscribe }}" style="color:#6f695f;">No quiero recibir más</a>
    </p>
  </td></tr>

</table>
</td></tr>
</table>

</body>
</html>
$ejemplo$,
  'René Geraldino',
  'hola@geraldinodr.com',
  'hola@geraldinodr.com',
  'BREVO_API_KEY',
  3,
  'hola@geraldinodr.com'
);
