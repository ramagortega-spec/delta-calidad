// Copia semanal automática: el cron de los domingos guarda la exportación completa de cada planta
// en el bucket privado "respaldos" (ruta <plant_id>/<AAAA-MM-DD>.json) y deja las últimas 12.
// Es un resguardo propio de Delta (el plan gratis de Supabase no hace respaldos). Si están las
// variables RESPALDO_GITHUB_*, la misma copia se sube también fuera de Supabase (respaldo-externo.ts).
// Solo servidor.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { diaAR } from "@/lib/agenda";
import { armarExportacion } from "@/lib/exportar";
import { respaldoExternoConfigurado, subirRespaldoExterno } from "@/lib/respaldo-externo";

export const BUCKET_RESPALDOS = "respaldos";
const GUARDAR = 12;

/** ¿Hoy es domingo en Argentina? */
export function tocaRespaldo(ahora: Date = new Date()): boolean {
  return new Date(`${diaAR(ahora)}T00:00:00Z`).getUTCDay() === 0;
}

export interface Respaldo {
  nombre: string;
  fecha: string;
  bytes: number | null;
}

/** Copias guardadas de una planta, de la más nueva a la más vieja. */
export async function listarRespaldos(db: SupabaseClient, plantId: string): Promise<Respaldo[]> {
  const { data, error } = await db.storage.from(BUCKET_RESPALDOS).list(plantId, {
    limit: 100,
    sortBy: { column: "name", order: "desc" },
  });
  if (error) throw error;
  return (data ?? [])
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f.name))
    .map((f) => ({
      nombre: f.name,
      fecha: f.name.slice(0, 10),
      bytes: typeof f.metadata?.size === "number" ? (f.metadata.size as number) : null,
    }));
}

/** Guarda la copia de hoy de cada planta y borra las que pasan de 12. */
export async function hacerRespaldos(
  db: SupabaseClient,
  ahora: Date = new Date()
): Promise<{ plantas: number; afuera: number | null; errores: string[] }> {
  const hoy = diaAR(ahora);
  const { data: plantas, error } = await db.from("plants").select("*").order("created_at");
  if (error) throw error;
  const errores: string[] = [];
  let hechas = 0;
  const externo = respaldoExternoConfigurado();
  let afuera = 0;
  for (const planta of plantas ?? []) {
    const id = planta.id as string;
    try {
      const exportado = await armarExportacion(db, id, planta, "Copia semanal automática");
      const json = JSON.stringify(exportado);
      const sha256 = createHash("sha256").update(json).digest("hex");
      const { error: upErr } = await db.storage
        .from(BUCKET_RESPALDOS)
        .upload(`${id}/${hoy}.json`, Buffer.from(json), { contentType: "application/json", upsert: true });
      // La copia de afuera se intenta aunque el bucket de Supabase haya fallado.
      if (externo) {
        try {
          await subirRespaldoExterno(String(planta.slug ?? id), hoy, json);
          afuera++;
        } catch (e) {
          errores.push(`${planta.slug ?? id} (copia fuera de Supabase): ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (upErr) throw upErr;
      hechas++;
      console.log(`Copia semanal ${planta.slug ?? id}: ${json.length} bytes, SHA-256 ${sha256}`);
      const viejas = (await listarRespaldos(db, id)).slice(GUARDAR).map((r) => `${id}/${r.nombre}`);
      if (viejas.length) await db.storage.from(BUCKET_RESPALDOS).remove(viejas);
    } catch (e) {
      errores.push(`${planta.slug ?? id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { plantas: hechas, afuera: externo ? afuera : null, errores };
}
