// Datos mínimos para la pantalla del operario: valida la firma del QR y devuelve solo
// el nombre de la planta y la configuración del punto de control. Sin login (el operario
// no tiene usuario); la clave pública ya no puede leer tablas.
import { MENSAJE_SOLO_LECTURA_OPERARIO, plantaSoloLectura } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyQr } from "@/lib/qr-token";
import { cartelReemplazado, MENSAJE_CARTEL_REEMPLAZADO } from "@/lib/puntos";
import { portalProveedoresHabilitado } from "@/lib/flags";
import { estadoIa } from "@/lib/ia-planta";
import { coasPreviosPendientes, type CoaPrevio } from "@/lib/proveedores";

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
  if (await plantaSoloLectura(db, plant.id)) {
    return NextResponse.json({ error: MENSAJE_SOLO_LECTURA_OPERARIO, soloLectura: true }, { status: 402 });
  }
  const { data: cp } = await db
    .from("checkpoints")
    .select("id, plant_id, qr_code, name, control_type, min_temp, max_temp, checklist_items, daily_target, active")
    .eq("plant_id", plant.id)
    .eq("qr_code", qrCode)
    .eq("active", true)
    .single();
  if (!cp && (await cartelReemplazado(db, plant.id, qrCode))) {
    return NextResponse.json({ error: MENSAJE_CARTEL_REEMPLAZADO }, { status: 410 });
  }
  if (!cp) return NextResponse.json({ error: "Este punto de control fue dado de baja o cambió de código. Avisale al encargado de calidad para que retire o cambie el cartel." }, { status: 404 });
  // Para recepción: productos con especificación (qué COA exige y con qué límites).
  let specs: unknown[] = [];
  if (cp.control_type === "reception") {
    const { data } = await db
      .from("material_specs")
      .select("id, product, supplier, coa_required, parameters")
      .eq("plant_id", plant.id)
      .eq("active", true)
      .order("product");
    specs = data ?? [];
  }
  // Para recepción: COAs que los proveedores ya enviaron por su portal y falta recibir.
  let coasPrevios: CoaPrevio[] = [];
  if (cp.control_type === "reception" && portalProveedoresHabilitado()) {
    coasPrevios = await coasPreviosPendientes(db, plant.id);
  }
  // IA solo si la planta la activó con su propia clave.
  const ia = await estadoIa(db, plant.id);
  return NextResponse.json({
    plant: { name: plant.name },
    checkpoint: cp,
    specs,
    fotoHabilitada: ia.foto,
    coasPrevios,
    coaIa: cp.control_type === "reception" && ia.coa,
  });
}
