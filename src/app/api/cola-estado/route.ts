// El teléfono del operario informa cuántos registros tiene esperando (sin señal o rechazados), para
// que el DT lo vea en el tablero. Sin login: vale la firma del QR. Solo guarda números, la hora del
// más viejo, el último cartel abierto y una huella del teléfono (no el id del teléfono).
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyQr } from "@/lib/qr-token";

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const entero = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 1000) : 0;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const plantSlug = clean(body?.plantSlug, 100);
  const qrCode = clean(body?.qrCode, 100);
  const dispositivo = clean(body?.dispositivo, 100);
  if (!verifyQr(plantSlug, qrCode, clean(body?.token, 100) || null)) {
    return NextResponse.json({ error: "QR no válido" }, { status: 403 });
  }
  if (!dispositivo) return NextResponse.json({ error: "Falta el teléfono" }, { status: 400 });
  const db = getSupabaseAdmin();
  const { data: plant } = await db.from("plants").select("id").eq("slug", plantSlug).maybeSingle();
  if (!plant) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });

  const huella = createHash("sha256").update(`${plant.id}|${dispositivo}`).digest("hex").slice(0, 32);
  const pendientes = entero(body?.pendientes);
  const rechazados = entero(body?.rechazados);
  if (pendientes + rechazados === 0) {
    const { error } = await db.from("colas_telefonos").delete().eq("plant_id", plant.id).eq("dispositivo", huella);
    if (error) return NextResponse.json({ ok: false }, { status: error.code === "42P01" || error.code === "PGRST205" ? 501 : 500 });
    return NextResponse.json({ ok: true });
  }
  const masViejoRaw = clean(body?.masViejo, 40);
  const t = Date.parse(masViejoRaw);
  // La hora del teléfono puede estar mal: solo se acepta si es de los últimos 30 días y no futura.
  const masViejo = Number.isFinite(t) && t <= Date.now() + 5 * 60_000 && t > Date.now() - 30 * 86_400_000 ? new Date(t).toISOString() : null;
  const { data: cp } = await db
    .from("checkpoints")
    .select("name")
    .eq("plant_id", plant.id)
    .eq("qr_code", qrCode)
    .maybeSingle();
  const { error } = await db.from("colas_telefonos").upsert(
    {
      plant_id: plant.id,
      dispositivo: huella,
      pendientes,
      rechazados,
      mas_viejo: masViejo,
      ultimo_punto: cp?.name ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "plant_id,dispositivo" }
  );
  if (error) {
    // Sin la migración 20261220 la tabla no existe: el teléfono no se entera, sigue igual.
    const falta = error.code === "42P01" || error.code === "PGRST205";
    if (!falta) console.error("cola-estado:", error.message);
    return NextResponse.json({ ok: false }, { status: falta ? 501 : 500 });
  }
  return NextResponse.json({ ok: true });
}
