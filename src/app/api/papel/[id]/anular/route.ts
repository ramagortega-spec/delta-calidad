// Anula una planilla en papel archivada (foto equivocada, ilegible, del punto que no era).
// No se borra: queda en el historial con el motivo y quién la anuló. DT o dueño.
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Planilla no encontrada" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const motivo = clean((body as { motivo?: unknown }).motivo, 300);
  if (motivo.length < 3) return NextResponse.json({ error: "Escribí el motivo de la anulación" }, { status: 400 });

  const db = getSupabaseAdmin();
  const { data: fila } = await db
    .from("planillas_papel")
    .select("id, plant_id, anulado_at")
    .eq("id", id)
    .maybeSingle();
  if (!fila) return NextResponse.json({ error: "Planilla no encontrada" }, { status: 404 });
  const member = await getMembership(fila.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const bloqueo = await bloqueoPlan(db, fila.plant_id);
  if (bloqueo) return bloqueo;
  if (fila.anulado_at) return NextResponse.json({ error: "La planilla ya estaba anulada" }, { status: 409 });

  const { data, error } = await db
    .from("planillas_papel")
    .update({ anulado_motivo: motivo, anulado_por_nombre: member.displayName })
    .eq("id", id)
    .select("id, anulado_at, anulado_motivo, anulado_por_nombre")
    .single();
  if (error || !data) return NextResponse.json({ error: "No se pudo anular la planilla" }, { status: 500 });
  return NextResponse.json(data);
}
