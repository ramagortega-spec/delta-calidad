// Autoinspección BPM con puntaje. Solo DT o dueño.
//  POST { plantId, fecha, sector, respuestas, observaciones, oportunidadesMejora, mejorasObservadas,
//         abrirCapa, capaItems } → guarda la recorrida. El servidor calcula el puntaje y el semáforo
//         con los límites de aceptación de la planta (nunca el navegador) y, si se pide, abre una
//         CAPA solo con los ítems elegidos, cada uno con cuántas veces se repitió.
//  POST { accion: "config", plantId, config } → guarda los límites de aceptación de la planta.
// Sin la migración 20261228 responde que falta aplicarla. Sin la 20261229 sigue andando como antes
// (sin parciales, sin límites propios ni notas de mejora) y avisa si se usa algo nuevo.
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { programarAvisoDesvio } from "@/lib/avisos";
import { CONFIG_DEFECTO, evaluar, ITEMS, limpiarConfig, limpiarRespuestas, repeticiones, type Autoinspeccion, type ConfigAutoinspeccion } from "@/lib/autoinspeccion";
import { hoyAR } from "@/lib/saldos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_ATRAS = 30;
const FALTA_MIGRACION = "Falta aplicar la migración 20261228_autoinspeccion_bpm.sql en Supabase.";
const FALTA_MEJORAS =
  "Para usar cumple parcialmente, notas de mejora, límites propios o elegir qué va a la CAPA falta aplicar la migración 20261229_mejoras_feedback.sql en Supabase.";
const sinColumna = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /column/i.test(e.message ?? ""));

/** Límites de aceptación de la planta; sin la migración 20261229, los de siempre. */
async function configDePlanta(db: ReturnType<typeof getSupabaseAdmin>, plantId: string): Promise<{ config: ConfigAutoinspeccion; propia: boolean }> {
  const { data, error } = await db.from("autoinspeccion_config").select("*").eq("plant_id", plantId).maybeSingle();
  if (error || !data) return { config: CONFIG_DEFECTO, propia: false };
  return { config: limpiarConfig(data), propia: true };
}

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

  if (body.accion === "config") {
    const c = limpiarConfig(body.config);
    const { error } = await db.from("autoinspeccion_config").upsert(
      {
        plant_id: plantId,
        umbral_verde: c.umbralVerde,
        umbral_amarillo: c.umbralAmarillo,
        valor_parcial: c.valorParcial,
        critico_impide_verde: c.criticoImpideVerde,
        repeticiones_capa: c.repeticionesCapa,
        criterios: c.criterios,
        updated_by: member.user.id,
        updated_by_name: member.displayName,
      },
      { onConflict: "plant_id" }
    );
    if (sinTabla(error)) return err(FALTA_MEJORAS, 409);
    if (error) return err("No se pudieron guardar los límites", 500);
    return NextResponse.json({ ok: true, config: c });
  }

  const hoy = hoyAR();
  const fecha = clean(body.fecha, 10) || hoy;
  const minimo = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIAS_ATRAS * 86400_000).toISOString().slice(0, 10);
  if (!FECHA.test(fecha) || fecha > hoy || fecha < minimo) return err(`La fecha tiene que ser de hoy o de los últimos ${DIAS_ATRAS} días`);
  const sector = clean(body.sector, 120) || null;
  const observaciones = clean(body.observaciones, 2000) || null;
  const oportunidadesMejora = clean(body.oportunidadesMejora, 2000) || null;
  const mejorasObservadas = clean(body.mejorasObservadas, 2000) || null;
  const respuestas = limpiarRespuestas(body.respuestas);
  const { config, propia } = await configDePlanta(db, plantId);
  const res = evaluar(respuestas, config);
  if (res.sinResponder > 0) return err(`Faltan ${res.sinResponder} de ${ITEMS.length} ítems por responder`);
  if (res.puntaje === null) return err("Todos los ítems quedaron como no aplica: no hay puntaje");

  // Ítems que van a la CAPA: los que eligió el responsable, entre los que no cumplen o cumplen
  // parcialmente. Sin lista, van todos los que no cumplen (como antes).
  const idsFalla = new Set(res.fallas.map((f) => f.id));
  const capaItems = Array.isArray(body.capaItems)
    ? [...new Set((body.capaItems as unknown[]).filter((x): x is string => typeof x === "string" && idsFalla.has(x)))]
    : res.fallas.filter((f) => f.r === "no_cumple").map((f) => f.id);

  const base = {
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
  };
  let { data: fila, error } = await db
    .from("autoinspecciones")
    .insert({
      ...base,
      cumple_parcial: res.parcial,
      oportunidades_mejora: oportunidadesMejora,
      mejoras_observadas: mejorasObservadas,
      limites: config,
      capa_items: body.abrirCapa === true ? capaItems : [],
    })
    .select("id")
    .single();
  if (sinColumna(error)) {
    // Base sin la migración 20261229: se guarda como antes si no se usó nada nuevo.
    const usaNuevo =
      res.parcial > 0 ||
      !!oportunidadesMejora ||
      !!mejorasObservadas ||
      propia ||
      Object.values(respuestas).some((x) => x.om || x.mo);
    if (usaNuevo) return err(FALTA_MEJORAS, 409);
    ({ data: fila, error } = await db.from("autoinspecciones").insert(base).select("id").single());
  }
  if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
  if (error || !fila) return err("No se pudo guardar la autoinspección", 500);

  let capaId: string | null = null;
  const enCapa = res.fallas.filter((f) => capaItems.includes(f.id));
  if (body.abrirCapa === true && enCapa.length > 0) {
    const { data: plant } = await db.from("plants").select("technical_director").eq("id", plantId).single();
    // Contador: cuántas veces se repitió cada ítem en el último año (sin contar esta recorrida).
    const desde = new Date(Date.parse(`${fecha}T00:00:00Z`) - 365 * 86400_000).toISOString().slice(0, 10);
    const { data: previas } = await db
      .from("autoinspecciones")
      .select("respuestas")
      .eq("plant_id", plantId)
      .gte("fecha", desde)
      .neq("id", fila.id)
      .limit(500);
    const veces = repeticiones((previas ?? []) as Pick<Autoinspeccion, "respuestas">[]);
    const n = enCapa.length;
    const criticos = enCapa.filter((f) => f.critico && f.r === "no_cumple").length;
    const lugar = sector ? ` ${sector}` : "";
    const { data: capa, error: capaErr } = await db
      .from("capas")
      .insert({
        plant_id: plantId,
        checkpoint_id: null,
        source: "manual",
        severity: criticos > 0 ? "alta" : "media",
        title: `Autoinspección BPM${lugar}: ${n} ${n === 1 ? "hallazgo" : "hallazgos"} (${res.puntaje}%)`.slice(0, 300),
        description: enCapa
          .map((f) => {
            const rep = veces[f.id] ? ` · se repite: ${veces[f.id] + 1}.ª vez en el último año` : "";
            const parcial = f.r === "cumple_parcial" ? "[Parcial] " : "";
            return `${f.critico && f.r === "no_cumple" ? "[Crítico] " : ""}${parcial}${f.seccion}: ${f.texto}${f.obs ? ` (${f.obs})` : ""}${rep}`;
          })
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
