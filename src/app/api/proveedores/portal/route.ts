// Portal del proveedor (sin login, con el token de su enlace):
//  GET ?t=  → nombre de la planta, del proveedor y los parámetros que la planta pide en cada COA.
//  POST     → sube un COA (multipart: t, archivo, producto, lote, vencimiento, fechaEntrega,
//             valores [JSON], notas). Queda guardado con su SHA-256 y no se puede cambiar.
import { plantaSoloLectura } from "@/lib/plan-acceso-servidor";
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { portalProveedoresHabilitado } from "@/lib/flags";
import { estadoIa } from "@/lib/ia-planta";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { clean, COA_MAX_BYTES, COA_TIPOS } from "@/lib/registros";
import { linkProveedorVigente, MAX_COAS_POR_DIA } from "@/lib/proveedores";
import { diaAR } from "@/lib/agenda";

export const runtime = "nodejs";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const APAGADO = "El portal de proveedores no está habilitado.";
const VENCIDO = "Este enlace venció o fue revocado. Pedile uno nuevo a la planta.";

export async function GET(req: Request) {
  if (!portalProveedoresHabilitado()) return err(APAGADO, 403);
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const db = getSupabaseAdmin();
  const link = await linkProveedorVigente(db, t);
  if (!link) return err(VENCIDO, 403);
  const [{ data: plant }, { data: specs }, { data: enviados }] = await Promise.all([
    db.from("plants").select("name").eq("id", link.plant_id).single(),
    db
      .from("material_specs")
      .select("id, product, supplier, parameters")
      .eq("plant_id", link.plant_id)
      .eq("active", true)
      .order("product"),
    db
      .from("coas_previos")
      .select("producto, lote, created_at")
      .eq("link_id", link.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  // Solo las especificaciones sin proveedor o de este proveedor.
  const prov = link.proveedor.trim().toLowerCase();
  const propias = (specs ?? []).filter(
    (s) => !s.supplier || s.supplier.trim().toLowerCase().includes(prov) || prov.includes(s.supplier.trim().toLowerCase())
  );
  return NextResponse.json({
    planta: plant?.name ?? "",
    proveedor: link.proveedor,
    vence: link.expires_at,
    especificaciones: propias.map((s) => ({ id: s.id, producto: s.product, parametros: s.parameters })),
    enviados: enviados ?? [],
    iaHabilitada: (await estadoIa(db, link.plant_id)).coa,
  });
}

export async function POST(req: Request) {
  if (!portalProveedoresHabilitado()) return err(APAGADO, 403);
  const form = await req.formData().catch(() => null);
  if (!form) return err("Pedido inválido");
  const db = getSupabaseAdmin();
  const link = await linkProveedorVigente(db, clean(form.get("t"), 80));
  if (!link) return err(VENCIDO, 403);
  if (await plantaSoloLectura(db, link.plant_id)) {
    return err("La planta no está recibiendo certificados por este enlace por ahora. Mandalo por el medio de siempre.", 402);
  }

  const producto = clean(form.get("producto"), 160);
  if (!producto) return err("Indicá el producto.");
  const vencimiento = clean(form.get("vencimiento"), 10);
  if (vencimiento && !FECHA.test(vencimiento)) return err("La fecha de vencimiento no es válida.");
  const fechaEntrega = clean(form.get("fechaEntrega"), 10);
  if (fechaEntrega && !FECHA.test(fechaEntrega)) return err("La fecha de entrega no es válida.");

  let valores: { name: string; unit: string | null; value: number | null }[] = [];
  try {
    const crudo = JSON.parse(String(form.get("valores") ?? "[]"));
    if (Array.isArray(crudo)) {
      valores = crudo.slice(0, 30).map((v) => {
        const n = v?.value === null || v?.value === "" || v?.value === undefined ? null : Number(String(v.value).replace(",", "."));
        return {
          name: clean(v?.name, 80),
          unit: clean(v?.unit, 20) || null,
          value: n !== null && Number.isFinite(n) ? n : null,
        };
      }).filter((v) => v.name);
    }
  } catch {
    return err("Los valores no son válidos.");
  }

  const file = form.get("archivo");
  if (!(file instanceof Blob) || file.size === 0) return err("Adjuntá el certificado (foto o PDF).");
  const ext = COA_TIPOS[file.type];
  if (!ext) return err("El certificado tiene que ser una foto (JPG, PNG, WEBP) o un PDF.", 415);
  if (file.size > COA_MAX_BYTES) return err("El archivo es muy pesado (máx. 4 MB).", 413);

  const desde = new Date(Date.now() - 86400_000).toISOString();
  const { count } = await db
    .from("coas_previos")
    .select("id", { count: "exact", head: true })
    .eq("link_id", link.id)
    .gte("created_at", desde);
  if ((count ?? 0) >= MAX_COAS_POR_DIA) return err("Se enviaron muchos certificados hoy. Probá mañana o avisale a la planta.", 429);

  const bytes = Buffer.from(await file.arrayBuffer());
  const sha = createHash("sha256").update(bytes).digest("hex");
  const path = `${link.plant_id}/proveedores/${diaAR(new Date()).slice(0, 7)}/${randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage.from("coas").upload(path, bytes, { contentType: file.type, upsert: false });
  if (upErr) return err("No se pudo guardar el archivo. Probá de nuevo.", 500);
  const { error } = await db.from("coas_previos").insert({
    plant_id: link.plant_id,
    link_id: link.id,
    proveedor: link.proveedor,
    producto,
    lote: clean(form.get("lote"), 100) || null,
    vencimiento: vencimiento || null,
    fecha_entrega: fechaEntrega || null,
    valores,
    notas: clean(form.get("notas"), 500) || null,
    path,
    sha256: sha,
    media_type: file.type,
  });
  if (error) {
    await db.storage.from("coas").remove([path]);
    return err("No se pudo guardar el certificado. Probá de nuevo.", 500);
  }
  return NextResponse.json({ ok: true, sha256: sha });
}
