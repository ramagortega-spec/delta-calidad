// Archivo de una especificación (ficha técnica o especificación del proveedor, PDF o foto).
//  GET ?id=  → abre el archivo con un enlace firmado de 2 minutos (cualquier miembro).
//  POST multipart (plantId, specId, archivo) → lo adjunta o lo reemplaza (DT o dueño). Se guarda
//  su SHA-256. Requiere la migración 20261229.
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean, COA_MAX_BYTES, COA_TIPOS } from "@/lib/registros";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALTA_MIGRACION = "Para adjuntar archivos a las especificaciones falta aplicar la migración 20261229_mejoras_feedback.sql en Supabase.";
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return err("No encontrado", 404);
  const db = getSupabaseAdmin();
  const { data: fila } = await db.from("material_specs").select("plant_id, archivo_path").eq("id", id).maybeSingle();
  if (!fila?.archivo_path) return err("No encontrado", 404);
  if (!(await getMembership(fila.plant_id))) return err("No tenés acceso", 403);
  const { data, error } = await db.storage.from("coas").createSignedUrl(fila.archivo_path, 120);
  if (error || !data) return err("No se pudo abrir el archivo", 500);
  return NextResponse.redirect(data.signedUrl);
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return err("Pedido inválido");
  const plantId = clean(form.get("plantId"), 40);
  const specId = clean(form.get("specId"), 40);
  if (!UUID.test(plantId) || !UUID.test(specId)) return err("Pedido inválido");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);

  const file = form.get("archivo");
  if (!(file instanceof Blob) || file.size === 0) return err("Elegí el archivo (PDF o foto).");
  const ext = COA_TIPOS[file.type];
  if (!ext) return err("El archivo tiene que ser un PDF o una foto (JPG, PNG, WEBP).", 415);
  if (file.size > COA_MAX_BYTES) return err("El archivo es muy pesado (máx. 4 MB).", 413);

  const db = getSupabaseAdmin();
  const { data: spec } = await db.from("material_specs").select("id").eq("id", specId).eq("plant_id", plantId).maybeSingle();
  if (!spec) return err("No se encontró la especificación", 404);

  const bytes = Buffer.from(await file.arrayBuffer());
  const sha = createHash("sha256").update(bytes).digest("hex");
  const nombre = file instanceof File ? clean(file.name, 160) : "";
  const path = `${plantId}/especificaciones/${specId}/${randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage.from("coas").upload(path, bytes, { contentType: file.type, upsert: false });
  if (upErr) return err("No se pudo guardar el archivo. Probá de nuevo.", 500);
  const { error } = await db
    .from("material_specs")
    .update({
      archivo_path: path,
      archivo_sha256: sha,
      archivo_media_type: file.type,
      archivo_nombre: nombre || null,
      updated_by_name: member.displayName,
    })
    .eq("id", specId)
    .eq("plant_id", plantId);
  if (error) {
    await db.storage.from("coas").remove([path]);
    if (error.code === "42703" || error.code === "PGRST204" || /column/i.test(error.message ?? "")) return err(FALTA_MIGRACION, 409);
    return err("No se pudo guardar el archivo", 500);
  }
  // El archivo anterior queda en el bucket: la versión vieja sigue verificable por su huella.
  return NextResponse.json({ ok: true, sha256: sha });
}
