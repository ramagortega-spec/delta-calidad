// Bajas de un lote producido o de un insumo recibido (descarte, merma o cierre), para el saldo
// por lote. Todo POST con { accion, plantId, ... }, solo DT o dueño:
//  - "crear": { loteId | receptionLogId, tipo, cantidad, motivo, fecha }.
//  - "anular": { id, motivo } (no se borra: queda anulada con motivo y quién).
// Sin la migración 20261227 responde que falta aplicarla.
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { parseCantidad, hoyAR } from "@/lib/saldos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const TIPOS = ["descarte", "merma", "cierre"] as const;
const FALTA_MIGRACION = "Falta aplicar la migración 20261227_saldos_lotes.sql en Supabase.";

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const sinTabla = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err("Pedido inválido");
  const plantId = clean(body.plantId, 40);
  if (!UUID.test(plantId)) return err("Falta la planta");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);
  const db = getSupabaseAdmin();
  {
    const bloqueo = await bloqueoPlan(db, plantId);
    if (bloqueo) return bloqueo;
  }

  if (body.accion === "crear") {
    const loteId = clean(body.loteId, 40);
    const receptionLogId = clean(body.receptionLogId, 40);
    if (!!loteId === !!receptionLogId) return err("Elegí el lote o el insumo");
    if ((loteId && !UUID.test(loteId)) || (receptionLogId && !UUID.test(receptionLogId))) return err("Lote inválido");
    const tipo = TIPOS.find((t) => t === body.tipo);
    if (!tipo) return err("Elegí si es descarte, merma o cierre");
    const cantidad = clean(body.cantidad, 60) || null;
    if (tipo !== "cierre") {
      if (!cantidad) return err("Escribí la cantidad (por ejemplo, 5 kg)");
      if (!parseCantidad(cantidad)) return err('No se entiende la cantidad. Escribila como "5 kg", "12 u" o "3 cajas".');
    }
    const motivo = clean(body.motivo, 500);
    if (!motivo) return err("Escribí el motivo");
    const hoy = hoyAR();
    const fecha = clean(body.fecha, 10) || hoy;
    if (!FECHA.test(fecha) || fecha > hoy) return err("La fecha no puede ser futura");

    const { data, error } = await db
      .from("lote_bajas")
      .insert({
        plant_id: plantId,
        lote_id: loteId || null,
        reception_log_id: receptionLogId || null,
        tipo,
        cantidad,
        motivo,
        fecha,
        creado_por: member.user.id,
        creado_por_nombre: member.displayName,
      })
      .select("id")
      .single();
    if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
    if (error) return err(/esta planta|anulado/i.test(error.message) ? error.message : "No se pudo guardar la baja", 400);
    return NextResponse.json({ ok: true, id: data?.id });
  }

  if (body.accion === "anular") {
    const id = clean(body.id, 40);
    if (!UUID.test(id)) return err("Baja inválida");
    const motivo = clean(body.motivo, 500);
    if (!motivo) return err("Escribí por qué la anulás");
    const { data, error } = await db
      .from("lote_bajas")
      .update({ anulado_motivo: motivo, anulado_por_nombre: member.displayName, anulado_at: new Date().toISOString() })
      .eq("id", id)
      .eq("plant_id", plantId)
      .is("anulado_at", null)
      .select("id");
    if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
    if (error) return err("No se pudo anular la baja", 500);
    if (!data?.length) return err("La baja no existe o ya estaba anulada", 404);
    return NextResponse.json({ ok: true });
  }

  return err("Acción desconocida");
}
