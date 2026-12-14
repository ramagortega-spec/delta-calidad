// Publica una versión de un POE (multipart): plantId, codigo, titulo, vigenteDesde (YYYY-MM-DD),
// motivo (obligatorio desde la versión 2) y archivo (PDF o foto). DT o dueño.
// La versión la numera la base (publicar_poe) y la anterior deja de regir en la misma transacción.
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import {
  CODIGO_POE,
  faltaTablaPoe,
  MENSAJE_FALTA_MIGRACION_POE,
  normalizarCodigo,
  POE_BUCKET,
  POE_MAX_BYTES,
  tipoArchivoPoe,
} from "@/lib/poe";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  const plantId = String(form.get("plantId") ?? "");
  if (!UUID.test(plantId)) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });
  const member = await getMembership(plantId);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const db = getSupabaseAdmin();
  const bloqueo = await bloqueoPlan(db, plantId);
  if (bloqueo) return bloqueo;

  const codigo = normalizarCodigo(clean(form.get("codigo"), 40));
  const titulo = clean(form.get("titulo"), 200);
  const vigenteDesde = clean(form.get("vigenteDesde"), 10);
  const motivo = clean(form.get("motivo"), 500);
  if (!CODIGO_POE.test(codigo)) {
    return NextResponse.json(
      { error: "El código va sin espacios, con letras, números, punto o guion (máx. 30). Ej.: POES-01" },
      { status: 400 }
    );
  }
  if (titulo.length < 3) return NextResponse.json({ error: "Escribí el título del procedimiento" }, { status: 400 });
  if (!FECHA.test(vigenteDesde) || Number.isNaN(Date.parse(`${vigenteDesde}T12:00:00Z`))) {
    return NextResponse.json({ error: "Indicá desde cuándo rige" }, { status: 400 });
  }

  const { data: previas, error: prevErr } = await db
    .from("poe_documentos")
    .select("id")
    .eq("plant_id", plantId)
    .eq("codigo", codigo)
    .limit(1);
  if (faltaTablaPoe(prevErr)) return NextResponse.json({ error: MENSAJE_FALTA_MIGRACION_POE }, { status: 503 });
  if ((previas ?? []).length > 0 && motivo.length < 3) {
    return NextResponse.json({ error: "Contá en una línea qué cambió respecto de la versión anterior" }, { status: 400 });
  }

  const file = form.get("archivo");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "Elegí el archivo del POE" }, { status: 400 });
  if (file.size > POE_MAX_BYTES) return NextResponse.json({ error: "El archivo es muy pesado (máx. 10 MB)" }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  const tipo = tipoArchivoPoe(buf);
  if (!tipo) return NextResponse.json({ error: "El archivo tiene que ser PDF, JPG, PNG o WEBP" }, { status: 415 });

  const path = `${plantId}/${codigo}/${randomUUID()}.${tipo.ext}`;
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const { error: upErr } = await db.storage.from(POE_BUCKET).upload(path, buf, { contentType: tipo.mediaType, upsert: false });
  if (upErr) {
    console.error("poe upload:", upErr);
    return NextResponse.json({ error: "No se pudo guardar el archivo" }, { status: 500 });
  }
  const { data, error } = await db.rpc("publicar_poe", {
    p_plant_id: plantId,
    p_codigo: codigo,
    p_titulo: titulo,
    p_vigente_desde: vigenteDesde,
    p_motivo: motivo || null,
    p_path: path,
    p_sha256: sha256,
    p_media_type: tipo.mediaType,
    p_bytes: buf.length,
    p_publicado_por: member.user.id,
    p_publicado_por_nombre: member.displayName,
  });
  if (error || !data) {
    console.error("poe publicar:", error);
    await db.storage.from(POE_BUCKET).remove([path]);
    if (faltaTablaPoe(error)) return NextResponse.json({ error: MENSAJE_FALTA_MIGRACION_POE }, { status: 503 });
    return NextResponse.json({ error: "No se pudo publicar el POE" }, { status: 500 });
  }
  const doc = data as { id: string; codigo: string; version: number };
  return NextResponse.json({ id: doc.id, codigo: doc.codigo, version: doc.version });
}
