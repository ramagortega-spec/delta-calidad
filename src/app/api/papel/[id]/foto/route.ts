// Abre la foto de una planilla en papel archivada: exige login y ser miembro de la planta;
// redirige a un link temporal (2 minutos) del bucket privado.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership } from "@/lib/supabase-server";
import { PAPEL_BUCKET } from "@/lib/papel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Foto no encontrada" }, { status: 404 });
  const db = getSupabaseAdmin();
  const { data } = await db.from("planillas_papel").select("plant_id, path").eq("id", id).maybeSingle();
  const fila = data as { plant_id: string; path: string } | null;
  if (!fila) return NextResponse.json({ error: "Foto no encontrada" }, { status: 404 });
  const member = await getMembership(fila.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const { data: firmado, error } = await db.storage.from(PAPEL_BUCKET).createSignedUrl(fila.path, 120);
  if (error || !firmado) return NextResponse.json({ error: "No se pudo abrir la foto" }, { status: 500 });
  return NextResponse.redirect(firmado.signedUrl);
}
