// Sensores de temperatura, desde el panel.
//  GET ?plantId=  → sensores con su última lectura (cualquier miembro).
//  POST { accion: "crear", plantId, checkpointId, nombre } → devuelve el token una sola vez.
//  POST { accion: "revocar", plantId, id }. Ambos para DT o dueño.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { hashToken, nuevoToken } from "@/lib/inspeccion";
import { sensoresHabilitados } from "@/lib/flags";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const plantId = new URL(req.url).searchParams.get("plantId") ?? "";
  if (!UUID.test(plantId)) return err("Falta la planta");
  if (!(await getMembership(plantId))) return err("No tenés acceso a esta planta", 403);
  const db = getSupabaseAdmin();
  const { data: sensores } = await db
    .from("sensores")
    .select("id, checkpoint_id, nombre, created_by_name, created_at, revoked_at")
    .eq("plant_id", plantId)
    .order("created_at", { ascending: false });
  const conUltima = await Promise.all(
    (sensores ?? []).map(async (s) => {
      const { data } = await db
        .from("temperature_logs")
        .select("recorded_temp, recorded_at, is_out_of_range")
        .eq("sensor_id", s.id)
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return { ...s, ultima: data ?? null };
    })
  );
  return NextResponse.json({ habilitado: sensoresHabilitados(), sensores: conUltima });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const plantId = clean(body?.plantId, 40);
  if (!body || !UUID.test(plantId)) return err("Pedido inválido");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);
  const db = getSupabaseAdmin();

  if (body.accion === "revocar") {
    const id = clean(body.id, 40);
    if (!UUID.test(id)) return err("Pedido inválido");
    const { data, error } = await db
      .from("sensores")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("plant_id", plantId)
      .is("revoked_at", null)
      .select("id");
    if (error) return err("No se pudo revocar", 500);
    if (!data?.length) return err("No se encontró o ya estaba revocado", 404);
    return NextResponse.json({ ok: true });
  }

  if (body.accion !== "crear") return err("Acción desconocida");
  if (!sensoresHabilitados()) return err("La API de sensores no está habilitada.", 403);
  const nombre = clean(body.nombre, 80);
  const checkpointId = clean(body.checkpointId, 40);
  if (!nombre || !UUID.test(checkpointId)) return err("Elegí el punto de control y poné un nombre");
  const token = nuevoToken();
  const { data, error } = await db
    .from("sensores")
    .insert({
      plant_id: plantId,
      checkpoint_id: checkpointId,
      nombre,
      token_hash: hashToken(token),
      created_by: member.user.id,
      created_by_name: member.displayName,
    })
    .select("id")
    .single();
  if (error?.message?.includes("temperatura")) return err("El punto de control tiene que ser de temperatura");
  if (error || !data) return err("No se pudo crear el sensor", 500);
  return NextResponse.json({ id: data.id, token, url: `${new URL(req.url).origin}/api/sensores/lecturas` });
}
