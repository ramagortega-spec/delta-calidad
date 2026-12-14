// Enlace privado para planillas: devuelve el CSV de la planta (mismas columnas que Auditoría)
// para Google Sheets (=IMPORTDATA) o Excel (Datos > Desde la web). Sin login: lo valida el token.
// Token desconocido, renovado o desactivado → 404. Más de MAX_PEDIDOS_POR_HORA por planta → 429.
// ?dias=N elige el período (por defecto 90, máximo 365). ?tipo= trae una sola parte (temperaturas,
// resumen, poes, recepciones, bpm, capas, bitacora) para armar una pestaña por tipo. El token puede
// terminar en ".csv".
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { aCsv } from "@/lib/csv";
import { diasPedidos, filasPlanilla, tipoPedido, TIPOS_PLANILLA, MAX_PEDIDOS_POR_HORA, usarEnlace, type UsoEnlace } from "@/lib/enlace-planilla";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const SIN_CACHE = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

const texto = (cuerpo: string, status: number) =>
  new Response(cuerpo, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...SIN_CACHE } });

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: crudo } = await params;
  const busqueda = new URL(req.url).searchParams;
  const tipo = tipoPedido(busqueda.get("tipo"));
  if (!tipo) return texto(`tipo desconocido. Usá uno de: ${TIPOS_PLANILLA.join(", ")}.`, 400);
  const token = crudo.replace(/\.csv$/i, "");
  const db = getSupabaseAdmin();

  let uso: UsoEnlace;
  try {
    uso = await usarEnlace(db, token);
  } catch {
    return texto("Grapalia no pudo leer los datos ahora. Probá de nuevo en unos minutos.", 503);
  }
  if (!uso) return texto("No encontrado", 404);
  if (!uso.permitido) {
    return new Response(`Este enlace superó los ${MAX_PEDIDOS_POR_HORA} pedidos por hora. Probá más tarde.`, {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "3600", ...SIN_CACHE },
    });
  }

  try {
    const filas = await filasPlanilla(db, uso.plantId, diasPedidos(busqueda.get("dias")), tipo);
    // Con "," siempre. BOM UTF-8 para Excel/Power Query (sin él puede leer mal los acentos), salvo para
    // Google Sheets, que no lo necesita y lo dejaría pegado al primer encabezado.
    const deGoogle = /GoogleDocs|apps-spreadsheets/i.test(req.headers.get("user-agent") ?? "");
    return new Response(aCsv(filas, { separador: ",", bom: !deGoogle }), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `inline; filename="grapalia-${tipo === "todo" ? "registros" : tipo}.csv"`,
        ...SIN_CACHE,
      },
    });
  } catch {
    return texto("Grapalia no pudo leer los datos ahora. Probá de nuevo en unos minutos.", 503);
  }
}
