// Crear y revocar links de inspección. Exige rol DT o dueño de la planta.
// La lista la lee el panel directo de la base (RLS: solo miembros de la planta).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { DIAS_OPCIONES, HORAS_DEFECTO, HORAS_OPCIONES, hashToken, nuevoToken } from "@/lib/inspeccion";

interface Body {
  plantId?: string;
  destinatario?: string;
  dias?: number;
  horas?: number;
  revocarId?: string;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const db = getSupabaseAdmin();

  const revocarId = clean(body?.revocarId, 64);
  if (revocarId) {
    const { data, error } = await db
      .from("inspection_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", revocarId)
      .eq("plant_id", plantId)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) return NextResponse.json({ error: "No se pudo revocar el link" }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  const destinatario = clean(body?.destinatario, 120);
  if (!destinatario) return NextResponse.json({ error: "Indicá para quién es (ej. Inspector municipal)" }, { status: 400 });
  const dias = (DIAS_OPCIONES as readonly number[]).includes(Number(body?.dias)) ? Number(body?.dias) : 30;
  const horas = (HORAS_OPCIONES as readonly number[]).includes(Number(body?.horas)) ? Number(body?.horas) : HORAS_DEFECTO;
  const ahora = Date.now();
  const token = nuevoToken();
  const { data, error } = await db
    .from("inspection_links")
    .insert({
      plant_id: plantId,
      token_hash: hashToken(token),
      destinatario,
      period_from: new Date(ahora - dias * 86_400_000).toISOString(),
      period_to: new Date(ahora).toISOString(),
      created_by: member.user.id,
      created_by_name: member.displayName,
      // Margen de 10 minutos: created_at lo pone la base y el máximo es created_at + 7 días.
      expires_at: new Date(ahora + horas * 3_600_000 - (horas === 168 ? 600_000 : 0)).toISOString(),
    })
    .select("id, expires_at")
    .single();
  if (error || !data) {
    console.error("inspeccion:", error);
    return NextResponse.json({ error: "No se pudo crear el link" }, { status: 500 });
  }
  const origen = new URL(req.url).origin;
  return NextResponse.json({ id: data.id, expiresAt: data.expires_at, url: `${origen}/i/${token}` });
}
