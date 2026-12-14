// Da de baja la versión vigente de un POE (el procedimiento ya no se usa). No se borra: queda en
// el historial con el motivo y quién la dio de baja. DT o dueño.
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "POE no encontrado" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const motivo = clean((body as { motivo?: unknown }).motivo, 300);
  if (motivo.length < 3) return NextResponse.json({ error: "Escribí el motivo de la baja" }, { status: 400 });

  const db = getSupabaseAdmin();
  const { data: doc } = await db.from("poe_documentos").select("id, plant_id, reemplazado_at").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ error: "POE no encontrado" }, { status: 404 });
  const member = await getMembership(doc.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const bloqueo = await bloqueoPlan(db, doc.plant_id);
  if (bloqueo) return bloqueo;
  if (doc.reemplazado_at) return NextResponse.json({ error: "Esta versión ya no está vigente" }, { status: 409 });

  const { data, error } = await db
    .from("poe_documentos")
    .update({ baja_motivo: motivo, baja_por_nombre: member.displayName })
    .eq("id", id)
    .select("id, reemplazado_at, baja_motivo, baja_por_nombre")
    .single();
  if (error || !data) return NextResponse.json({ error: "No se pudo dar de baja" }, { status: 500 });
  return NextResponse.json(data);
}
