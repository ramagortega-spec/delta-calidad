// Links de inspección: un enlace de solo lectura que el DT o el dueño mandan a un inspector o
// auditor. Vence solo (48 h por defecto, 7 días como máximo) y se puede revocar. Solo servidor.
// El token completo se muestra una vez al crearlo; en la base queda su SHA-256.
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const HORAS_OPCIONES = [24, 48, 72, 168] as const;
export const HORAS_DEFECTO = 48;
export const DIAS_OPCIONES = [7, 15, 30, 90] as const;

export interface LinkInspeccion {
  id: string;
  plant_id: string;
  destinatario: string;
  period_from: string;
  period_to: string;
  created_by_name: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function nuevoToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Link vigente para un token, o null si no existe, venció o fue revocado. */
export async function linkVigente(db: SupabaseClient, token: string): Promise<LinkInspeccion | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const { data } = await db
    .from("inspection_links")
    .select("id, plant_id, destinatario, period_from, period_to, created_by_name, created_at, expires_at, revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!data || data.revoked_at || Date.parse(data.expires_at) <= Date.now()) return null;
  return data as LinkInspeccion;
}
