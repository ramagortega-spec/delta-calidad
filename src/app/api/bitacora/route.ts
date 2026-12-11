// Bitácora del DT (CAA art. 17): visitas, capacitaciones, auditorías internas, etc.
// Append-only: lo cargado no se edita ni se borra. Exige rol DT o dueño en la planta.
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { diaAR } from "@/lib/agenda";

const KINDS = ["visita", "capacitacion", "auditoria_interna", "revision_registros", "reunion", "tramite", "otro"];

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | { plantId?: string; date?: string; kind?: string; description?: string }
    | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), plantId);
    if (bloqueo) return bloqueo;
  }

  const date = clean(body?.date, 10);
  const kind = clean(body?.kind, 40);
  const description = clean(body?.description, 2000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  }
  const hoy = diaAR(new Date());
  if (date > hoy) return NextResponse.json({ error: "La fecha no puede ser futura" }, { status: 400 });
  if (!KINDS.includes(kind)) return NextResponse.json({ error: "Tipo de actividad inválido" }, { status: 400 });
  if (!description) return NextResponse.json({ error: "Describí la actividad" }, { status: 400 });

  const { data, error } = await getSupabaseAdmin()
    .from("dt_activities")
    .insert({
      plant_id: plantId,
      user_id: member.user.id,
      author_name: member.displayName,
      activity_date: date,
      kind,
      description,
    })
    .select("*")
    .single();
  if (error || !data) return NextResponse.json({ error: "No se pudo guardar la actividad" }, { status: 500 });
  return NextResponse.json(data);
}
