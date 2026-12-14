// Correcciones de recepciones y registros BPM. El registro original no cambia (la base no deja
// modificarlo); la corrección queda aparte, con motivo, firma del usuario del panel y hora del
// servidor. Una corrección puede cambiar datos o anular el registro (cargado por error).
// Sirve en el navegador y en el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReceptionLog } from "@/lib/types";

export type FuenteCorreccion = "reception_logs" | "bpm_logs";

export interface CampoCorregido {
  campo: string;
  etiqueta: string;
  antes: string | number | boolean | null;
  despues: string | number | boolean | null;
}

export interface Correccion {
  id: string;
  plant_id: string;
  source: FuenteCorreccion;
  record_id: string;
  anula: boolean;
  campos: CampoCorregido[];
  reason: string;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
}

/** Campos de una recepción que el DT puede corregir, con su etiqueta. */
export const CAMPOS_RECEPCION = [
  { campo: "lot", etiqueta: "Lote" },
  { campo: "expiry_date", etiqueta: "Vencimiento" },
  { campo: "quantity", etiqueta: "Cantidad" },
  { campo: "recorded_temp", etiqueta: "Temperatura" },
  { campo: "accepted", etiqueta: "Decisión" },
  { campo: "rejection_reason", etiqueta: "Motivo del rechazo" },
] as const;

export type CampoRecepcion = (typeof CAMPOS_RECEPCION)[number]["campo"];

/** Tabla que todavía no existe (migración sin aplicar). */
export function faltaTablaCorrecciones(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "42P01" || code === "PGRST205";
}

/** Correcciones de los registros indicados, de la más vieja a la más nueva. Sin migración: []. */
export async function traerCorrecciones(
  db: SupabaseClient,
  source: FuenteCorreccion,
  ids: string[],
  corte?: string
): Promise<Correccion[]> {
  const out: Correccion[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    let q = db
      .from("record_corrections")
      .select("*")
      .eq("source", source)
      .in("record_id", ids.slice(i, i + 100));
    if (corte) q = q.lte("created_at", corte);
    const { data, error } = await q.order("created_at", { ascending: true }).order("id");
    if (error) {
      if (faltaTablaCorrecciones(error)) return [];
      throw error;
    }
    out.push(...((data ?? []) as Correccion[]));
  }
  return out;
}

/** Mapa id del registro → sus correcciones en orden. */
export function porRegistro(cs: Correccion[]): Map<string, Correccion[]> {
  const m = new Map<string, Correccion[]>();
  for (const c of cs) {
    const xs = m.get(c.record_id) ?? [];
    xs.push(c);
    m.set(c.record_id, xs);
  }
  return m;
}

export function estaAnulado(cs: Correccion[] | undefined): boolean {
  return (cs ?? []).some((c) => c.anula);
}

/** La recepción con las correcciones aplicadas en orden (el original no cambia). */
export function recepcionVigente(r: ReceptionLog, cs: Correccion[] | undefined): ReceptionLog {
  if (!cs?.length) return r;
  const out = { ...r } as ReceptionLog & Record<string, unknown>;
  for (const c of cs) for (const f of c.campos) out[f.campo] = f.despues;
  if (out.accepted) out.rejection_reason = null;
  const t = out.recorded_temp;
  out.temp_out_of_range =
    t !== null && ((r.min_allowed !== null && t < r.min_allowed) || (r.max_allowed !== null && t > r.max_allowed));
  return out;
}

const limpiar = (s: unknown, max = 500) => (typeof s === "string" ? s.trim().slice(0, max) : "");

/** Normaliza el valor nuevo de un campo de recepción; lanza un error con el mensaje para el DT. */
export function valorRecepcion(campo: string, v: unknown): string | number | boolean | null {
  switch (campo) {
    case "lot":
    case "quantity":
    case "rejection_reason":
      return limpiar(v, 200) || null;
    case "expiry_date": {
      const s = limpiar(v, 10);
      if (!s) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) {
        throw new Error("Fecha de vencimiento inválida.");
      }
      return s;
    }
    case "recorded_temp": {
      if (v === null || v === "" || v === undefined) return null;
      const n = Number(String(v).replace(",", "."));
      if (!Number.isFinite(n) || n < -60 || n > 150) throw new Error("Ingresá una temperatura válida.");
      return n;
    }
    case "accepted":
      if (typeof v !== "boolean") throw new Error("Elegí si la recepción se acepta o se rechaza.");
      return v;
    default:
      throw new Error("Campo no corregible.");
  }
}

/** Texto de un valor para mostrar: "Aceptada", "12/03/2027", "4 °C", "—". */
export function valorTexto(campo: string, v: CampoCorregido["antes"]): string {
  if (v === null || v === undefined || v === "") return "—";
  if (campo === "accepted") return v ? "Aceptada" : "Rechazada";
  if (campo === "expiry_date" && typeof v === "string") return v.split("-").reverse().join("/");
  if (campo === "recorded_temp") return `${v} °C`;
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return String(v);
}

/** "Lote: A123 → A132 · Temperatura: 9 °C → 4 °C". */
export function cambiosTexto(c: Correccion): string {
  return c.campos
    .map((f) => `${f.etiqueta}: ${valorTexto(f.campo, f.antes)} → ${valorTexto(f.campo, f.despues)}`)
    .join(" · ");
}
