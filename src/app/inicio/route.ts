// Página de inicio pública. Quien entra a "/" sin sesión la ve acá (el middleware reescribe la
// ruta); con sesión, "/" sigue siendo el tablero.
//
// La página es HTML estático armado con el kit de diseño de la skill "taste" (public/landing/:
// index.html, inicio.css y assets/). Se sirve desde esta ruta para completar lo que depende del
// entorno: la acción principal (prueba gratis, demostración o alta) y el enlace de contacto.
// Sin testimonios ni logos de clientes: se agregan cuando haya plantas reales que acepten aparecer.
import { readFileSync } from "node:fs";
import path from "node:path";
import { contacto } from "@/lib/contacto";
import { pruebaDias, pruebaGratisHabilitada } from "@/lib/flags";

export const dynamic = "force-dynamic";

const ARCHIVO = path.join(process.cwd(), "public", "landing", "index.html");
let plantilla: string | null = null;

function leerPlantilla(): string {
  if (plantilla === null || process.env.NODE_ENV !== "production") plantilla = readFileSync(ARCHIVO, "utf8");
  return plantilla;
}

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function GET() {
  let html = leerPlantilla();
  const c = contacto();
  const prueba = pruebaGratisHabilitada();
  const dias = pruebaDias();

  // La acción principal: el mismo texto en la barra, la portada y el cierre (data-accion).
  const accion = prueba
    ? { href: "/registro", texto: "Empezá la prueba gratis", externo: false, linea: `${dias} días gratis y sin tarjeta. Tu planta queda lista en minutos.` }
    : c.href
      ? { href: c.href, texto: "Pedí una demostración", externo: true, linea: "Te mostramos Grapalia con los registros de tu rubro." }
      : { href: "/registro", texto: "Sumá tu planta", externo: false, linea: "La configuración a distancia está incluida." };

  const destino = accion.externo ? ` target="_blank" rel="noopener noreferrer"` : "";
  html = html.replace(
    /<a ([^>]*?)href="\/registro" data-accion>Empezá la prueba gratis/g,
    (_m, antes: string) => `<a ${antes}href="${escapar(accion.href)}"${destino} data-accion>${accion.texto}`
  );
  html = html.replace(
    /(<p data-accion-linea>)[^<]*(<\/p>)/,
    (_m, a: string, b: string) => `${a}${accion.linea}${b}`
  );

  // Contacto: WhatsApp o correo si están configurados; si no, el enlace no se muestra.
  html = html.replace(/\s*<a class="link" href="mailto:hola@grapalia\.example" data-contacto>([^<]*)<\/a>/, (_m, texto: string) =>
    c.href ? `\n          <a class="link" href="${escapar(c.href)}" target="_blank" rel="noopener noreferrer">${texto}</a>` : ""
  );

  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
