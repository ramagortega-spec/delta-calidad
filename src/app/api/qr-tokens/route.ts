// Devuelve el token firmado de cada punto de control de una planta, para imprimir los carteles.
// Solo para miembros de la planta (login del DT).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership } from "@/lib/supabase-server";
import { signQr } from "@/lib/qr-token";

export async function GET(req: Request) {
  const plantSlug = new URL(req.url).searchParams.get("plant");
  if (!plantSlug) return NextResponse.json({ error: "Falta la planta" }, { status: 400 });

  const db = getSupabaseAdmin();
  const { data: plant } = await db.from("plants").select("id, slug").eq("slug", plantSlug).single();
  if (!plant) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });
  if (!(await getMembership(plant.id))) {
    return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  }

  const { data: cps, error } = await db
    .from("checkpoints")
    .select("qr_code")
    .eq("plant_id", plant.id)
    .eq("active", true);
  if (error) return NextResponse.json({ error: "No se pudieron leer los puntos de control" }, { status: 500 });

  const tokens: Record<string, string> = {};
  for (const cp of cps ?? []) tokens[cp.qr_code] = signQr(plant.slug, cp.qr_code);
  return NextResponse.json({ tokens });
}
