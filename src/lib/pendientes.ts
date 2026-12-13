// Momentos de los registros recientes por punto de control, para calcular qué falta en el
// período actual (día, semana o mes). Corre en el navegador con la sesión del usuario (RLS).
import type { SupabaseClient } from "@supabase/supabase-js";
import { inicioPeriodo } from "@/lib/agenda";

const PAGE = 1000;
const MAX_PAGES = 10;

/** Desde cuándo hay que mirar para cubrir el período más largo en curso (semana o mes). */
export function desdePeriodos(ahora: Date = new Date()): string {
  const mes = inicioPeriodo("mensual", ahora);
  const semana = inicioPeriodo("semanal", ahora);
  return mes < semana ? mes : semana;
}

type Fila = { id?: string; checkpoint_id: string; recorded_at: string; paper_recorded_at?: string | null };

async function paginar(armar: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const out: Fila[] = [];
  for (let p = 0; p < MAX_PAGES; p++) {
    const { data, error } = await armar(p * PAGE, (p + 1) * PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as Fila[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

/** Mapa punto de control → momentos de sus registros originales desde `desde`. */
export async function momentosPorPunto(
  db: SupabaseClient,
  plantIds: string[],
  desde: string
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (plantIds.length === 0) return map;
  const porMomento = `paper_recorded_at.gte.${desde},and(paper_recorded_at.is.null,recorded_at.gte.${desde})`;
  const [temps, poes, recs, bpm, anulados] = await Promise.all([
    paginar((a, b) =>
      db
        .from("temperature_logs")
        .select("checkpoint_id, recorded_at, paper_recorded_at")
        .in("plant_id", plantIds)
        .is("amends_id", null)
        .or(porMomento)
        .order("recorded_at")
        .range(a, b)
    ),
    paginar((a, b) =>
      db
        .from("poes_logs")
        .select("checkpoint_id, recorded_at, paper_recorded_at")
        .in("plant_id", plantIds)
        .is("amends_id", null)
        .or(porMomento)
        .order("recorded_at")
        .range(a, b)
    ),
    paginar((a, b) =>
      db
        .from("reception_logs")
        .select("id, checkpoint_id, recorded_at")
        .in("plant_id", plantIds)
        .gte("recorded_at", desde)
        .order("recorded_at")
        .range(a, b)
    ),
    // Registros BPM: si la migración de la fase 1 todavía no se aplicó, no hay tabla y se ignora.
    paginar((a, b) =>
      db
        .from("bpm_logs")
        .select("id, checkpoint_id, recorded_at")
        .in("plant_id", plantIds)
        .gte("recorded_at", desde)
        .order("recorded_at")
        .range(a, b)
    ).catch(() => [] as Fila[]),
    // Recepciones y BPM anulados (cargados por error) no cuentan. Sin la migración 20261220: ninguno.
    Promise.resolve(
      db
        .from("record_corrections")
        .select("record_id")
        .in("plant_id", plantIds)
        .eq("anula", true)
        .gte("created_at", desde)
        .limit(5000)
    ).then(
      ({ data, error }) => new Set(error ? [] : (data ?? []).map((x) => x.record_id as string)),
      () => new Set<string>()
    ),
  ]);
  for (const r of [...temps, ...poes, ...recs, ...bpm]) {
    if (r.id && anulados.has(r.id)) continue;
    const list = map.get(r.checkpoint_id) ?? [];
    list.push(r.paper_recorded_at ?? r.recorded_at);
    map.set(r.checkpoint_id, list);
  }
  return map;
}
