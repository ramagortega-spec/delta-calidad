// Abre una foto de evidencia (de un POES o del cierre de un desvío): exige login y ser miembro
// de la planta; redirige a un link temporal (2 minutos) del bucket privado.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership } from "@/lib/supabase-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ tipo: string; id: string }> }) {
  const { tipo, id } = await params;
  if (!UUID.test(id) || (tipo !== "poes" && tipo !== "capa")) {
    return NextResponse.json({ error: "Foto no encontrada" }, { status: 404 });
  }
  const db = getSupabaseAdmin();
  const { data } =
    tipo === "poes"
      ? await db.from("poes_logs").select("plant_id, path:evidencia_path").eq("id", id).maybeSingle()
      : await db.from("capa_evidencias").select("plant_id, path").eq("id", id).maybeSingle();
  const fila = data as { plant_id: string; path: string | null } | null;
  if (!fila?.path) return NextResponse.json({ error: "Foto no encontrada" }, { status: 404 });
  const member = await getMembership(fila.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const { data: firmado, error } = await db.storage.from("evidencias").createSignedUrl(fila.path, 120);
  if (error || !firmado) return NextResponse.json({ error: "No se pudo abrir la foto" }, { status: 500 });
  return NextResponse.redirect(firmado.signedUrl);
}
