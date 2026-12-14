// COAs recibidos (certificados de análisis que todavía no se usaron en una recepción).
//  GET ?plantId=  → los de los últimos 60 días, los que subió un proveedor por su enlace y los que
//                   cargó la planta (por ejemplo, los que llegan por mail). Cualquier miembro.
//  POST multipart (plantId, archivo, proveedor, producto, lote?, vencimiento?, fechaEntrega?, notas?)
//                 → la planta sube un COA que le llegó por mail o en papel. Solo DT o dueño.
// Queda guardado con su SHA-256 y no se puede cambiar. En la recepción, el operario lo elige de la
// lista igual que los del portal de proveedores. Subir desde el panel requiere la migración 20261230.
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean, COA_MAX_BYTES, COA_TIPOS } from "@/lib/registros";
import { diaAR } from "@/lib/agenda";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FALTA_MIGRACION = "Para subir COAs desde el panel falta aplicar la migración 20261230_mejoras_feedback.sql en Supabase.";
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const plantId = new URL(req.url).searchParams.get("plantId") ?? "";
  if (!UUID.test(plantId)) return err("Falta la planta");
  if (!(await getMembership(plantId))) return err("No tenés acceso a esta planta", 403);
  const db = getSupabaseAdmin();
  const desde = new Date(Date.now() - 60 * 86400_000).toISOString();
  let { data: coas, error } = await db
    .from("coas_previos")
    .select("id, proveedor, producto, lote, vencimiento, fecha_entrega, notas, link_id, cargado_por_nombre, created_at")
    .eq("plant_id", plantId)
    .gte("created_at", desde)
    .order("created_at", { ascending: false })
    .limit(150);
  let migrado = true;
  if (error) {
    // Sin la migración 20261230 no existe cargado_por_nombre: se listan solo los del portal.
    migrado = false;
    ({ data: coas } = (await db
      .from("coas_previos")
      .select("id, proveedor, producto, lote, vencimiento, fecha_entrega, notas, link_id, created_at")
      .eq("plant_id", plantId)
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(150)) as { data: typeof coas });
  }
  const ids = (coas ?? []).map((c) => c.id);
  const { data: usados } = ids.length
    ? await db.from("reception_logs").select("coa_previo_id, recorded_at").in("coa_previo_id", ids)
    : { data: [] as { coa_previo_id: string; recorded_at: string }[] };
  const usadoEn = new Map((usados ?? []).map((u) => [u.coa_previo_id as string, u.recorded_at as string]));
  return NextResponse.json({
    migrado,
    coas: (coas ?? []).map((c) => ({ ...c, recibidoEn: usadoEn.get(c.id) ?? null })),
  });
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return err("Pedido inválido");
  const plantId = clean(form.get("plantId"), 40);
  if (!UUID.test(plantId)) return err("Falta la planta");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);
  const db = getSupabaseAdmin();
  {
    const bloqueo = await bloqueoPlan(db, plantId);
    if (bloqueo) return bloqueo;
  }

  const proveedor = clean(form.get("proveedor"), 160);
  if (!proveedor) return err("Indicá el proveedor.");
  const producto = clean(form.get("producto"), 160);
  if (!producto) return err("Indicá el producto.");
  const vencimiento = clean(form.get("vencimiento"), 10);
  if (vencimiento && !FECHA.test(vencimiento)) return err("La fecha de vencimiento no es válida.");
  const fechaEntrega = clean(form.get("fechaEntrega"), 10);
  if (fechaEntrega && !FECHA.test(fechaEntrega)) return err("La fecha de entrega no es válida.");

  const file = form.get("archivo");
  if (!(file instanceof Blob) || file.size === 0) return err("Adjuntá el certificado (PDF o foto).");
  const ext = COA_TIPOS[file.type];
  if (!ext) return err("El certificado tiene que ser un PDF o una foto (JPG, PNG, WEBP).", 415);
  if (file.size > COA_MAX_BYTES) return err("El archivo es muy pesado (máx. 4 MB). Si es un PDF escaneado, probá guardarlo con menos calidad.", 413);

  const bytes = Buffer.from(await file.arrayBuffer());
  const sha = createHash("sha256").update(bytes).digest("hex");
  const path = `${plantId}/cargados/${diaAR(new Date()).slice(0, 7)}/${randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage.from("coas").upload(path, bytes, { contentType: file.type, upsert: false });
  if (upErr) return err("No se pudo guardar el archivo. Probá de nuevo.", 500);
  const { data, error } = await db
    .from("coas_previos")
    .insert({
      plant_id: plantId,
      link_id: null,
      proveedor,
      producto,
      lote: clean(form.get("lote"), 100) || null,
      vencimiento: vencimiento || null,
      fecha_entrega: fechaEntrega || null,
      valores: [],
      notas: clean(form.get("notas"), 500) || null,
      path,
      sha256: sha,
      media_type: file.type,
      cargado_por: member.user.id,
      cargado_por_nombre: member.displayName,
    })
    .select("id")
    .single();
  if (error || !data) {
    await db.storage.from("coas").remove([path]);
    if (error && (error.code === "23502" || error.code === "42703" || error.code === "PGRST204" || /column|link/i.test(error.message ?? ""))) {
      return err(FALTA_MIGRACION, 409);
    }
    return err("No se pudo guardar el certificado. Probá de nuevo.", 500);
  }
  return NextResponse.json({ ok: true, id: data.id, sha256: sha });
}
