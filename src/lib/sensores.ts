// Sensores y data loggers de temperatura: cada uno tiene un token propio atado a un punto de
// control de temperatura. Sus lecturas entran como registros con origen "sensor" (hora del
// servidor; la hora del equipo se guarda aparte si la lectura llegó tarde). Solo servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashToken } from "@/lib/inspeccion";
import { programarAvisoDesvio } from "@/lib/avisos";
import { SIN_CONEXION_MAX_HORAS } from "@/lib/registros";

export const MAX_LECTURAS_POR_ENVIO = 100;
export const MAX_LECTURAS_POR_HORA = 500;
/** Mientras haya un desvío abierto del mismo sensor en estas horas, no se abre otro. */
const HORAS_SIN_DESVIO_REPETIDO = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Sensor {
  id: string;
  plant_id: string;
  checkpoint_id: string;
  nombre: string;
}

export function tokenDeCabecera(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,80})$/.exec(h.trim());
  return m ? m[1] : null;
}

export async function sensorVigente(db: SupabaseClient, token: string): Promise<Sensor | null> {
  const { data } = await db
    .from("sensores")
    .select("id, plant_id, checkpoint_id, nombre, revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!data || data.revoked_at) return null;
  return data as Sensor;
}

export interface ResultadoSensor {
  guardadas: number;
  duplicadas: number;
  rechazadas: { indice: number; error: string }[];
  desvio: boolean;
}

export class SensorError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function guardarLecturasSensor(db: SupabaseClient, sensor: Sensor, crudas: unknown[]): Promise<ResultadoSensor> {
  if (crudas.length === 0) throw new SensorError("No llegó ninguna lectura.");
  if (crudas.length > MAX_LECTURAS_POR_ENVIO) throw new SensorError(`Mandá hasta ${MAX_LECTURAS_POR_ENVIO} lecturas por envío.`, 413);

  const { data: cp } = await db
    .from("checkpoints")
    .select("id, name, min_temp, max_temp, active")
    .eq("id", sensor.checkpoint_id)
    .single();
  if (!cp?.active) throw new SensorError("El punto de control de este sensor está desactivado.", 409);

  const unaHora = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db
    .from("temperature_logs")
    .select("id", { count: "exact", head: true })
    .eq("sensor_id", sensor.id)
    .gte("recorded_at", unaHora);
  if ((count ?? 0) + crudas.length > MAX_LECTURAS_POR_HORA) {
    throw new SensorError(`Este sensor superó las ${MAX_LECTURAS_POR_HORA} lecturas por hora.`, 429);
  }

  const rechazadas: ResultadoSensor["rechazadas"] = [];
  const filas: Record<string, unknown>[] = [];
  crudas.forEach((c, indice) => {
    const r = (c ?? {}) as Record<string, unknown>;
    const temp = typeof r.temperatura === "number" ? r.temperatura : Number(r.temperatura);
    if (!Number.isFinite(temp) || temp < -60 || temp > 150) {
      rechazadas.push({ indice, error: "temperatura inválida" });
      return;
    }
    const fila: Record<string, unknown> = {
      plant_id: sensor.plant_id,
      checkpoint_id: cp.id,
      recorded_temp: Math.round(temp * 100) / 100,
      min_allowed: cp.min_temp,
      max_allowed: cp.max_temp,
      is_out_of_range: (cp.min_temp !== null && temp < cp.min_temp) || (cp.max_temp !== null && temp > cp.max_temp),
      operator_id: null,
      operator_name: `Sensor ${sensor.nombre}`,
      origin: "sensor",
      sensor_id: sensor.id,
    };
    if (typeof r.id === "string" && UUID.test(r.id)) fila.envio_id = r.id.toLowerCase();
    if (r.medidoEn !== undefined && r.medidoEn !== null) {
      const t = new Date(String(r.medidoEn));
      if (Number.isNaN(t.getTime())) {
        rechazadas.push({ indice, error: "medidoEn inválido" });
        return;
      }
      const atraso = Date.now() - t.getTime();
      if (atraso > SIN_CONEXION_MAX_HORAS * 3600_000) {
        rechazadas.push({ indice, error: `más de ${SIN_CONEXION_MAX_HORAS} horas de atraso` });
        return;
      }
      if (atraso < -5 * 60_000) {
        rechazadas.push({ indice, error: "medidoEn en el futuro (revisá el reloj del equipo)" });
        return;
      }
      // Como en la carga sin conexión: la hora del equipo se guarda si llegó más de 1 minuto tarde.
      if (atraso > 60_000) fila.hora_telefono = t.toISOString();
    }
    filas.push(fila);
  });

  // Reintentos del equipo: las lecturas con id ya guardado no se repiten.
  const ids = filas.map((f) => f.envio_id).filter(Boolean) as string[];
  let duplicadas = 0;
  let nuevas = filas;
  if (ids.length) {
    const { data: ya } = await db.from("temperature_logs").select("envio_id").in("envio_id", ids);
    const yaSet = new Set((ya ?? []).map((y) => y.envio_id as string));
    nuevas = filas.filter((f) => !f.envio_id || !yaSet.has(f.envio_id as string));
    duplicadas = filas.length - nuevas.length;
  }
  let guardadas = 0;
  if (nuevas.length) {
    const { error } = await db.from("temperature_logs").insert(nuevas);
    if (!error) guardadas = nuevas.length;
    else if (error.code === "23505") {
      // Otro envío simultáneo guardó alguna: se cargan una por una.
      for (const f of nuevas) {
        const { error: e1 } = await db.from("temperature_logs").insert(f);
        if (!e1) guardadas++;
        else if (e1.code === "23505") duplicadas++;
        else throw new SensorError("No se pudieron guardar las lecturas.", 500);
      }
    } else throw new SensorError("No se pudieron guardar las lecturas.", 500);
  }

  const fuera = nuevas.filter((f) => f.is_out_of_range);
  let desvio = false;
  if (guardadas > 0 && fuera.length > 0) {
    const desde = new Date(Date.now() - HORAS_SIN_DESVIO_REPETIDO * 3600_000).toISOString();
    const { count: abiertos } = await db
      .from("capas")
      .select("id", { count: "exact", head: true })
      .eq("checkpoint_id", cp.id)
      .eq("origin", "sensor")
      .neq("status", "cerrada")
      .gte("created_at", desde);
    if ((abiertos ?? 0) === 0) {
      // La lectura más alejada del rango, para el título.
      const distancia = (t: number) => Math.max(cp.min_temp !== null ? cp.min_temp - t : 0, cp.max_temp !== null ? t - cp.max_temp : 0);
      const peor = fuera.map((f) => f.recorded_temp as number).reduce((a, b) => (distancia(b) > distancia(a) ? b : a));
      const { data: plant } = await db.from("plants").select("technical_director").eq("id", sensor.plant_id).single();
      const { data: capa, error } = await db
        .from("capas")
        .insert({
          plant_id: sensor.plant_id,
          checkpoint_id: cp.id,
          source: "temperature_alert",
          severity: "alta",
          title: `Temperatura fuera de rango en ${cp.name} (${peor} °C, sensor ${sensor.nombre})`,
          description: `El sensor ${sensor.nombre} informó ${fuera.length} ${fuera.length === 1 ? "lectura" : "lecturas"} fuera del rango permitido (${cp.min_temp} a ${cp.max_temp} °C). Revisar el equipo y el producto.`,
          corrective_action: null,
          responsible: plant?.technical_director || "Encargado de Calidad",
          status: "abierta",
          reported_by: `Sensor ${sensor.nombre}`,
          origin: "sensor",
        })
        .select("id")
        .single();
      desvio = !error;
      if (capa) programarAvisoDesvio(capa.id);
    }
  }
  return { guardadas, duplicadas, rechazadas, desvio };
}
