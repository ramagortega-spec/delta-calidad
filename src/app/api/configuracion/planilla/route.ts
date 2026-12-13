// Ajustes > Planillas en vivo: el enlace privado que Google Sheets o Excel leen solos.
// Solo el DT o el dueño ven y cambian esto. El enlace completo vuelve una sola vez, al generarlo o
// renovarlo; en la base queda su hash. Renovar invalida el anterior; desactivar lo borra.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { desactivarEnlace, EnlaceError, estadoEnlace, generarEnlace } from "@/lib/enlace-planilla";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOLO_RESPONSABLES = "Solo el DT o el dueño de la planta ven y cambian el enlace para planillas.";

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: SOLO_RESPONSABLES }, { status: 403 });
  try {
    return NextResponse.json(await estadoEnlace(getSupabaseAdmin(), plantId), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const err = e instanceof EnlaceError ? e : new EnlaceError("No se pudo leer el enlace.", 500);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { plantId?: string; accion?: "generar" | "desactivar" } | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: SOLO_RESPONSABLES }, { status: 403 });
  const db = getSupabaseAdmin();

  try {
    if (body?.accion === "desactivar") {
      await desactivarEnlace(db, plantId);
      return NextResponse.json(await estadoEnlace(db, plantId), { headers: { "Cache-Control": "no-store" } });
    }
    if (body?.accion === "generar") {
      const token = await generarEnlace(db, plantId, member.user.id, member.displayName);
      const estado = await estadoEnlace(db, plantId);
      return NextResponse.json(
        { ...estado, url: `${new URL(req.url).origin}/api/planilla/${token}.csv` },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json({ error: "Acción desconocida" }, { status: 400 });
  } catch (e) {
    const err = e instanceof EnlaceError ? e : new EnlaceError("No se pudo guardar.", 500);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
