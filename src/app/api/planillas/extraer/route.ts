// Paso 1 de la carga por foto: recibe la foto de una planilla en papel, la guarda en Storage
// (privado) y le pide a Claude que la transcriba con la clave de API de la planta. NO crea registros: devuelve las filas para que
// el operario las revise y confirme con su PIN en /api/planillas/confirmar.
import { esBpm } from "@/lib/bpm";
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { MENSAJE_FOTO_APAGADA } from "@/lib/flags";
import { clienteIaPlanta, errorParaLog, estadoIa, mensajeErrorIa, ocultarClaves } from "@/lib/ia-planta";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { origenPin } from "@/lib/pin";
import { autenticar, CargaError } from "@/lib/registros";
import { extraerPlanilla, ExtraccionError, MODELO_EXTRACCION, type MediaType } from "@/lib/extraccion-planilla";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_POR_HORA = 30; // por planta: cuida la cuenta de IA de la planta y evita abuso
const BUCKET = "planillas";

function tipoImagen(buf: Buffer): { mediaType: MediaType; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mediaType: "image/jpeg", ext: "jpg" };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mediaType: "image/png", ext: "png" };
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return { mediaType: "image/webp", ext: "webp" };
  return null;
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });

  try {
    const db = getSupabaseAdmin();
    // Antes de pedir el PIN: si la planta no activó la foto con su clave de IA, no hay nada que hacer.
    const { data: plantaFoto } = await db.from("plants").select("id").eq("slug", String(form.get("plantSlug") ?? "")).maybeSingle();
    if (!plantaFoto || !(await estadoIa(db, plantaFoto.id)).foto) {
      return NextResponse.json({ error: MENSAJE_FOTO_APAGADA }, { status: 403 });
    }
    const ctx = await autenticar(db, {
      plantSlug: form.get("plantSlug"),
      qrCode: form.get("qrCode"),
      token: form.get("token"),
      pin: form.get("pin"),
    }, origenPin(req, form.get("dispositivo")));
    if (ctx.cp.control_type === "reception") {
      throw new CargaError("La recepción de materias primas se carga desde el formulario, no por foto.");
    }
    if (esBpm(ctx.cp.control_type)) {
      throw new CargaError("Este registro se carga desde el formulario, no por foto.");
    }

    const file = form.get("image");
    if (!(file instanceof Blob) || file.size === 0) throw new CargaError("Sacá o elegí una foto de la planilla.");
    if (file.size > MAX_BYTES) throw new CargaError("La foto es muy pesada (máx. 5 MB).", 413);
    const buf = Buffer.from(await file.arrayBuffer());
    const tipo = tipoImagen(buf);
    if (!tipo) throw new CargaError("Formato no soportado. Usá una foto JPG, PNG o WEBP.", 415);

    const client = await clienteIaPlanta(db, ctx.plant.id, "foto");
    if (!client) throw new CargaError(MENSAJE_FOTO_APAGADA, 403);

    const unaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await db
      .from("photo_imports")
      .select("id", { count: "exact", head: true })
      .eq("plant_id", ctx.plant.id)
      .gte("created_at", unaHora);
    if ((count ?? 0) >= MAX_POR_HORA) {
      throw new CargaError("Se alcanzó el límite de fotos por hora de la planta. Probá más tarde.", 429);
    }

    const id = randomUUID();
    const mes = new Date().toISOString().slice(0, 7);
    const imagePath = `${ctx.plant.id}/${mes}/${id}.${tipo.ext}`;
    const { error: upErr } = await db.storage
      .from(BUCKET)
      .upload(imagePath, buf, { contentType: tipo.mediaType, upsert: false });
    if (upErr) {
      console.error("planillas/extraer upload:", upErr);
      throw new CargaError("No se pudo guardar la foto.", 500);
    }

    const { data: plantRow } = await db.from("plants").select("name").eq("id", ctx.plant.id).single();
    const base = {
      id,
      plant_id: ctx.plant.id,
      checkpoint_id: ctx.cp.id,
      control_type: ctx.cp.control_type,
      operator_id: ctx.operatorId,
      image_path: imagePath,
      image_sha256: createHash("sha256").update(buf).digest("hex"),
      image_media_type: tipo.mediaType,
    };

    try {
      const { extraccion, model } = await extraerPlanilla({
        client,
        cp: ctx.cp,
        plantName: plantRow?.name ?? "",
        imageBase64: buf.toString("base64"),
        mediaType: tipo.mediaType,
      });
      const { error: insErr } = await db
        .from("photo_imports")
        .insert({ ...base, model, extraction: extraccion, status: "pendiente" });
      if (insErr) {
        console.error("planillas/extraer insert:", insErr);
        throw new CargaError("No se pudo registrar la foto.", 500);
      }
      return NextResponse.json({ importId: id, extraccion, operatorName: ctx.operatorName });
    } catch (e) {
      if (e instanceof CargaError) throw e;
      console.error("planillas/extraer IA:", errorParaLog(e));
      await db.from("photo_imports").insert({
        ...base,
        model: MODELO_EXTRACCION,
        extraction: null,
        status: "error",
        error_message: e instanceof Error ? ocultarClaves(e.message).slice(0, 500) : "error",
      });
      throw new CargaError(
        e instanceof ExtraccionError ? e.message : mensajeErrorIa(e) ?? "La IA no respondió. Probá de nuevo o cargá a mano.",
        502
      );
    }
  } catch (e) {
    if (e instanceof CargaError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("planillas/extraer:", e);
    return NextResponse.json({ error: "No se pudo procesar la foto." }, { status: 500 });
  }
}
