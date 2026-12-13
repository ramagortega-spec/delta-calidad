// Archiva la foto de una planilla en papel, sin IA (multipart). Dos formas de subirla:
//   - Desde el QR del punto: plantSlug, qrCode, token, pin, dispositivo.
//   - Desde el panel: plantId y checkpointId (DT o dueño con sesión).
// Campos comunes: foto, desde, hasta (YYYY-MM-DD) y nota opcional.
// Se guarda la foto en el bucket privado "planillas" con su SHA-256. No se puede editar ni borrar:
// solo anular con motivo (POST /api/papel/[id]/anular).
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { origenPin } from "@/lib/pin";
import { autenticar, CargaError, clean } from "@/lib/registros";
import {
  errorPeriodo,
  faltaTablaPapel,
  MENSAJE_FALTA_MIGRACION_PAPEL,
  PAPEL_BUCKET,
  PAPEL_MAX_BYTES,
  PAPEL_MAX_POR_HORA,
  tipoImagen,
} from "@/lib/papel";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Firma {
  plantId: string;
  checkpointId: string;
  origen: "qr" | "panel";
  operatorId: string | null;
  operatorName: string | null;
  subidaPor: string | null;
  subidaPorNombre: string;
}

async function firmaPanel(db: SupabaseClient, form: FormData): Promise<Firma | NextResponse> {
  const plantId = String(form.get("plantId") ?? "");
  const checkpointId = String(form.get("checkpointId") ?? "");
  if (!UUID.test(plantId) || !UUID.test(checkpointId)) {
    return NextResponse.json({ error: "Elegí el punto de control" }, { status: 400 });
  }
  const member = await getMembership(plantId);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const bloqueo = await bloqueoPlan(db, plantId);
  if (bloqueo) return bloqueo;
  const { data: cp } = await db
    .from("checkpoints")
    .select("id")
    .eq("id", checkpointId)
    .eq("plant_id", plantId)
    .maybeSingle();
  if (!cp) return NextResponse.json({ error: "Punto de control no encontrado" }, { status: 404 });
  return {
    plantId,
    checkpointId,
    origen: "panel",
    operatorId: null,
    operatorName: null,
    subidaPor: member.user.id,
    subidaPorNombre: member.displayName,
  };
}

async function firmaQr(db: SupabaseClient, req: Request, form: FormData): Promise<Firma> {
  const ctx = await autenticar(
    db,
    { plantSlug: form.get("plantSlug"), qrCode: form.get("qrCode"), token: form.get("token"), pin: form.get("pin") },
    origenPin(req, form.get("dispositivo"))
  );
  return {
    plantId: ctx.plant.id,
    checkpointId: ctx.cp.id,
    origen: "qr",
    operatorId: ctx.operatorId,
    operatorName: ctx.operatorName || null,
    subidaPor: null,
    subidaPorNombre: ctx.operatorName || "Operario",
  };
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });

  try {
    const db = getSupabaseAdmin();
    const desde = clean(form.get("desde"), 10);
    const hasta = clean(form.get("hasta"), 10);
    const errFechas = errorPeriodo(desde, hasta);
    if (errFechas) throw new CargaError(errFechas);

    const file = form.get("foto");
    if (!(file instanceof Blob) || file.size === 0) throw new CargaError("Sacá o elegí una foto de la planilla.");
    if (file.size > PAPEL_MAX_BYTES) throw new CargaError("La foto es muy pesada (máx. 5 MB).", 413);

    const desdePanel = form.has("plantId");
    const firma = desdePanel ? await firmaPanel(db, form) : await firmaQr(db, req, form);
    if (firma instanceof NextResponse) return firma;

    const buf = Buffer.from(await file.arrayBuffer());
    const tipo = tipoImagen(buf);
    if (!tipo) throw new CargaError("Formato no soportado. Usá una foto JPG, PNG o WEBP.", 415);

    const unaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: cntErr } = await db
      .from("planillas_papel")
      .select("id", { count: "exact", head: true })
      .eq("plant_id", firma.plantId)
      .gte("created_at", unaHora);
    if (faltaTablaPapel(cntErr)) throw new CargaError(MENSAJE_FALTA_MIGRACION_PAPEL, 503);
    if ((count ?? 0) >= PAPEL_MAX_POR_HORA) {
      throw new CargaError("Se alcanzó el límite de fotos por hora de la planta. Probá más tarde.", 429);
    }

    const id = randomUUID();
    const mes = new Date().toISOString().slice(0, 7);
    const path = `${firma.plantId}/papel/${mes}/${id}.${tipo.ext}`;
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const { error: upErr } = await db.storage
      .from(PAPEL_BUCKET)
      .upload(path, buf, { contentType: tipo.mediaType, upsert: false });
    if (upErr) {
      console.error("papel upload:", upErr);
      throw new CargaError("No se pudo guardar la foto.", 500);
    }
    const { data, error } = await db
      .from("planillas_papel")
      .insert({
        id,
        plant_id: firma.plantId,
        checkpoint_id: firma.checkpointId,
        periodo_desde: desde,
        periodo_hasta: hasta,
        path,
        sha256,
        media_type: tipo.mediaType,
        bytes: buf.length,
        nota: clean(form.get("nota"), 300) || null,
        origen: firma.origen,
        operator_id: firma.operatorId,
        operator_name: firma.operatorName,
        subida_por: firma.subidaPor,
        subida_por_nombre: firma.subidaPorNombre,
      })
      .select("id, sha256, created_at, periodo_desde, periodo_hasta, subida_por_nombre")
      .single();
    if (error || !data) {
      console.error("papel insert:", error);
      await db.storage.from(PAPEL_BUCKET).remove([path]);
      throw new CargaError("No se pudo archivar la planilla.", 500);
    }
    return NextResponse.json(data);
  } catch (e) {
    if (e instanceof CargaError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("papel:", e);
    return NextResponse.json({ error: "No se pudo archivar la planilla." }, { status: 500 });
  }
}
