// Copias semanales automáticas de una planta (DT o dueño). Sin `archivo`: la lista. Con `archivo`:
// redirige a un link temporal de descarga (2 minutos).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { BUCKET_RESPALDOS, listarRespaldos } from "@/lib/respaldo";
import { respaldoSemanalHabilitado } from "@/lib/flags";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const plantId = sp.get("plantId") ?? "";
  if (!UUID.test(plantId)) return NextResponse.json({ error: "Falta la planta" }, { status: 400 });
  const member = await getMembership(plantId);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Solo el DT o el dueño" }, { status: 403 });

  const db = getSupabaseAdmin();
  const archivo = sp.get("archivo");
  if (archivo) {
    if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(archivo)) return NextResponse.json({ error: "Archivo inválido" }, { status: 400 });
    const { data, error } = await db.storage
      .from(BUCKET_RESPALDOS)
      .createSignedUrl(`${plantId}/${archivo}`, 120, { download: `delta-copia-${archivo}` });
    if (error || !data) return NextResponse.json({ error: "No se encontró la copia" }, { status: 404 });
    return NextResponse.redirect(data.signedUrl);
  }
  try {
    const respaldos = await listarRespaldos(db, plantId);
    return NextResponse.json({ habilitado: respaldoSemanalHabilitado(), respaldos });
  } catch {
    // Sin el bucket (migración 20261220 sin aplicar) o sin copias todavía.
    return NextResponse.json({ habilitado: respaldoSemanalHabilitado(), respaldos: [] });
  }
}
