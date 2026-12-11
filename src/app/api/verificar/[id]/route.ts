// Verificación pública de un documento emitido (lo abre quien escanea el QR del PDF).
// No devuelve registros: solo los datos del documento y si el contenido sigue intacto.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { hashRegistros, recolectar } from "@/lib/documentos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  const db = getSupabaseAdmin();
  const { data: doc } = await db.from("issued_documents").select("*").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  const { data: plant } = await db
    .from("plants")
    .select("name, location, rne, technical_director")
    .eq("id", doc.plant_id)
    .single();
  try {
    const registros = await recolectar(db, doc.plant_id, doc.period_from, doc.period_to, doc.issued_at);
    // Los documentos emitidos antes del COA no guardan versión: se verifican con la 1.
    const version = Number((doc.summary as { hashVersion?: number } | null)?.hashVersion ?? 1);
    const { hash, cantidad } = hashRegistros(registros, version);
    return NextResponse.json({
      kind: doc.kind,
      plant,
      periodFrom: doc.period_from,
      periodTo: doc.period_to,
      issuedAt: doc.issued_at,
      issuedByName: doc.issued_by_name,
      recordCount: doc.record_count,
      contentHash: doc.content_hash,
      intacto: hash === doc.content_hash && cantidad === doc.record_count,
    });
  } catch (e) {
    console.error("verificar:", e);
    return NextResponse.json({ error: "No se pudo verificar el documento" }, { status: 500 });
  }
}
