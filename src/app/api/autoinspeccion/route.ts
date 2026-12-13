// Autoinspección BPM con puntaje. POST { plantId, fecha, sector, respuestas, observaciones,
// abrirCapa }, solo DT o dueño. El servidor calcula el puntaje y el semáforo (nunca el navegador)
// y, si se pide y hay ítems que no cumplen, abre una CAPA con esos ítems.
// Sin la migración 20261228 responde que falta aplicarla.
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { programarAvisoDesvio } from "@/lib/avisos";
import { evaluar, ITEMS, limpiarRespuestas } from "@/lib/autoinspeccion";
import { hoyAR } from "@/lib/saldos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_ATRAS = 30;
const FALTA_MIGRACION = "Falta aplicar la migración 20261228_autoinspeccion_bpm.sql en Supabase.";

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

  const hoy = hoyAR();
  const fecha = clean(body.fecha, 10) || hoy;
  const minimo = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIAS_ATRAS * 86400_000).toISOString().slice(0, 10);
  if (!FECHA.test(fecha) || fecha > hoy || fecha < minimo) return err(`La fecha tiene que ser de hoy o de los últimos ${DIAS_ATRAS} días`);
  const sector = clean(body.sector, 120) || null;
  const observaciones = clean(body.observaciones, 2000) || null;
  const respuestas = limpiarRespuestas(body.respuestas);
  const res = evaluar(respuestas);
  if (res.sinResponder > 0) return err(`Faltan ${res.sinResponder} de ${ITEMS.length} ítems por responder`);
  if (res.puntaje === null) return err("Todos los ítems quedaron como no aplica: no hay puntaje");

  const { data: fila, error } = await db
    .from("autoinspecciones")
    .insert({
      plant_id: plantId,
      fecha,
      sector,
      respuestas,
      puntaje: res.puntaje,
      cumple: res.cumple,
      no_cumple: res.noCumple,
      no_aplica: res.noAplica,
      criticos_no_cumple: res.criticosNoCumple,
      semaforo: res.semaforo,
      observaciones,
      realizada_por: member.user.id,
      realizada_por_nombre: member.displayName,
    })
    .select("id")
    .single();
  if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
  if (error || !fila) return err("No se pudo guardar la autoinspección", 500);

  let capaId: string | null = null;
  if (body.abrirCapa === true && res.fallas.length > 0) {
    const { data: plant } = await db.from("plants").select("technical_director").eq("id", plantId).single();
    const n = res.fallas.length;
    const lugar = sector ? ` ${sector}` : "";
    const { data: capa, error: capaErr } = await db
      .from("capas")
      .insert({
        plant_id: plantId,
        checkpoint_id: null,
        source: "manual",
        severity: res.criticosNoCumple > 0 ? "alta" : "media",
        title: `Autoinspección BPM${lugar}: ${n} ${n === 1 ? "ítem no cumple" : "ítems no cumplen"} (${res.puntaje}%)`.slice(0, 300),
        description: res.fallas
          .map((f) => `${f.critico ? "[Crítico] " : ""}${f.seccion}: ${f.texto}${f.obs ? ` (${f.obs})` : ""}`)
          .join("\n")
          .slice(0, 4000),
        corrective_action: null,
        responsible: (plant?.technical_director as string | null) || "Encargado de Calidad",
        status: "abierta",
        reported_by: member.displayName,
      })
      .select("id")
      .single();
    if (!capaErr && capa) {
      capaId = capa.id as string;
      programarAvisoDesvio(capaId);
      await db.from("autoinspecciones").update({ capa_id: capaId }).eq("id", fila.id);
    }
  }

  return NextResponse.json({ ok: true, id: fila.id, puntaje: res.puntaje, semaforo: res.semaforo, capaId });
}
