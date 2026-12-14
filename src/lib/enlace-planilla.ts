// Enlace privado para planillas: un enlace por planta que Google Sheets (IMPORTDATA) o Excel
// (Datos > Desde la web) leen solos para tener los registros al día sin bajar el CSV a mano.
// Devuelve las mismas columnas que la descarga de Auditoría. Solo servidor.
// En la base queda el SHA-256 del token; el enlace completo se muestra una sola vez al generarlo.
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashToken, nuevoToken } from "@/lib/inspeccion";
import { diaAR } from "@/lib/agenda";
import { momentoControl } from "@/lib/format";
import { fetchAmendments, latestAmendments } from "@/lib/amendments";
import { estaAnulado, porRegistro, recepcionVigente, traerCorrecciones } from "@/lib/correcciones";
import { filasAuditoria, type DatosAuditoria, type FilaCsv } from "@/lib/auditoria-csv";
import { BPM } from "@/lib/bpm";
import type { BpmLog, Capa, Checkpoint, DtActivity, PoesLog, ReceptionLog, TemperatureLog } from "@/lib/types";

export const DIAS_DEFECTO = 90;
export const DIAS_MAX = 365;
/** Pedidos por hora por planta. Excel refrescando cada minuto usa 60; Sheets, unos pocos. */
export const MAX_PEDIDOS_POR_HORA = 120;

const PAGINA = 1000;
const TOPE_POR_TABLA = 20_000;
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

export interface EstadoEnlace {
  activo: boolean;
  creadoPor: string | null;
  creadoEn: string | null;
  ultimoUso: string | null;
}

/** La tabla todavía no existe (migración 20261223 sin aplicar). */
export function faltaTablaEnlace(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    /plant_planilla_links|usar_enlace_planilla/.test(error.message ?? "")
  );
}

export class EnlaceError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const MENSAJE_FALTA_BASE =
  "Esta instalación de Grapalia todavía no tiene preparado el enlace para planillas. Avisale a Grapalia.";

export async function estadoEnlace(db: SupabaseClient, plantId: string): Promise<EstadoEnlace & { baseLista: boolean }> {
  const { data, error } = await db
    .from("plant_planilla_links")
    .select("creado_por_nombre, creado_en, ultimo_uso")
    .eq("plant_id", plantId)
    .maybeSingle();
  if (error) {
    if (faltaTablaEnlace(error)) return { activo: false, creadoPor: null, creadoEn: null, ultimoUso: null, baseLista: false };
    throw new EnlaceError("No se pudo leer el enlace.", 500);
  }
  return {
    activo: !!data,
    creadoPor: data?.creado_por_nombre || null,
    creadoEn: data?.creado_en ?? null,
    ultimoUso: data?.ultimo_uso ?? null,
    baseLista: true,
  };
}

/** Genera (o renueva) el enlace de la planta. Devuelve el token completo, que no se vuelve a ver. */
export async function generarEnlace(
  db: SupabaseClient,
  plantId: string,
  userId: string,
  nombre: string
): Promise<string> {
  const token = nuevoToken();
  const { error } = await db.from("plant_planilla_links").upsert(
    {
      plant_id: plantId,
      token_hash: hashToken(token),
      creado_por: userId,
      creado_por_nombre: nombre.slice(0, 120),
      creado_en: new Date().toISOString(),
      ultimo_uso: null,
      ventana_inicio: new Date().toISOString(),
      pedidos_ventana: 0,
    },
    { onConflict: "plant_id" }
  );
  if (error) {
    if (faltaTablaEnlace(error)) throw new EnlaceError(MENSAJE_FALTA_BASE, 503);
    throw new EnlaceError("No se pudo generar el enlace.", 500);
  }
  return token;
}

export async function desactivarEnlace(db: SupabaseClient, plantId: string): Promise<void> {
  const { error } = await db.from("plant_planilla_links").delete().eq("plant_id", plantId);
  if (error && !faltaTablaEnlace(error)) throw new EnlaceError("No se pudo desactivar el enlace.", 500);
}

export type UsoEnlace = { plantId: string; permitido: boolean } | null;

/** Valida el token y cuenta el pedido. null si el token no existe (o la base no está lista). */
export async function usarEnlace(db: SupabaseClient, token: string): Promise<UsoEnlace> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await db.rpc("usar_enlace_planilla", {
    p_token_hash: hashToken(token),
    p_max: MAX_PEDIDOS_POR_HORA,
  });
  if (error) {
    if (faltaTablaEnlace(error)) return null;
    throw error;
  }
  const fila = (Array.isArray(data) ? data[0] : data) as { plant_id?: string; permitido?: boolean } | undefined;
  if (!fila?.plant_id) return null;
  return { plantId: fila.plant_id, permitido: fila.permitido === true };
}

/** Días pedidos en la URL (?dias=30), entre 1 y DIAS_MAX. */
export function diasPedidos(valor: string | null): number {
  const n = Number(valor);
  if (!valor || !Number.isInteger(n) || n < 1) return DIAS_DEFECTO;
  return Math.min(n, DIAS_MAX);
}

type Consulta = (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>;

async function todas<T>(consulta: Consulta): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; desde < TOPE_POR_TABLA; desde += PAGINA) {
    const { data, error } = await consulta(desde, desde + PAGINA - 1);
    if (error) throw error;
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

/**
 * Qué trae el enlace (?tipo=). Sin tipo, todo junto como la descarga de Auditoría. "temperaturas" y
 * "resumen" traen columnas propias con números de verdad (para gráficos); el resto filtra las filas
 * de Auditoría por su tipo.
 */
export const TIPOS_PLANILLA = ["todo", "temperaturas", "resumen", "poes", "recepciones", "bpm", "capas", "bitacora"] as const;
export type TipoPlanilla = (typeof TIPOS_PLANILLA)[number];

export function tipoPedido(valor: string | null): TipoPlanilla | null {
  if (!valor) return "todo";
  const v = valor.toLowerCase().trim();
  return (TIPOS_PLANILLA as readonly string[]).includes(v) ? (v as TipoPlanilla) : null;
}

const TZ = "America/Argentina/Buenos_Aires";
const horaAR = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const redondeo = (n: number) => Math.round(n * 10) / 10;

/** Temperaturas con columnas separadas: fecha ISO, hora y números con punto decimal. */
export function filasTemperaturas(d: DatosAuditoria): FilaCsv[] {
  const filas: FilaCsv[] = [
    ["Fecha", "Hora", "Punto de control", "Temperatura", "Mínimo", "Máximo", "Resultado", "Operario", "Origen", "Corregida"],
  ];
  for (const orig of d.tempLogs) {
    const t = d.tempAmend.get(orig.id) ?? orig;
    const momento = momentoControl(orig);
    filas.push([
      diaAR(momento),
      horaAR(momento),
      d.cpMap.get(orig.checkpoint_id) ?? "",
      t.recorded_temp,
      t.min_allowed,
      t.max_allowed,
      t.is_out_of_range ? "Fuera de rango" : "OK",
      orig.operator_name,
      orig.origin === "sensor" ? "Sensor" : orig.origin === "foto" || orig.paper_recorded_at ? "Papel" : "QR",
      t === orig ? "" : `Sí (antes ${orig.recorded_temp})`,
    ]);
  }
  return filas;
}

/** Un renglón por día y punto de control: cuántos registros, cuántos mal y, si es temperatura, mín/máx/promedio. */
export function filasResumen(d: DatosAuditoria): FilaCsv[] {
  type Acum = { dia: string; punto: string; tipo: string; n: number; mal: number; temps: number[] };
  const grupos = new Map<string, Acum>();
  const sumar = (dia: string, punto: string, tipo: string, mal: boolean, temp?: number) => {
    const k = `${dia}|${punto}|${tipo}`;
    const g = grupos.get(k) ?? { dia, punto, tipo, n: 0, mal: 0, temps: [] };
    g.n++;
    if (mal) g.mal++;
    if (temp !== undefined && Number.isFinite(temp)) g.temps.push(temp);
    grupos.set(k, g);
  };
  for (const orig of d.tempLogs) {
    const t = d.tempAmend.get(orig.id) ?? orig;
    sumar(diaAR(momentoControl(orig)), d.cpMap.get(orig.checkpoint_id) ?? "", "Temperatura", t.is_out_of_range, Number(t.recorded_temp));
  }
  for (const orig of d.poesLogs) {
    const p = d.poesAmend.get(orig.id) ?? orig;
    sumar(diaAR(momentoControl(orig)), d.cpMap.get(orig.checkpoint_id) ?? "", "POES", !p.all_passed);
  }
  for (const orig of d.recepciones) {
    if (estaAnulado(d.correcciones.get(orig.id))) continue;
    const r = recepcionVigente(orig, d.correcciones.get(orig.id));
    sumar(diaAR(r.recorded_at), d.cpMap.get(r.checkpoint_id) ?? "", "Recepción", !r.accepted);
  }
  for (const b of d.bpmLogs) {
    if (estaAnulado(d.correcciones.get(b.id))) continue;
    sumar(diaAR(b.recorded_at), d.cpMap.get(b.checkpoint_id) ?? "", BPM[b.control_type]?.nombre ?? b.control_type, !b.conforme);
  }
  for (const c of d.capas) {
    sumar(diaAR(c.created_at), c.checkpoint_id ? d.cpMap.get(c.checkpoint_id) ?? "" : "", "Desvío / CAPA", c.status !== "cerrada");
  }
  const filas: FilaCsv[] = [
    ["Fecha", "Punto de control", "Tipo", "Registros", "Fuera de rango o no conformes", "Temp. mínima", "Temp. máxima", "Temp. promedio"],
  ];
  const orden = [...grupos.values()].sort(
    (a, b) => b.dia.localeCompare(a.dia) || a.tipo.localeCompare(b.tipo, "es") || a.punto.localeCompare(b.punto, "es")
  );
  for (const g of orden) {
    const hay = g.temps.length > 0;
    filas.push([
      g.dia,
      g.punto,
      g.tipo,
      g.n,
      g.mal,
      hay ? Math.min(...g.temps) : null,
      hay ? Math.max(...g.temps) : null,
      hay ? redondeo(g.temps.reduce((a, b) => a + b, 0) / g.temps.length) : null,
    ]);
  }
  return filas;
}

const TIPO_FILA: Partial<Record<TipoPlanilla, (tipo: string) => boolean>> = {
  poes: (t) => t === "POES",
  recepciones: (t) => t === "Recepción",
  capas: (t) => t === "Desvío / CAPA",
  bitacora: (t) => t === "Bitácora DT",
  bpm: (t) => !["Temperatura", "POES", "Recepción", "Desvío / CAPA", "Bitácora DT"].includes(t),
};

/** Filas del CSV de la planta para los últimos `dias` días, según el tipo pedido. */
export async function filasPlanilla(
  db: SupabaseClient,
  plantId: string,
  dias: number,
  tipo: TipoPlanilla = "todo"
): Promise<FilaCsv[]> {
  const datos = await datosPlanilla(db, plantId, dias);
  if (tipo === "temperaturas") return filasTemperaturas(datos);
  if (tipo === "resumen") return filasResumen(datos);
  const todas = filasAuditoria(datos);
  const filtro = TIPO_FILA[tipo];
  return filtro ? [todas[0], ...todas.slice(1).filter((f) => filtro(String(f[0])))] : todas;
}

async function datosPlanilla(db: SupabaseClient, plantId: string, dias: number): Promise<DatosAuditoria> {
  const since = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
  const sinceIso = since.toISOString();
  const porMomento = `paper_recorded_at.gte.${sinceIso},and(paper_recorded_at.is.null,recorded_at.gte.${sinceIso})`;

  const [checkpoints, temps, poes, capas, recepciones, actividades, bpms] = await Promise.all([
    todas<Checkpoint>((a, b) => db.from("checkpoints").select("*").eq("plant_id", plantId).order("id").range(a, b)),
    todas<TemperatureLog>((a, b) =>
      db
        .from("temperature_logs")
        .select("*")
        .eq("plant_id", plantId)
        .is("amends_id", null)
        .or(porMomento)
        .order("recorded_at", { ascending: false })
        .order("id")
        .range(a, b)
    ),
    todas<PoesLog>((a, b) =>
      db
        .from("poes_logs")
        .select("*")
        .eq("plant_id", plantId)
        .is("amends_id", null)
        .or(porMomento)
        .order("recorded_at", { ascending: false })
        .order("id")
        .range(a, b)
    ),
    todas<Capa>((a, b) =>
      db
        .from("capas")
        .select("*")
        .eq("plant_id", plantId)
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b)
    ),
    todas<ReceptionLog>((a, b) =>
      db
        .from("reception_logs")
        .select("*")
        .eq("plant_id", plantId)
        .gte("recorded_at", sinceIso)
        .order("recorded_at", { ascending: false })
        .order("id")
        .range(a, b)
    ).catch(() => [] as ReceptionLog[]),
    todas<DtActivity>((a, b) =>
      db
        .from("dt_activities")
        .select("*")
        .eq("plant_id", plantId)
        .gte("activity_date", diaAR(sinceIso))
        .order("activity_date", { ascending: false })
        .order("id")
        .range(a, b)
    ).catch(() => [] as DtActivity[]),
    todas<BpmLog>((a, b) =>
      db
        .from("bpm_logs")
        .select("*")
        .eq("plant_id", plantId)
        .gte("recorded_at", sinceIso)
        .order("recorded_at", { ascending: false })
        .order("id")
        .range(a, b)
    ).catch(() => [] as BpmLog[]),
  ]);

  const [tempA, poesA, cr, cb] = await Promise.all([
    fetchAmendments<TemperatureLog>(db, "temperature_logs", temps.map((t) => t.id)),
    fetchAmendments<PoesLog>(db, "poes_logs", poes.map((p) => p.id)),
    traerCorrecciones(db, "reception_logs", recepciones.map((r) => r.id)),
    traerCorrecciones(db, "bpm_logs", bpms.map((b) => b.id)),
  ]);

  const orden = (x: TemperatureLog | PoesLog, y: TemperatureLog | PoesLog) =>
    Date.parse(momentoControl(y)) - Date.parse(momentoControl(x));

  return {
    tempLogs: [...temps].sort(orden),
    tempAmend: latestAmendments(tempA),
    poesLogs: [...poes].sort(orden),
    poesAmend: latestAmendments(poesA),
    recepciones,
    capas,
    bpmLogs: bpms,
    actividades,
    correcciones: porRegistro([...cr, ...cb]),
    cpMap: new Map(checkpoints.map((c) => [c.id, c.name])),
  };
}
