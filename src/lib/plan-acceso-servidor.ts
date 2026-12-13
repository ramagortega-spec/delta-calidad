// Bloqueo de carga para plantas en solo lectura (ver plan-acceso.ts). Solo servidor.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { acceso, MENSAJE_SOLO_LECTURA, type PlanAcceso } from "@/lib/plan-acceso";

export { MENSAJE_SOLO_LECTURA, MENSAJE_SOLO_LECTURA_OPERARIO } from "@/lib/plan-acceso";

/** ¿La planta está en solo lectura? Ante cualquier error de lectura, no bloquea. */
export async function plantaSoloLectura(db: SupabaseClient, plantId: string): Promise<boolean> {
  const { data, error } = await db
    .from("plants")
    .select("plan_estado, prueba_hasta")
    .eq("id", plantId)
    .maybeSingle();
  if (error || !data) return false;
  return acceso(data as PlanAcceso).soloLectura;
}

/** Respuesta 402 lista para devolver si la planta está en solo lectura; null si puede cargar. */
export async function bloqueoPlan(
  db: SupabaseClient,
  plantId: string,
  mensaje: string = MENSAJE_SOLO_LECTURA
): Promise<NextResponse | null> {
  if (!(await plantaSoloLectura(db, plantId))) return null;
  return NextResponse.json({ error: mensaje, soloLectura: true }, { status: 402 });
}
