// Cambio de estado de una CAPA. La base solo deja cambiar estado/seguimiento, nunca el reporte original.
// Exige login y rol DT o dueño en la planta de la CAPA.
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";

const STATUSES = ["abierta", "en_curso", "cerrada"] as const;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { status?: string } | null;
  const status = body?.status;
  if (!status || !STATUSES.includes(status as (typeof STATUSES)[number])) {
    return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
  }
  const db = getSupabaseAdmin();
  const { data: capa } = await db
    .from("capas")
    .select("plant_id, root_cause, corrective_action")
    .eq("id", id)
    .maybeSingle();
  if (!capa) return NextResponse.json({ error: "CAPA no encontrada" }, { status: 404 });
  const member = await getMembership(capa.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) {
    return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  }
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), capa.plant_id);
    if (bloqueo) return bloqueo;
  }

  if (status === "cerrada" && (!capa.root_cause || !capa.corrective_action)) {
    return NextResponse.json({ error: "Para cerrar el desvío completá la causa raíz y la acción correctiva." }, { status: 400 });
  }
  const { data, error } = await db
    .from("capas")
    .update({ status })
    .eq("id", id)
    .select("id, status, closed_at")
    .single();
  if (error || !data) return NextResponse.json({ error: "No se pudo actualizar la CAPA" }, { status: 400 });
  return NextResponse.json(data);
}
