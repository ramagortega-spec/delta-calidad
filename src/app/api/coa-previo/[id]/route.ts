// Abre el archivo de un COA enviado por un proveedor: enlace firmado de 2 minutos, solo miembros.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership } from "@/lib/supabase-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const db = getSupabaseAdmin();
  const { data: fila } = await db.from("coas_previos").select("plant_id, path").eq("id", id).maybeSingle();
  if (!fila) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (!(await getMembership(fila.plant_id))) return NextResponse.json({ error: "No tenés acceso" }, { status: 403 });
  const { data, error } = await db.storage.from("coas").createSignedUrl(fila.path, 120);
  if (error || !data) return NextResponse.json({ error: "No se pudo abrir el archivo" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
