// Lee un COA con IA y devuelve lo propuesto (lote, vencimiento y valores de la especificación).
// No guarda nada del certificado: quien carga revisa los valores y los envía con el formulario.
// Dos usos: el operario desde la recepción (firma del QR) o el proveedor desde su portal (token).
import { MENSAJE_SOLO_LECTURA_OPERARIO, plantaSoloLectura } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { portalProveedoresHabilitado } from "@/lib/flags";
import { clienteIaPlanta, errorParaLog, estadoIa, MENSAJE_COA_SIN_IA, mensajeErrorIa } from "@/lib/ia-planta";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyQr } from "@/lib/qr-token";
import { clean, COA_MAX_BYTES } from "@/lib/registros";
import { linkProveedorVigente } from "@/lib/proveedores";
import { leerCoa, LecturaCoaError, type MediaTypeCoa } from "@/lib/lectura-coa";
import type { MaterialSpec } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_POR_HORA = 30; // por planta: cuida la cuenta de IA de la planta

function tipoReal(buf: Buffer): MediaTypeCoa | null {
  if (buf.subarray(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return err("Pedido inválido");
  const db = getSupabaseAdmin();

  let plantId: string;
  let origen: "operario" | "proveedor";
  const t = clean(form.get("t"), 80);
  if (t) {
    if (!portalProveedoresHabilitado()) return err("El portal de proveedores no está habilitado.", 403);
    const link = await linkProveedorVigente(db, t);
    if (!link) return err("Este enlace venció o fue revocado. Pedile uno nuevo a la planta.", 403);
    plantId = link.plant_id;
    origen = "proveedor";
  } else {
    const plantSlug = clean(form.get("plantSlug"), 100);
    const qrCode = clean(form.get("qrCode"), 100);
    if (!verifyQr(plantSlug, qrCode, clean(form.get("token"), 200) || null)) return err("Este QR no es válido.", 403);
    const { data: plant } = await db.from("plants").select("id").eq("slug", plantSlug).single();
    if (!plant) return err("Planta no encontrada.", 404);
    const { data: cp } = await db
      .from("checkpoints")
      .select("control_type")
      .eq("plant_id", plant.id)
      .eq("qr_code", qrCode)
      .eq("active", true)
      .maybeSingle();
    if (cp?.control_type !== "reception") return err("La lectura de COA es solo para la recepción.");
    plantId = plant.id;
    origen = "operario";
  }

  // La IA usa solo la clave de la planta. Sin clave o con la lectura apagada, no se llama a la IA.
  if (!(await estadoIa(db, plantId)).coa) return err(MENSAJE_COA_SIN_IA, 403);

  const file = form.get("archivo");
  if (!(file instanceof Blob) || file.size === 0) return err("Adjuntá el certificado.");
  if (file.size > COA_MAX_BYTES) return err("El archivo es muy pesado (máx. 4 MB).", 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const mediaType = tipoReal(buf);
  if (!mediaType) return err("El certificado tiene que ser una foto (JPG, PNG, WEBP) o un PDF.", 415);

  if (await plantaSoloLectura(db, plantId)) return err(MENSAJE_SOLO_LECTURA_OPERARIO, 402);

  const unaHora = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db
    .from("coa_lecturas_ia")
    .select("id", { count: "exact", head: true })
    .eq("plant_id", plantId)
    .gte("created_at", unaHora);
  if ((count ?? 0) >= MAX_POR_HORA) return err("Se leyeron muchos certificados en la última hora. Cargá los valores a mano.", 429);

  let spec: MaterialSpec | null = null;
  const specId = clean(form.get("specId"), 64);
  if (specId) {
    const { data } = await db
      .from("material_specs")
      .select("*")
      .eq("id", specId)
      .eq("plant_id", plantId)
      .eq("active", true)
      .maybeSingle();
    spec = (data as MaterialSpec | null) ?? null;
  }

  try {
    const client = await clienteIaPlanta(db, plantId, "coa");
    if (!client) return err(MENSAJE_COA_SIN_IA, 403);
    const { lectura, model } = await leerCoa({
      client,
      base64: buf.toString("base64"),
      mediaType,
      parametros: spec?.parameters ?? [],
      producto: spec?.product ?? (clean(form.get("producto"), 120) || null),
    });
    await db.from("coa_lecturas_ia").insert({ plant_id: plantId, origen, modelo: model, ok: true });
    return NextResponse.json({ lectura });
  } catch (e) {
    await db.from("coa_lecturas_ia").insert({ plant_id: plantId, origen, modelo: null, ok: false });
    if (e instanceof LecturaCoaError) return err(e.message, 422);
    const mensaje = mensajeErrorIa(e);
    if (mensaje) return err(mensaje, 502);
    console.error("coa/leer:", errorParaLog(e));
    return err("No se pudo leer el certificado. Cargá los valores a mano.", 502);
  }
}
