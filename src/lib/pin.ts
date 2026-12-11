// Verificación del PIN de los operarios. Solo servidor.
// El bloqueo por intentos fallidos es por teléfono (5 en 15 minutos) y, como último recurso, por
// planta (20 en 15 minutos). Si la migración 20261219_pin_por_telefono.sql no está aplicada, usa la
// verificación anterior (bloqueo de toda la planta con 10 fallos).
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

export interface PinVerificado {
  operatorId: string | null;
  operatorName: string | null;
  locked: boolean;
  /** Qué quedó bloqueado: este teléfono o toda la planta. */
  bloqueo: "telefono" | "planta" | null;
}

/**
 * Huella del origen del intento: id del teléfono (lo genera el navegador y queda guardado en él) más
 * la IP. Se guarda solo el SHA-256 recortado, nunca la IP.
 */
export function origenPin(req: Request, dispositivo: unknown): string {
  const disp = typeof dispositivo === "string" ? dispositivo.trim().slice(0, 64) : "";
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "";
  return createHash("sha256").update(`${disp}|${ip}`).digest("hex").slice(0, 32);
}

/** true si el error de Supabase es "la función no existe" (migración sin aplicar). */
export function faltaFuncion(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && (error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? "")));
}

export async function verificarPin(
  db: SupabaseClient,
  plantId: string,
  pin: string,
  origen?: string
): Promise<PinVerificado | null> {
  if (origen) {
    const { data, error } = await db.rpc("verificar_pin_operario", { p_plant_id: plantId, p_pin: pin, p_origen: origen });
    if (!error) {
      const op = (Array.isArray(data) ? data[0] : data) as
        | { operator_id: string | null; operator_name: string | null; locked: boolean; bloqueo: string | null }
        | undefined;
      if (!op) return null;
      return {
        operatorId: op.operator_id,
        operatorName: op.operator_name,
        locked: op.locked,
        bloqueo: op.bloqueo === "telefono" ? "telefono" : op.locked ? "planta" : null,
      };
    }
    if (!faltaFuncion(error)) return null;
  }
  const { data, error } = await db.rpc("verify_operator_pin", { p_plant_id: plantId, p_pin: pin });
  const op = (Array.isArray(data) ? data[0] : data) as
    | { operator_id: string | null; operator_name: string | null; locked: boolean }
    | undefined;
  if (error || !op) return null;
  return { operatorId: op.operator_id, operatorName: op.operator_name, locked: op.locked, bloqueo: op.locked ? "planta" : null };
}

/** Mensaje para el operario cuando el PIN quedó bloqueado. */
export function mensajeBloqueo(bloqueo: PinVerificado["bloqueo"]): string {
  return bloqueo === "telefono"
    ? "Demasiados PIN equivocados desde este teléfono. Esperá 15 minutos o cargalo desde el teléfono de un compañero con tu PIN."
    : "Demasiados PIN equivocados en la planta. La carga queda en pausa 15 minutos; avisale al encargado de calidad.";
}

export const MENSAJE_PIN_INCORRECTO =
  "PIN incorrecto. Revisalo y probá de nuevo. Si no lo recordás, pedile al encargado de calidad que te asigne uno nuevo.";
