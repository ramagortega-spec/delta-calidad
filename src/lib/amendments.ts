// Utilidades de enmiendas: los registros originales nunca cambian; la última enmienda
// (por fecha) es el valor vigente y se muestra junto al original.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AmendmentFields } from "@/lib/types";

type Row = AmendmentFields & { id: string; recorded_at: string };

/** Mapa id original → última enmienda. */
export function latestAmendments<T extends Row>(amendments: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const a of amendments) {
    if (!a.amends_id) continue;
    const prev = map.get(a.amends_id);
    if (!prev || a.recorded_at > prev.recorded_at) map.set(a.amends_id, a);
  }
  return map;
}

/** Todas las enmiendas de los registros indicados (en tandas para no armar URLs enormes). */
export async function fetchAmendments<T extends Row>(
  db: SupabaseClient,
  table: "temperature_logs" | "poes_logs",
  originalIds: string[]
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < originalIds.length; i += 100) {
    const chunk = originalIds.slice(i, i + 100);
    const { data, error } = await db
      .from(table)
      .select("*")
      .in("amends_id", chunk)
      .order("recorded_at", { ascending: true });
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
  }
  return out;
}
