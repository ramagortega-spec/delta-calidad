// Exportación completa de una planta: un JSON con todas sus tablas y la lista de archivos
// (COAs, fotos de evidencia, planillas fotografiadas) con su ruta en Storage y su SHA-256.
// Es la garantía de que los datos son del cliente y se los puede llevar. DT o dueño.
// No incluye secretos: los PIN y los tokens se guardan como hash y se quitan igual.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGINA = 1000;
const TOPE_POR_TABLA = 200_000;

const TABLAS = [
  "plant_members",
  "operators",
  "checkpoints",
  "temperature_logs",
  "poes_logs",
  "reception_logs",
  "bpm_logs",
  "capas",
  "capa_evidencias",
  "material_specs",
  "photo_imports",
  "dt_activities",
  "issued_documents",
  "inspection_links",
  "avisos_destinatarios",
  "avisos_enviados",
  "lotes_produccion",
  "lote_insumos",
  "despachos",
  "simulacros_retiro",
  "plan_eventos",
  "proveedor_links",
  "coas_previos",
  "sensores",
  "coa_lecturas_ia",
] as const;

const SECRETOS = new Set(["pin_hash", "token_hash"]);
// Columna estable para paginar; plant_members no tiene id propio.
const ORDEN: Partial<Record<(typeof TABLAS)[number], string>> = { plant_members: "user_id" };

type Fila = Record<string, unknown>;

export async function GET(req: Request) {
  const plantId = new URL(req.url).searchParams.get("plantId") ?? "";
  if (!UUID.test(plantId)) return NextResponse.json({ error: "Falta la planta" }, { status: 400 });
  const member = await getMembership(plantId);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Solo el DT o el dueño pueden exportar" }, { status: 403 });

  const db = getSupabaseAdmin();
  const { data: planta, error: pErr } = await db.from("plants").select("*").eq("id", plantId).single();
  if (pErr || !planta) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });

  const tablas: Record<string, Fila[]> = {};
  const errores: string[] = [];
  for (const t of TABLAS) {
    const filas: Fila[] = [];
    for (let desde = 0; desde < TOPE_POR_TABLA; desde += PAGINA) {
      const { data, error } = await db
        .from(t)
        .select("*")
        .eq("plant_id", plantId)
        .order(ORDEN[t] ?? "id")
        .range(desde, desde + PAGINA - 1);
      if (error) {
        // Una tabla de una migración que todavía no se aplicó no frena el resto.
        errores.push(`${t}: ${error.message}`);
        break;
      }
      for (const f of data ?? []) {
        for (const k of SECRETOS) delete (f as Fila)[k];
        filas.push(f as Fila);
      }
      if ((data ?? []).length < PAGINA) break;
    }
    tablas[t] = filas;
  }

  const linkIds = (tablas.inspection_links ?? []).map((l) => l.id as string);
  if (linkIds.length) {
    const { data } = await db.from("inspection_link_views").select("*").in("link_id", linkIds.slice(0, 1000));
    tablas.inspection_link_views = (data ?? []) as Fila[];
  }

  const archivos: { bucket: string; path: string; sha256: string | null; tabla: string; id: string }[] = [];
  const sumar = (bucket: string, tabla: string, campoPath: string, campoSha: string) => {
    for (const f of tablas[tabla] ?? []) {
      if (typeof f[campoPath] === "string") {
        archivos.push({ bucket, path: f[campoPath] as string, sha256: (f[campoSha] as string) ?? null, tabla, id: f.id as string });
      }
    }
  };
  sumar("coas", "reception_logs", "coa_path", "coa_sha256");
  sumar("evidencias", "poes_logs", "evidencia_path", "evidencia_sha256");
  sumar("evidencias", "capa_evidencias", "path", "sha256");
  sumar("planillas", "photo_imports", "image_path", "image_sha256");
  sumar("coas", "coas_previos", "path", "sha256");

  const exportado = {
    formato: "delta-exportacion-v1",
    generado: new Date().toISOString(),
    generado_por: member.displayName,
    planta,
    tablas,
    archivos,
    errores,
    nota:
      "Todas las horas están en UTC. Los archivos están en Supabase Storage (bucket y ruta de cada uno); " +
      "su SHA-256 permite comprobar que no cambiaron. Los PIN de los operarios y los tokens de los links no se exportan.",
  };
  const nombre = `delta-${String(planta.slug ?? "planta")}-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(exportado, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombre.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
