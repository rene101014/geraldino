import type { Metadata } from "next";
import { getSiteContent } from "@/lib/data/content";
import { getSiteUrl } from "@/lib/seo/site-url";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description:
    "Qué datos recoge Geraldino Casa Productora, para qué los usa y cómo pedir que se eliminen.",
  alternates: { canonical: `${getSiteUrl()}/privacidad` },
};

export const revalidate = 300;

export default async function PrivacidadPage() {
  const content = await getSiteContent();
  const email = content?.contact_email || "hola@geraldinodr.com";

  const sections: { title: string; body: React.ReactNode }[] = [
    {
      title: "Datos que recogemos",
      body: (
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Formulario de contacto:</strong> tu nombre, email y mensaje
            y, si los indicas, tu teléfono, el servicio que te interesa y tu
            presupuesto.
          </li>
          <li>
            <strong>Galerías de clientes:</strong> las fotos que eliges y el
            nombre o la nota que dejes al enviar tu selección.
          </li>
          <li>
            <strong>Clientes y cotizaciones:</strong> los datos de contacto y
            del proyecto necesarios para cotizar y realizar el trabajo.
          </li>
        </ul>
      ),
    },
    {
      title: "Para qué los usamos",
      body: (
        <p>
          Para responderte, preparar cotizaciones, realizar y entregar los
          trabajos contratados y mantener la comunicación con nuestros
          clientes. No vendemos tus datos.
        </p>
      ),
    },
    {
      title: "Uso de Google Drive",
      body: (
        <>
          <p>
            La aplicación «Geraldino Galerías» conecta la cuenta de Google
            Drive del estudio con este sitio para mostrar las fotos en las
            galerías. Solo la usa el estudio: los clientes no necesitan
            conectar su cuenta de Google.
          </p>
          <p>
            Leemos los archivos de las carpetas que el estudio elige, junto
            con su nombre, tamaño y dimensiones, y el email de la cuenta
            conectada. La aplicación también crea carpetas para los trabajos
            del estudio, guarda en ellas el material y los archivos finales, y
            las comparte con el equipo asignado y con el cliente al entregar.
            Solo puede modificar los archivos que ella misma crea. No usamos esos datos para publicidad ni para
            entrenar modelos de inteligencia artificial.
          </p>
          <p>
            El uso de la información recibida de las API de Google cumple la{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              Política de Datos del Usuario de los Servicios de las API de
              Google
            </a>
            , incluidos los requisitos de uso limitado. El estudio puede
            desconectar Drive desde su panel o retirar el permiso desde su
            cuenta de Google en cualquier momento.
          </p>
        </>
      ),
    },
    {
      title: "Dónde se guardan",
      body: (
        <p>
          Usamos proveedores que procesan los datos para que el sitio funcione,
          entre ellos Vercel (alojamiento), Supabase (base de datos), Google
          Drive (fotos) y servicios de envío de correo.
        </p>
      ),
    },
    {
      title: "Tus derechos",
      body: (
        <p>
          Puedes pedirnos ver, corregir o eliminar tus datos escribiendo a{" "}
          <a href={`mailto:${email}`} className="text-primary hover:underline">
            {email}
          </a>
          .
        </p>
      ),
    },
  ];

  return (
    <main className="px-6 pb-20 pt-36 md:pb-28 md:pt-44">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-heading text-balance text-4xl font-semibold tracking-tight md:text-5xl">
          Política de privacidad
        </h1>
        <p className="mt-6 text-foreground/60">
          Geraldino Casa Productora, Santo Domingo, República Dominicana.
          Actualizada el 26 de diciembre de 2026.
        </p>
        <div className="mt-12 space-y-10">
          {sections.map((s) => (
            <section key={s.title}>
              <h2 className="font-heading text-xl font-semibold tracking-tight">
                {s.title}
              </h2>
              <div className="mt-3 space-y-3 leading-relaxed text-foreground/70">
                {s.body}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
