// Datos de contacto comercial de Delta. Solo servidor. Se configuran en Vercel:
// CONTACTO_EMAIL (ej. hola@tudominio.com.ar) y CONTACTO_WHATSAPP (solo números, con código de país,
// ej. 5491122334455). Sin ninguno de los dos, las páginas públicas no muestran contacto.
import { envVar } from "@/lib/env";

export interface Contacto {
  email: string | null;
  whatsapp: string | null;
  /** Mejor enlace para escribir: WhatsApp si hay, si no correo. */
  href: string | null;
}

export function contacto(): Contacto {
  const crudo = envVar("CONTACTO_EMAIL");
  const email = crudo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(crudo) ? crudo : null;
  const digitos = (envVar("CONTACTO_WHATSAPP") ?? "").replace(/\D/g, "");
  const whatsapp = digitos.length >= 10 ? digitos : null;
  const texto = encodeURIComponent("Hola, quiero conocer Grapalia para mi planta.");
  const href = whatsapp
    ? `https://wa.me/${whatsapp}?text=${texto}`
    : email
      ? `mailto:${email}?subject=${encodeURIComponent("Grapalia para mi planta")}`
      : null;
  return { email, whatsapp, href };
}
