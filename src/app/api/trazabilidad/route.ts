// Trazabilidad: lotes producidos (con sus insumos), despachos a clientes, anulaciones con motivo
// y simulacros de retiro. Todo POST con { accion, plantId, ... }.
//  - "rastrear": cualquier miembro; devuelve el alcance y un borrador de aviso para el DT.
//  - "lote", "despacho", "anular", "simulacro": DT o dueño.
// Nada se borra ni se edita: un error se corrige anulando con motivo y cargando de nuevo.
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { borradorAviso, rastrear, type Criterio } from "@/lib/trazabilidad";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MAX_INSUMOS = 40;

const fecha = (v: unknown) => {
  const s = clean(v, 10);
  return FECHA.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

function criterioDe(v: unknown): Criterio | null {
  const c = (v ?? {}) as Record<string, unknown>;
  if (c.tipo === "lote") {
    const codigo = clean(c.codigo, 80);
    return codigo ? { tipo: "lote", codigo } : null;
  }
  if (c.tipo === "insumo") {
    const lote = clean(c.lote, 80);
    if (!lote) return null;
    const producto = clean(c.producto, 120) || undefined;
    const proveedor = clean(c.proveedor, 120) || undefined;
    return { tipo: "insumo", lote, producto, proveedor };
  }
  return null;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err("Pedido inválido");
  const plantId = clean(body.plantId, 40);
  if (!UUID.test(plantId)) return err("Falta la planta");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  const db = getSupabaseAdmin();
  const accion = body.accion;

  if (accion === "rastrear") {
    const criterio = criterioDe(body.criterio);
    if (!criterio) return err("Indicá el lote a buscar");
    const { data: planta } = await db
      .from("plants")
      .select("name, rne, location, technical_director")
      .eq("id", plantId)
      .single();
    const resultado = await rastrear(db, plantId, criterio);
    return NextResponse.json({ resultado, borrador: borradorAviso(resultado, planta ?? { name: "" }) });
  }

  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), plantId);
    if (bloqueo) return bloqueo;
  }
  const autor = { creado_por: member.user.id, creado_por_nombre: member.displayName };

  if (accion === "lote") {
    const codigo = clean(body.codigo, 80);
    const producto = clean(body.producto, 120);
    const elaboracion = fecha(body.fechaElaboracion);
    if (!codigo || !producto || !elaboracion) return err("Completá código, producto y fecha de elaboración");
    const vencimiento = body.vencimiento ? fecha(body.vencimiento) : null;
    if (body.vencimiento && !vencimiento) return err("La fecha de vencimiento no es válida");
    if (vencimiento && vencimiento < elaboracion) return err("El vencimiento no puede ser anterior a la elaboración");

    const crudos = Array.isArray(body.insumos) ? body.insumos.slice(0, MAX_INSUMOS + 1) : [];
    if (crudos.length > MAX_INSUMOS) return err(`Cada lote admite hasta ${MAX_INSUMOS} insumos`);
    const insumos = crudos
      .map((x) => {
        const i = (x ?? {}) as Record<string, unknown>;
        const rec = clean(i.receptionLogId, 40);
        return {
          reception_log_id: UUID.test(rec) ? rec : null,
          insumo_producto: clean(i.producto, 120) || null,
          insumo_proveedor: clean(i.proveedor, 120) || null,
          insumo_lote: clean(i.lote, 80) || null,
          cantidad: clean(i.cantidad, 60) || null,
        };
      })
      .filter((i) => i.reception_log_id || i.insumo_producto);
    if (insumos.length === 0) return err("Agregá al menos un insumo, de una recepción o a mano");
    const recIds = insumos.map((i) => i.reception_log_id).filter(Boolean) as string[];
    if (recIds.length) {
      const { data: recs } = await db.from("reception_logs").select("id").eq("plant_id", plantId).in("id", recIds);
      if ((recs ?? []).length !== new Set(recIds).size) return err("Alguna recepción no es de esta planta");
    }

    const { data: lote, error } = await db
      .from("lotes_produccion")
      .insert({
        plant_id: plantId,
        codigo,
        producto,
        fecha_elaboracion: elaboracion,
        vencimiento,
        cantidad: clean(body.cantidad, 60) || null,
        notas: clean(body.notas, 500) || null,
        ...autor,
      })
      .select("id")
      .single();
    if (error?.code === "23505") return err("Ya hay un lote activo con ese código", 409);
    if (error || !lote) return err("No se pudo guardar el lote", 500);
    const { error: insErr } = await db
      .from("lote_insumos")
      .insert(insumos.map((i) => ({ ...i, plant_id: plantId, lote_id: lote.id })));
    if (insErr) {
      // Los lotes no se borran: se anula para que quede constancia y se pueda cargar de nuevo.
      await db
        .from("lotes_produccion")
        .update({ anulado_motivo: "No se pudieron guardar sus insumos", anulado_por_nombre: "Grapalia" })
        .eq("id", lote.id);
      return err("No se pudieron guardar los insumos del lote. Probá de nuevo.", 500);
    }
    return NextResponse.json({ id: lote.id });
  }

  if (accion === "despacho") {
    const loteId = clean(body.loteId, 40);
    const cliente = clean(body.cliente, 160);
    const f = fecha(body.fecha);
    if (!UUID.test(loteId) || !cliente || !f) return err("Completá lote, cliente y fecha");
    const { data, error } = await db
      .from("despachos")
      .insert({
        plant_id: plantId,
        lote_id: loteId,
        cliente,
        cliente_contacto: clean(body.contacto, 160) || null,
        fecha: f,
        cantidad: clean(body.cantidad, 60) || null,
        remito: clean(body.remito, 60) || null,
        ...autor,
      })
      .select("id")
      .single();
    if (error?.message?.includes("anulado")) return err("El lote no es de esta planta o está anulado");
    if (error || !data) return err("No se pudo guardar el despacho", 500);
    return NextResponse.json({ id: data.id });
  }

  if (accion === "anular") {
    const tabla = body.tabla === "lote" ? "lotes_produccion" : body.tabla === "despacho" ? "despachos" : null;
    const id = clean(body.id, 40);
    const motivo = clean(body.motivo, 300);
    if (!tabla || !UUID.test(id)) return err("Pedido inválido");
    if (motivo.length < 5) return err("Escribí el motivo de la anulación");
    if (tabla === "lotes_produccion") {
      const { count } = await db
        .from("despachos")
        .select("id", { count: "exact", head: true })
        .eq("lote_id", id)
        .is("anulado_at", null);
      if ((count ?? 0) > 0) return err("Anulá primero los despachos de este lote");
    }
    const { data, error } = await db
      .from(tabla)
      .update({ anulado_motivo: motivo, anulado_por_nombre: member.displayName })
      .eq("id", id)
      .eq("plant_id", plantId)
      .is("anulado_at", null)
      .select("id");
    if (error) return err("No se pudo anular", 500);
    if (!data?.length) return err("No se encontró o ya estaba anulado", 404);
    return NextResponse.json({ ok: true });
  }

  if (accion === "simulacro") {
    const criterio = criterioDe(body.criterio);
    if (!criterio) return err("Indicá el lote a buscar");
    const tipo = body.tipo === "real" ? "real" : "simulacro";
    const seg = Number(body.duracionSeg);
    const duracion = Number.isFinite(seg) && seg >= 0 && seg < 7 * 86400 ? Math.round(seg) : null;
    const resultado = await rastrear(db, plantId, criterio);
    const { data, error } = await db
      .from("simulacros_retiro")
      .insert({
        plant_id: plantId,
        tipo,
        criterio,
        resultado,
        lotes: resultado.lotes.length,
        clientes: resultado.clientes.length,
        duracion_seg: duracion,
        notas: clean(body.notas, 1000) || null,
        ...autor,
      })
      .select("id")
      .single();
    if (error || !data) return err("No se pudo registrar", 500);
    return NextResponse.json({ id: data.id });
  }

  return err("Acción desconocida");
}
