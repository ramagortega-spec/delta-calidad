// Avisos por correo y por WhatsApp: encolar y enviar. Solo servidor (usa service role).
// - Desvío nuevo: al abrirse una CAPA (fuera de rango, POES no conforme, recepción con
//   observaciones o reporte manual) se avisa a los destinatarios de la planta.
// - Recordatorio: una vez por día (cron) se avisa qué falta cargar en el período en curso.
// Cada aviso queda en avisos_enviados, una fila por destinatario y canal encendido, con su
// estado; la clave única (tipo, referencia, destinatario, canal) impide mandarlo dos veces.
// - CAPAs vencidas: el día después de que vence una y los lunes mientras sigan abiertas, a los que
//   reciben el recordatorio y al responsable de cada CAPA si figura como destinatario.
// Si el envío falla, el cron lo reintenta. Un canal apagado no encola nada.
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { diaAR, estadoPunto } from "@/lib/agenda";
import { conMeta } from "@/lib/puntos";
import {
  esResponsable,
  listaCapas,
  listaFaltantes,
  textoCorreo,
  tocaAvisarCapas,
  tocaRecordar,
} from "@/lib/avisos-texto";
import { correoHabilitado, enviarCorreo } from "@/lib/correo";
import { desdePeriodos, momentosPorPunto } from "@/lib/pendientes";
import { ordenPuntos } from "@/lib/format";
import { PLANTILLAS, enviarPlantilla, whatsappHabilitado } from "@/lib/whatsapp";
import type { CapaSeverity, Checkpoint } from "@/lib/types";

const NIVEL: Record<CapaSeverity, number> = { baja: 0, media: 1, alta: 2, critica: 3 };
const SEVERIDAD_TEXTO: Record<CapaSeverity, string> = { baja: "baja", media: "media", alta: "alta", critica: "crítica" };
/** Tope de avisos de desvío por planta y por hora (una planilla por foto puede abrir muchos). */
const MAX_DESVIOS_POR_HORA = 20;
const MAX_INTENTOS = 3;

export type Canal = "correo" | "whatsapp";

/** Canales con sus variables cargadas y encendidos. */
export function canalesHabilitados(): Canal[] {
  const c: Canal[] = [];
  if (correoHabilitado()) c.push("correo");
  if (whatsappHabilitado()) c.push("whatsapp");
  return c;
}

export function avisosHabilitados(): boolean {
  return canalesHabilitados().length > 0;
}

export interface Destinatario {
  id: string;
  plant_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  desvios: boolean;
  severidad_minima: CapaSeverity;
  recordatorio: boolean;
  active: boolean;
}

interface FilaAviso {
  plant_id: string;
  destinatario_id: string;
  canal: Canal;
  kind: "desvio" | "recordatorio" | "capas_vencidas";
  ref: string;
  destino: string;
  template: string;
  params: string[];
  status?: "pendiente" | "omitido";
  error?: string | null;
}

/**
 * Después de responder al operario, encola y envía el aviso del desvío recién abierto.
 * No demora la carga ni la hace fallar: cualquier error queda en el registro del aviso.
 */
export function programarAvisoDesvio(capaId: string | null | undefined): void {
  if (!capaId || !avisosHabilitados()) return;
  const tarea = async () => {
    try {
      const db = getSupabaseAdmin();
      const ids = await encolarDesvio(db, capaId);
      if (ids.length) await despachar(db, ids);
    } catch (e) {
      console.error("Aviso de desvío", e instanceof Error ? e.message : e);
    }
  };
  try {
    after(tarea);
  } catch {
    // Fuera de un pedido (por ejemplo en un script): se ejecuta sin esperar.
    void tarea();
  }
}

/** Crea las filas del aviso de un desvío. Devuelve los ids pendientes de envío. */
export async function encolarDesvio(db: SupabaseClient, capaId: string): Promise<string[]> {
  const { data: capa } = await db
    .from("capas")
    .select("id, plant_id, severity, title")
    .eq("id", capaId)
    .maybeSingle();
  if (!capa) return [];
  const { data: plant } = await db.from("plants").select("name").eq("id", capa.plant_id).maybeSingle();
  const { data: dest } = await db
    .from("avisos_destinatarios")
    .select("*")
    .eq("plant_id", capa.plant_id)
    .eq("active", true)
    .eq("desvios", true);
  const severidad = (capa.severity as CapaSeverity) in NIVEL ? (capa.severity as CapaSeverity) : "media";
  const lista = ((dest ?? []) as Destinatario[]).filter(
    (d) => NIVEL[severidad] >= (NIVEL[d.severidad_minima] ?? 0)
  );
  if (lista.length === 0) return [];

  const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await db
    .from("avisos_enviados")
    .select("id", { count: "exact", head: true })
    .eq("plant_id", capa.plant_id)
    .eq("kind", "desvio")
    .gte("created_at", haceUnaHora);
  const excedido = (count ?? 0) >= MAX_DESVIOS_POR_HORA;

  const params = [plant?.name ?? "la planta", SEVERIDAD_TEXTO[severidad], capa.title];
  const filas: FilaAviso[] = lista.flatMap((d) =>
    porCanal(d).map(({ canal, destino }) => ({
      plant_id: capa.plant_id,
      destinatario_id: d.id,
      canal,
      kind: "desvio" as const,
      ref: capa.id,
      destino,
      template: canal === "whatsapp" ? PLANTILLAS.desvio() : "desvio",
      params,
      status: excedido ? ("omitido" as const) : ("pendiente" as const),
      error: excedido ? `Más de ${MAX_DESVIOS_POR_HORA} avisos de desvío en la última hora` : null,
    }))
  );
  return insertar(db, filas);
}

/** Arma y encola el recordatorio del día para todas las plantas con destinatarios. */
export async function encolarRecordatorios(db: SupabaseClient, ahora: Date = new Date()): Promise<string[]> {
  const { data: destData } = await db
    .from("avisos_destinatarios")
    .select("*")
    .eq("active", true)
    .eq("recordatorio", true);
  const dest = (destData ?? []) as Destinatario[];
  const plantIds = [...new Set(dest.map((d) => d.plant_id))];
  if (plantIds.length === 0) return [];

  const [{ data: plants }, { data: cps }, momentos] = await Promise.all([
    db.from("plants").select("id, name").in("id", plantIds),
    db.from("checkpoints").select("*").in("plant_id", plantIds).eq("active", true),
    momentosPorPunto(db, plantIds, desdePeriodos(ahora)),
  ]);
  const hoy = diaAR(ahora);
  const filas: FilaAviso[] = [];
  for (const plantId of plantIds) {
    const faltantes = ((cps ?? []) as Checkpoint[])
      .filter((cp) => cp.plant_id === plantId && conMeta(cp.control_type) && cp.control_type !== "reception")
      .filter((cp) => tocaRecordar(cp, ahora))
      .map((cp) => ({ cp, faltan: estadoPunto(cp, momentos.get(cp.id) ?? [], ahora).faltan }))
      .filter((x) => x.faltan > 0)
      .sort((a, b) => ordenPuntos(a.cp, b.cp));
    if (faltantes.length === 0) continue;
    const plantName = (plants ?? []).find((p) => p.id === plantId)?.name ?? "la planta";
    const params = [plantName, listaFaltantes(faltantes)];
    filas.push(
      ...dest
        .filter((d) => d.plant_id === plantId)
        .flatMap((d) =>
          porCanal(d).map(({ canal, destino }) => ({
            plant_id: plantId,
            destinatario_id: d.id,
            canal,
            kind: "recordatorio" as const,
            ref: hoy,
            destino,
            template: canal === "whatsapp" ? PLANTILLAS.recordatorio() : "recordatorio",
            params,
          }))
        )
    );
  }
  return insertar(db, filas);
}

/**
 * Arma y encola el aviso de CAPAs vencidas (fecha límite pasada y sin cerrar). Lo reciben los
 * destinatarios con recordatorio (todas las de su planta) y, si tiene los desvíos encendidos, el
 * responsable de cada CAPA (solo las suyas). Sin la migración 20261220 no encola nada.
 */
export async function encolarCapasVencidas(db: SupabaseClient, ahora: Date = new Date()): Promise<string[]> {
  const hoy = diaAR(ahora);
  const { data: destData } = await db.from("avisos_destinatarios").select("*").eq("active", true);
  const dest = ((destData ?? []) as Destinatario[]).filter((d) => d.recordatorio || d.desvios);
  const plantIds = [...new Set(dest.map((d) => d.plant_id))];
  if (plantIds.length === 0) return [];
  const [{ data: plants }, { data: capasData }] = await Promise.all([
    db.from("plants").select("id, name").in("id", plantIds),
    db
      .from("capas")
      .select("id, plant_id, title, responsible, due_date")
      .in("plant_id", plantIds)
      .neq("status", "cerrada")
      .lt("due_date", hoy)
      .order("due_date"),
  ]);
  const capas = (capasData ?? []) as { id: string; plant_id: string; title: string; responsible: string; due_date: string }[];
  const plantillaWa = PLANTILLAS.capas();
  const filas: FilaAviso[] = [];
  for (const plantId of plantIds) {
    const vencidas = capas.filter((c) => c.plant_id === plantId);
    if (!tocaAvisarCapas(vencidas.map((c) => c.due_date), hoy)) continue;
    const plantName = (plants ?? []).find((p) => p.id === plantId)?.name ?? "la planta";
    for (const d of dest.filter((x) => x.plant_id === plantId)) {
      const suyas = d.recordatorio ? vencidas : vencidas.filter((c) => esResponsable(d.name, c.responsible));
      if (suyas.length === 0) continue;
      const params = [plantName, listaCapas(suyas)];
      for (const { canal, destino } of porCanal(d)) {
        if (canal === "whatsapp" && !plantillaWa) continue;
        filas.push({
          plant_id: plantId,
          destinatario_id: d.id,
          canal,
          kind: "capas_vencidas",
          ref: `capas-${hoy}`,
          destino,
          template: canal === "whatsapp" ? plantillaWa! : "capas_vencidas",
          params,
        });
      }
    }
  }
  return insertar(db, filas);
}

/** Los canales encendidos por los que este destinatario puede recibir, con su destino. */
export function porCanal(
  d: Pick<Destinatario, "email" | "phone">,
  canales: Canal[] = canalesHabilitados()
): { canal: Canal; destino: string }[] {
  const out: { canal: Canal; destino: string }[] = [];
  if (canales.includes("correo") && d.email) out.push({ canal: "correo", destino: d.email });
  if (canales.includes("whatsapp") && d.phone) out.push({ canal: "whatsapp", destino: d.phone });
  return out;
}

async function insertar(db: SupabaseClient, filas: FilaAviso[]): Promise<string[]> {
  if (filas.length === 0) return [];
  const { data, error } = await db
    .from("avisos_enviados")
    .upsert(
      filas.map((f) => ({ ...f, status: f.status ?? "pendiente", error: f.error ?? null })),
      { onConflict: "kind,ref,destinatario_id,canal", ignoreDuplicates: true }
    )
    .select("id, status");
  if (error) throw new Error(`No se pudieron encolar los avisos: ${error.message}`);
  return (data ?? []).filter((r) => r.status === "pendiente").map((r) => r.id as string);
}

/** Envía los avisos indicados (o, sin ids, los pendientes y con error de las últimas 24 h). */
export async function despachar(
  db: SupabaseClient,
  ids?: string[]
): Promise<{ enviados: number; errores: number }> {
  const canales = canalesHabilitados();
  if (canales.length === 0) return { enviados: 0, errores: 0 };
  let q = db
    .from("avisos_enviados")
    .select("id, canal, kind, destino, template, params, attempts")
    .in("status", ["pendiente", "error"])
    .in("canal", canales)
    .lt("attempts", MAX_INTENTOS);
  q = ids ? q.in("id", ids) : q.gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  const { data } = await q.order("created_at").limit(500);
  let enviados = 0;
  let errores = 0;
  for (const a of data ?? []) {
    const params = Array.isArray(a.params) ? (a.params as string[]) : [];
    const r = await enviarAviso({ canal: a.canal as Canal, kind: a.kind, destino: a.destino, template: a.template, params, id: a.id });
    await db
      .from("avisos_enviados")
      .update(
        r.ok
          ? { status: "enviado", proveedor_id: r.messageId ?? null, error: null, sent_at: new Date().toISOString(), attempts: a.attempts + 1 }
          : { status: "error", error: r.error ?? "Error desconocido", attempts: a.attempts + 1 }
      )
      .eq("id", a.id);
    if (r.ok) enviados++;
    else errores++;
  }
  return { enviados, errores };
}

/** Envía un aviso por su canal. */
export async function enviarAviso(a: {
  canal: Canal;
  kind: "desvio" | "recordatorio" | "capas_vencidas";
  destino: string;
  template: string;
  params: string[];
  /** id de la fila: clave de idempotencia del correo. */
  id?: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (a.canal === "correo") {
    const t = textoCorreo(a.kind, a.params);
    return enviarCorreo({ to: a.destino, asunto: t.asunto, texto: t.texto, html: t.html, claveIdempotencia: a.id ? `delta-aviso-${a.id}` : undefined });
  }
  return enviarPlantilla({ to: a.destino, template: a.template, parametros: a.params });
}
