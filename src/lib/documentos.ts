// Documentos verificables (informe mensual del DT y carpeta de inspección). Solo servidor.
// Al emitir, se juntan los registros del período que existían en ese momento, se calcula un
// hash SHA-256 de su contenido y se guarda en issued_documents. Para verificar, se vuelve a
// juntar lo mismo con el mismo corte y se compara el hash. Como los registros son append-only
// y con hora del servidor, el hash solo cambia si alguien alteró la base por fuera de Delta.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cumplimiento, diaAR, frecuencia } from "@/lib/agenda";
import { esBpm } from "@/lib/bpm";
import {
  estaAnulado,
  porRegistro,
  recepcionVigente,
  traerCorrecciones,
  type Correccion,
} from "@/lib/correcciones";
import type { PlanillaPapel } from "@/lib/papel";
import type { PoeDocumento } from "@/lib/poe";
import type {
  BpmLog,
  Capa,
  Checkpoint,
  DtActivity,
  PoesLog,
  ReceptionLog,
  TemperatureLog,
} from "@/lib/types";

const PAGE = 1000;

/** Trae todas las filas de una consulta, de a páginas (PostgREST corta en 1000). */
async function todas<T>(armar: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const out: T[] = [];
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await armar(i, i + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

const momento = (r: { recorded_at: string; paper_recorded_at?: string | null }) =>
  r.paper_recorded_at ?? r.recorded_at;

export interface Registros {
  checkpoints: Checkpoint[];
  temps: TemperatureLog[];
  tempAmends: TemperatureLog[];
  poes: PoesLog[];
  poesAmends: PoesLog[];
  receptions: ReceptionLog[];
  capas: Capa[];
  activities: DtActivity[];
  /** Registros BPM (plagas, agua, calibración, capacitación, alérgenos, carnets). */
  bpm: BpmLog[];
  /** Correcciones de recepciones y BPM hechas hasta el corte (versión 4 del hash). */
  correcciones?: Correccion[];
  /** Fotos de planillas en papel archivadas hasta el corte que cubren el período (versión 5 del hash). */
  papel?: PlanillaPapel[];
  /** Todas las versiones de POE publicadas hasta el corte (versión 6 del hash; lista maestra). */
  poe?: PoeDocumento[];
}

/** Tabla que todavía no existe (migración sin aplicar): Postgres 42P01 o PostgREST PGRST205. */
function faltaTabla(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "42P01" || code === "PGRST205";
}

/**
 * Registros de una planta con momento de control en [desde, hasta] que existían al `corte`.
 * desde/hasta/corte son instantes ISO.
 */
export async function recolectar(
  db: SupabaseClient,
  plantId: string,
  desde: string,
  hasta: string,
  corte: string
): Promise<Registros> {
  const d0 = Date.parse(desde);
  const d1 = Date.parse(hasta);
  const enRango = (iso: string) => Date.parse(iso) >= d0 && Date.parse(iso) <= d1;
  const fin = d1 < Date.parse(corte) ? hasta : corte;

  const [checkpoints, tempRows, poesRows, receptions, capas, activities, bpm] = await Promise.all([
    todas<Checkpoint>((a, b) => db.from("checkpoints").select("*").eq("plant_id", plantId).order("id").range(a, b)),
    // Las cargas por foto se hacen después del control y las enmiendas después del original:
    // alcanza con todo lo cargado entre `desde` y el corte, y después se filtra por momento.
    todas<TemperatureLog>((a, b) =>
      db
        .from("temperature_logs")
        .select("*")
        .eq("plant_id", plantId)
        .gte("recorded_at", desde)
        .lte("recorded_at", corte)
        .order("id")
        .range(a, b)
    ),
    todas<PoesLog>((a, b) =>
      db
        .from("poes_logs")
        .select("*")
        .eq("plant_id", plantId)
        .gte("recorded_at", desde)
        .lte("recorded_at", corte)
        .order("id")
        .range(a, b)
    ),
    todas<ReceptionLog>((a, b) =>
      db
        .from("reception_logs")
        .select("*")
        .eq("plant_id", plantId)
        .gte("recorded_at", desde)
        .lte("recorded_at", fin)
        .order("id")
        .range(a, b)
    ),
    todas<Capa>((a, b) =>
      db
        .from("capas")
        .select("*")
        .eq("plant_id", plantId)
        .gte("created_at", desde)
        .lte("created_at", fin)
        .order("id")
        .range(a, b)
    ),
    todas<DtActivity>((a, b) =>
      db
        .from("dt_activities")
        .select("*")
        .eq("plant_id", plantId)
        .gte("activity_date", diaAR(desde))
        .lte("activity_date", diaAR(hasta))
        .lte("created_at", corte)
        .order("id")
        .range(a, b)
    ),
    todas<BpmLog>((a, b) =>
      db
        .from("bpm_logs")
        .select("*")
        .eq("plant_id", plantId)
        .gte("recorded_at", desde)
        .lte("recorded_at", fin)
        .order("id")
        .range(a, b)
    ).catch((e) => {
      if (faltaTabla(e)) return [] as BpmLog[];
      throw e;
    }),
  ]);

  const temps = tempRows.filter((t) => !t.amends_id && enRango(momento(t)));
  const poes = poesRows.filter((p) => !p.amends_id && enRango(momento(p)));
  const tempIds = new Set(temps.map((t) => t.id));
  const poesIds = new Set(poes.map((p) => p.id));
  const [corrRec, corrBpm, papel, poe] = await Promise.all([
    traerCorrecciones(db, "reception_logs", receptions.map((x) => x.id), corte),
    traerCorrecciones(db, "bpm_logs", bpm.map((x) => x.id), corte),
    // Planillas en papel: cuentan las que cubren algún día del período y se archivaron antes del corte.
    todas<PlanillaPapel>((a, b) =>
      db
        .from("planillas_papel")
        .select("*")
        .eq("plant_id", plantId)
        .lte("periodo_desde", diaAR(hasta))
        .gte("periodo_hasta", diaAR(desde))
        .lte("created_at", corte)
        .order("id")
        .range(a, b)
    ).catch((e) => {
      if (faltaTabla(e)) return [] as PlanillaPapel[];
      throw e;
    }),
    // POE: todas las versiones publicadas hasta el corte; la vigencia en cada momento sale de ahí.
    todas<PoeDocumento>((a, b) =>
      db.from("poe_documentos").select("*").eq("plant_id", plantId).lte("created_at", corte).order("id").range(a, b)
    ).catch((e) => {
      if (faltaTabla(e)) return [] as PoeDocumento[];
      throw e;
    }),
  ]);
  return {
    checkpoints,
    temps,
    tempAmends: tempRows.filter((t) => t.amends_id && tempIds.has(t.amends_id)),
    poes,
    poesAmends: poesRows.filter((p) => p.amends_id && poesIds.has(p.amends_id)),
    receptions,
    capas,
    activities,
    bpm,
    correcciones: [...corrRec, ...corrBpm],
    papel,
    poe,
  };
}

/**
 * Versión del hash que usan los documentos nuevos. La 2 suma el COA de cada recepción; la 3, los
 * registros BPM (plagas, agua, calibración, capacitación, alérgenos, carnets); la 4, las correcciones
 * de recepciones y BPM; la 5, las fotos de planillas en papel archivadas (solo sus campos fijos: la
 * anulación posterior no cambia el hash, como el estado de una CAPA); la 6, las versiones de POE
 * publicadas (sin su reemplazo o baja posterior, por la misma razón).
 */
export const HASH_VERSION = 6;

/**
 * Hash de los campos que no cambian de cada registro (el estado de una CAPA sí cambia: no entra).
 * `version` permite verificar documentos emitidos antes de que existiera el COA (versión 1).
 */
export function hashRegistros(r: Registros, version: number = HASH_VERSION): { hash: string; cantidad: number } {
  const porId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => (a.id < b.id ? -1 : 1));
  const temp = (t: TemperatureLog) => [
    t.id, t.checkpoint_id, t.recorded_temp, t.min_allowed, t.max_allowed, t.is_out_of_range,
    t.operator_id ?? null, t.operator_name, t.notes, t.corrective_action, t.recorded_at,
    t.paper_recorded_at ?? null, t.amends_id ?? null, t.amendment_reason ?? null,
  ];
  const poes = (p: PoesLog) => [
    p.id, p.checkpoint_id, p.shift, p.items_checked, p.all_passed, p.sanitizer_used,
    p.operator_id ?? null, p.operator_name, p.notes, p.recorded_at,
    p.paper_recorded_at ?? null, p.amends_id ?? null, p.amendment_reason ?? null,
  ];
  const rec = (x: ReceptionLog) => [
    x.id, x.checkpoint_id, x.supplier, x.product, x.lot, x.expiry_date, x.quantity,
    x.recorded_temp, x.temp_out_of_range, x.transport_ok, x.packaging_ok, x.label_ok,
    x.accepted, x.rejection_reason, x.operator_id, x.operator_name, x.notes, x.recorded_at,
    ...(version >= 2
      ? [
          x.spec_id ?? null, x.coa_status ?? "no_aplica", x.coa_sha256 ?? null, x.coa_values ?? null,
          x.coa_out_of_spec ?? false, x.expired_on_arrival ?? false,
        ]
      : []),
  ];
  const capa = (c: Capa) => [
    c.id, c.checkpoint_id, c.source, c.severity, c.title, c.description, c.reported_by, c.created_at,
  ];
  const act = (a: DtActivity) => [a.id, a.activity_date, a.kind, a.description, a.author_name, a.created_at];
  const bpm = (b: BpmLog) => [
    b.id, b.checkpoint_id, b.control_type, b.operator_id, b.operator_name, b.data, b.min_allowed,
    b.max_allowed, b.conforme, b.fallas, b.resumen, b.firmas, b.notes, b.recorded_at,
  ];
  const conBpm = version >= 3;
  const conCorrecciones = version >= 4;
  const conPapel = version >= 5;
  const conPoe = version >= 6;
  const poeDoc = (d: PoeDocumento) => [
    d.id, d.codigo, d.titulo, d.version, d.vigente_desde, d.motivo, d.sha256, d.media_type, d.bytes,
    d.publicado_por_nombre, d.created_at,
  ];
  const hoja = (h: PlanillaPapel) => [
    h.id, h.checkpoint_id, h.periodo_desde, h.periodo_hasta, h.sha256, h.media_type, h.bytes, h.nota,
    h.origen, h.operator_id ?? null, h.operator_name, h.subida_por_nombre, h.created_at,
  ];
  const corr = (c: Correccion) => [
    c.id, c.source, c.record_id, c.anula, c.campos, c.reason, c.created_by, c.created_by_name, c.created_at,
  ];
  const canon = JSON.stringify({
    v: version,
    temps: porId(r.temps).map(temp),
    tempAmends: porId(r.tempAmends).map(temp),
    poes: porId(r.poes).map(poes),
    poesAmends: porId(r.poesAmends).map(poes),
    receptions: porId(r.receptions).map(rec),
    capas: porId(r.capas).map(capa),
    activities: porId(r.activities).map(act),
    ...(conBpm ? { bpm: porId(r.bpm ?? []).map(bpm) } : {}),
    ...(conCorrecciones ? { correcciones: porId(r.correcciones ?? []).map(corr) } : {}),
    ...(conPapel ? { papel: porId(r.papel ?? []).map(hoja) } : {}),
    ...(conPoe ? { poe: porId(r.poe ?? []).map(poeDoc) } : {}),
  });
  const cantidad =
    r.temps.length + r.tempAmends.length + r.poes.length + r.poesAmends.length +
    r.receptions.length + r.capas.length + r.activities.length + (conBpm ? (r.bpm ?? []).length : 0) +
    (conCorrecciones ? (r.correcciones ?? []).length : 0) + (conPapel ? (r.papel ?? []).length : 0) +
    (conPoe ? (r.poe ?? []).length : 0);
  return { hash: createHash("sha256").update(canon).digest("hex"), cantidad };
}

export interface FilaCumplimiento {
  checkpointId: string;
  nombre: string;
  tipo: Checkpoint["control_type"];
  frecuencia: string;
  meta: number;
  esperados: number;
  hechos: number;
  porcentaje: number | null;
  desvios: number;
}

export interface Resumen {
  desde: string;
  hasta: string;
  cumplimientoGlobal: number | null;
  puntos: FilaCumplimiento[];
  temperaturas: { total: number; fueraDeRango: number };
  poes: { total: number; conObservaciones: number };
  recepciones: { total: number; rechazadas: number; conObservaciones: number; sinCoa: number; coaFueraEspec: number };
  bpm: { total: number; noConformes: number };
  capas: { abiertasEnPeriodo: number; cerradasEnPeriodo: number; abiertasHoy: number; vencidas: number };
  enmiendas: number;
  actividadesDt: number;
}

/**
 * Indicadores del período. `desdeDia`/`hastaDia` son fechas YYYY-MM-DD. El período en curso
 * (hoy, esta semana o este mes) no penaliza: solo cuenta lo ya cargado.
 */
export function resumir(r: Registros, desdeDia: string, hastaDia: string, capasActuales: Capa[]): Resumen {
  const hoy = diaAR(new Date());
  // Recepciones y BPM: se aplican las correcciones y los anulados no cuentan.
  const corr = porRegistro(r.correcciones ?? []);
  const recs = r.receptions
    .filter((x) => !estaAnulado(corr.get(x.id)))
    .map((x) => recepcionVigente(x, corr.get(x.id)));
  const bpms = (r.bpm ?? []).filter((x) => !estaAnulado(corr.get(x.id)));
  const tempVigente = new Map<string, TemperatureLog>();
  for (const a of [...r.tempAmends].sort((x, y) => (x.recorded_at < y.recorded_at ? -1 : 1))) {
    tempVigente.set(a.amends_id!, a);
  }
  const poesVigente = new Map<string, PoesLog>();
  for (const a of [...r.poesAmends].sort((x, y) => (x.recorded_at < y.recorded_at ? -1 : 1))) {
    poesVigente.set(a.amends_id!, a);
  }
  const tVig = (t: TemperatureLog) => tempVigente.get(t.id) ?? t;
  const pVig = (p: PoesLog) => poesVigente.get(p.id) ?? p;
  const recConObs = (x: ReceptionLog) =>
    !x.accepted || !x.transport_ok || !x.packaging_ok || !x.label_ok || x.temp_out_of_range ||
    Boolean(x.coa_out_of_spec) || Boolean(x.expired_on_arrival);

  const puntos: FilaCumplimiento[] = r.checkpoints
    .filter((cp) => cp.active && cp.control_type !== "capa")
    .map((cp) => {
      let momentos: string[] = [];
      let desvios = 0;
      if (cp.control_type === "temperature") {
        const xs = r.temps.filter((t) => t.checkpoint_id === cp.id);
        momentos = xs.map(momento);
        desvios = xs.filter((t) => tVig(t).is_out_of_range).length;
      } else if (cp.control_type === "poes") {
        const xs = r.poes.filter((p) => p.checkpoint_id === cp.id);
        momentos = xs.map(momento);
        desvios = xs.filter((p) => !pVig(p).all_passed).length;
      } else if (cp.control_type === "reception") {
        const xs = recs.filter((x) => x.checkpoint_id === cp.id);
        momentos = xs.map((x) => x.recorded_at);
        desvios = xs.filter(recConObs).length;
      } else if (esBpm(cp.control_type)) {
        const xs = bpms.filter((x) => x.checkpoint_id === cp.id);
        momentos = xs.map((x) => x.recorded_at);
        desvios = xs.filter((x) => !x.conforme).length;
      }
      // La recepción depende de que llegue mercadería: no tiene meta de cumplimiento.
      // Los BPM sin meta (alérgenos, carnets) se cargan cuando corresponde: tampoco.
      const c =
        cp.control_type === "reception" || (esBpm(cp.control_type) && cp.daily_target <= 0)
          ? { esperados: 0, hechos: momentos.length, porcentaje: null }
          : cumplimiento(cp, momentos, desdeDia, hastaDia);
      return {
        checkpointId: cp.id,
        nombre: cp.name,
        tipo: cp.control_type,
        frecuencia: frecuencia(cp),
        meta: cp.daily_target,
        ...c,
        desvios,
      };
    });

  const esperados = puntos.reduce((s, p) => s + p.esperados, 0);
  const hechos = puntos.reduce((s, p) => s + (p.esperados > 0 ? p.hechos : 0), 0);
  const hastaFin = `${hastaDia}T23:59:59.999-03:00`;
  return {
    desde: desdeDia,
    hasta: hastaDia,
    cumplimientoGlobal: esperados > 0 ? Math.round((hechos / esperados) * 100) : null,
    puntos,
    temperaturas: { total: r.temps.length, fueraDeRango: r.temps.filter((t) => tVig(t).is_out_of_range).length },
    poes: { total: r.poes.length, conObservaciones: r.poes.filter((p) => !pVig(p).all_passed).length },
    recepciones: {
      total: recs.length,
      rechazadas: recs.filter((x) => !x.accepted).length,
      conObservaciones: recs.filter((x) => x.accepted && recConObs(x)).length,
      sinCoa: recs.filter((x) => x.coa_status === "falta").length,
      coaFueraEspec: recs.filter((x) => x.coa_out_of_spec).length,
    },
    bpm: { total: bpms.length, noConformes: bpms.filter((x) => !x.conforme).length },
    capas: {
      abiertasEnPeriodo: r.capas.length,
      cerradasEnPeriodo: capasActuales.filter(
        (c) => c.closed_at && Date.parse(c.closed_at) >= Date.parse(`${desdeDia}T00:00:00-03:00`) && Date.parse(c.closed_at) <= Date.parse(hastaFin)
      ).length,
      abiertasHoy: capasActuales.filter((c) => c.status !== "cerrada").length,
      vencidas: capasActuales.filter((c) => c.status !== "cerrada" && c.due_date && c.due_date < hoy).length,
    },
    enmiendas: r.tempAmends.length + r.poesAmends.length + corr.size,
    actividadesDt: r.activities.length,
  };
}

/** Todas las CAPAs de la planta (para estado actual: abiertas, cerradas en el período, vencidas). */
export async function capasDePlanta(db: SupabaseClient, plantId: string): Promise<Capa[]> {
  return todas<Capa>((a, b) => db.from("capas").select("*").eq("plant_id", plantId).order("id").range(a, b));
}

/** Rango de un mes YYYY-MM en hora argentina. */
export function rangoMes(mes: string): { desdeDia: string; hastaDia: string; desde: string; hasta: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error("Mes inválido");
  const [y, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const desdeDia = `${mes}-01`;
  const hastaDia = `${mes}-${String(ultimo).padStart(2, "0")}`;
  return {
    desdeDia,
    hastaDia,
    desde: new Date(Date.parse(`${desdeDia}T00:00:00-03:00`)).toISOString(),
    hasta: new Date(Date.parse(`${hastaDia}T23:59:59.999-03:00`)).toISOString(),
  };
}
