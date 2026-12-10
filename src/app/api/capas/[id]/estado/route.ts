// Cambio de estado de una CAPA. La base solo deja cambiar estado/seguimiento, nunca el reporte original.
// PENDIENTE: exigir login del DT (hoy el tablero es público como el resto del MVP).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

const STATUSES = ["abierta", "en_curso", "cerrada"] as const;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { status?: string } | null;
  const status = body?.status;
  if (!status || !STATUSES.includes(status as (typeof STATUSES)[number])) {
    return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
  }
  const { data, error } = await getSupabaseAdmin()
    .from("capas")
    .update({ status })
    .eq("id", id)
    .select("id, status, closed_at")
    .single();
  if (error || !data) return NextResponse.json({ error: "No se pudo actualizar la CAPA" }, { status: 400 });
  return NextResponse.json(data);
}
