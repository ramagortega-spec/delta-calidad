// Gestión de una CAPA: severidad, responsable, fecha límite, causa raíz, acción correctiva y estado.
// El reporte original (título, descripción, quién y cuándo) no se toca: lo impide la base.
// Para cerrar hacen falta causa raíz y acción correctiva. Cada cierre deja una entrada en la
// bitácora del DT (append-only), así queda constancia aunque después se reabra o se edite.
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { diaAR } from "@/lib/agenda";
import type { CapaSeverity, CapaStatus } from "@/lib/types";

const SEVERIDADES: CapaSeverity[] = ["baja", "media", "alta", "critica"];
const ESTADOS: CapaStatus[] = ["abierta", "en_curso", "cerrada"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const db = getSupabaseAdmin();
  const { data: capa } = await db.from("capas").select("plant_id, title, status").eq("id", id).maybeSingle();
  if (!capa) return NextResponse.json({ error: "CAPA no encontrada" }, { status: 404 });
  const member = await getMembership(capa.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), capa.plant_id);
    if (bloqueo) return bloqueo;
  }

  const severity = body?.severity as CapaSeverity;
  const status = body?.status as CapaStatus;
  if (!SEVERIDADES.includes(severity)) return NextResponse.json({ error: "Severidad inválida" }, { status: 400 });
  if (!ESTADOS.includes(status)) return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
  const responsible = clean(body?.responsible, 120);
  if (!responsible) return NextResponse.json({ error: "Indicá un responsable" }, { status: 400 });
  const dueDate = clean(body?.dueDate, 10);
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return NextResponse.json({ error: "Fecha límite inválida" }, { status: 400 });
  const rootCause = clean(body?.rootCause, 2000);
  const correctiveAction = clean(body?.correctiveAction, 2000);
  if (status === "cerrada" && (!rootCause || !correctiveAction)) {
    return NextResponse.json({ error: "Para cerrar el desvío completá la causa raíz y la acción correctiva." }, { status: 400 });
  }

  const { data, error } = await db
    .from("capas")
    .update({
      severity,
      responsible,
      due_date: dueDate || null,
      root_cause: rootCause || null,
      corrective_action: correctiveAction || null,
      status,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) return NextResponse.json({ error: "No se pudo guardar el desvío" }, { status: 400 });

  if (status === "cerrada" && capa.status !== "cerrada") {
    const { error: logErr } = await db.from("dt_activities").insert({
      plant_id: capa.plant_id,
      user_id: member.user.id,
      author_name: member.displayName,
      activity_date: diaAR(new Date()),
      kind: "revision_registros",
      description: `Cierre de desvío: ${capa.title}. Causa raíz: ${rootCause}. Acción correctiva: ${correctiveAction}.`.slice(0, 4000),
    });
    if (logErr) console.error("capas: bitácora", logErr.message);
  }
  return NextResponse.json(data);
}
