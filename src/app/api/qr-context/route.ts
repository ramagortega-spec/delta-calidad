// Datos mínimos para la pantalla del operario: valida la firma del QR y devuelve solo
// el nombre de la planta y la configuración del punto de control. Sin login (el operario
// no tiene usuario); la clave pública ya no puede leer tablas.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyQr } from "@/lib/qr-token";
import { cargaFotoHabilitada } from "@/lib/flags";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const plantSlug = sp.get("plant") ?? "";
  const qrCode = sp.get("qr") ?? "";
  if (!verifyQr(plantSlug, qrCode, sp.get("t"))) {
    return NextResponse.json(
      { error: "Este QR no es válido. Pedí al encargado un cartel nuevo." },
      { status: 403 }
    );
  }
  const db = getSupabaseAdmin();
  const { data: plant } = await db.from("plants").select("id, name").eq("slug", plantSlug).single();
  if (!plant) return NextResponse.json({ error: "Planta no encontrada." }, { status: 404 });
  const { data: cp } = await db
    .from("checkpoints")
    .select("id, plant_id, qr_code, name, control_type, min_temp, max_temp, checklist_items, daily_target, active")
    .eq("plant_id", plant.id)
    .eq("qr_code", qrCode)
    .eq("active", true)
    .single();
  if (!cp) return NextResponse.json({ error: "Punto de control QR no encontrado." }, { status: 404 });
  return NextResponse.json({
    plant: { name: plant.name },
    checkpoint: cp,
    fotoHabilitada: cargaFotoHabilitada(),
  });
}
