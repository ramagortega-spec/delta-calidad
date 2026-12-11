// Abre el COA de una recepción: exige login y ser miembro de la planta; redirige a un link
// temporal (2 minutos) del bucket privado.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership } from "@/lib/supabase-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "COA no encontrado" }, { status: 404 });
  const db = getSupabaseAdmin();
  const { data: rec } = await db.from("reception_logs").select("plant_id, coa_path").eq("id", id).maybeSingle();
  if (!rec?.coa_path) return NextResponse.json({ error: "COA no encontrado" }, { status: 404 });
  const member = await getMembership(rec.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const { data, error } = await db.storage.from("coas").createSignedUrl(rec.coa_path, 120);
  if (error || !data) return NextResponse.json({ error: "No se pudo abrir el COA" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
