// Exportación completa de una planta: un JSON con todas sus tablas y la lista de archivos
// (COAs, fotos de evidencia, planillas fotografiadas) con su ruta en Storage y su SHA-256.
// Es la garantía de que los datos son del cliente y se los puede llevar. DT o dueño.
// No incluye secretos: los PIN y los tokens se guardan como hash y se quitan igual.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { armarExportacion } from "@/lib/exportar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const plantId = new URL(req.url).searchParams.get("plantId") ?? "";
  if (!UUID.test(plantId)) return NextResponse.json({ error: "Falta la planta" }, { status: 400 });
  const member = await getMembership(plantId);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Solo el DT o el dueño pueden exportar" }, { status: 403 });

  const db = getSupabaseAdmin();
  const { data: planta, error: pErr } = await db.from("plants").select("*").eq("id", plantId).single();
  if (pErr || !planta) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });

  const exportado = await armarExportacion(db, plantId, planta, member.displayName);
  const nombre = `delta-${String(planta.slug ?? "planta")}-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(exportado, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombre.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
