// Agenda de controles: cuántos registros se esperan por período (diario, semanal o mensual)
// y cuántos faltan. Todo en hora argentina (UTC-3, sin horario de verano).
// Funciones puras: se usan en el tablero, en "Qué falta hoy" y en el informe del DT.
import type { Checkpoint, Frequency } from "@/lib/types";

const AR_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  diaria: "por día",
  semanal: "por semana",
  mensual: "por mes",
};

export const PERIOD_LABEL: Record<Frequency, string> = {
  diaria: "hoy",
  semanal: "esta semana",
  mensual: "este mes",
};

export function frecuencia(cp: Pick<Checkpoint, "frequency">): Frequency {
  return cp.frequency === "semanal" || cp.frequency === "mensual" ? cp.frequency : "diaria";
}

/** Fecha calendario argentina (YYYY-MM-DD) de un instante. */
export function diaAR(iso: string | number | Date): string {
  const ms = new Date(iso).getTime() - AR_OFFSET_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Instante (ISO) de las 00:00 argentinas de una fecha YYYY-MM-DD. */
export function inicioDiaAR(dia: string): string {
  return new Date(Date.parse(`${dia}T00:00:00-03:00`)).toISOString();
}

/** Comienzo (ISO) del período actual según la frecuencia. Semana de lunes a domingo. */
export function inicioPeriodo(freq: Frequency, ahora: Date = new Date()): string {
  const dia = diaAR(ahora);
  if (freq === "diaria") return inicioDiaAR(dia);
  if (freq === "mensual") return inicioDiaAR(`${dia.slice(0, 7)}-01`);
  const d = new Date(`${dia}T00:00:00Z`);
  const desdeLunes = (d.getUTCDay() + 6) % 7;
  return inicioDiaAR(new Date(d.getTime() - desdeLunes * DAY_MS).toISOString().slice(0, 10));
}

/** Clave del período (día, lunes de la semana o mes) al que pertenece un instante. */
export function clavePeriodo(freq: Frequency, iso: string): string {
  return diaAR(inicioPeriodo(freq, new Date(iso)));
}

export interface EstadoPunto {
  freq: Frequency;
  esperados: number;
  hechos: number;
  faltan: number;
  /** Momento del último registro (cualquier período), si hay. */
  ultimo: string | null;
}

/**
 * Estado del período actual de un punto de control.
 * @param momentos instantes de los registros originales del punto (sin enmiendas).
 */
export function estadoPunto(cp: Checkpoint, momentos: string[], ahora: Date = new Date()): EstadoPunto {
  const freq = frecuencia(cp);
  const desde = Date.parse(inicioPeriodo(freq, ahora));
  const hechos = momentos.filter((m) => Date.parse(m) >= desde && Date.parse(m) <= ahora.getTime()).length;
  const esperados = Math.max(0, cp.daily_target ?? 0);
  const ultimo = momentos.reduce<string | null>((max, m) => (!max || m > max ? m : max), null);
  return { freq, esperados, hechos, faltan: Math.max(0, esperados - hechos), ultimo };
}

export interface Cumplimiento {
  esperados: number;
  hechos: number;
  /** Porcentaje 0 a 100, o null si no se esperaba ningún registro. */
  porcentaje: number | null;
}

/**
 * Cumplimiento de un punto en un rango de fechas (YYYY-MM-DD): registros hechos contra esperados.
 * - Cada período (día, semana o mes) cuenta en el rango donde empieza.
 * - Los registros de más en un período no compensan los que faltan en otro.
 * - El período en curso no penaliza: solo suma lo que ya se cargó (hasta la meta).
 * - Los períodos que todavía no empezaron no cuentan.
 */
export function cumplimiento(
  cp: Checkpoint,
  momentos: string[],
  desde: string,
  hasta: string,
  ahora: Date = new Date()
): Cumplimiento {
  const freq = frecuencia(cp);
  const meta = Math.max(0, cp.daily_target ?? 0);
  const hoy = diaAR(ahora);
  const enCurso = clavePeriodo(freq, ahora.toISOString());
  // Un punto creado a mitad de mes no debe nada de antes de existir. Si hay registros anteriores a
  // su alta (por ejemplo, historia cargada en una demo), manda el primer registro.
  let alta = cp.created_at ? diaAR(new Date(cp.created_at)) : null;
  for (const m of momentos) {
    const d = diaAR(new Date(m));
    if (alta && d < alta) alta = d;
  }
  const primerPeriodo = alta ? clavePeriodo(freq, inicioDiaAR(alta)) : null;
  const claves = new Set<string>();
  for (let t = Date.parse(`${desde}T12:00:00Z`); t <= Date.parse(`${hasta}T12:00:00Z`); t += DAY_MS) {
    const k = clavePeriodo(freq, inicioDiaAR(new Date(t).toISOString().slice(0, 10)));
    if (k >= desde && k <= hasta && k <= hoy && (!primerPeriodo || k >= primerPeriodo)) claves.add(k);
  }
  const porPeriodo = new Map<string, number>();
  for (const m of momentos) {
    const k = clavePeriodo(freq, m);
    if (claves.has(k)) porPeriodo.set(k, (porPeriodo.get(k) ?? 0) + 1);
  }
  let esperados = 0;
  let hechos = 0;
  for (const k of claves) {
    const hechosK = Math.min(porPeriodo.get(k) ?? 0, meta);
    hechos += hechosK;
    esperados += k === enCurso ? hechosK : meta;
  }
  return {
    esperados,
    hechos,
    porcentaje: esperados > 0 ? Math.round((hechos / esperados) * 100) : null,
  };
}
