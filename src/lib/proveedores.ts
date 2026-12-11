// Portal de proveedores: cada proveedor recibe un enlace propio (vence a los 90 días por defecto,
// como máximo un año, y se puede revocar) para subir el COA antes de la entrega. El operario,
// en la recepción, elige ese COA en vez de sacarle foto al papel. Solo servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashToken } from "@/lib/inspeccion";

export { DIAS_LINK_PROVEEDOR, DIAS_LINK_PROVEEDOR_DEFECTO } from "@/lib/proveedores-comun";
/** Cuántos días queda disponible un COA previo para usarlo en una recepción. */
export const DIAS_COA_PREVIO = 45;
export const MAX_COAS_POR_DIA = 30;

export interface LinkProveedor {
  id: string;
  plant_id: string;
  proveedor: string;
  contacto: string | null;
  created_by_name: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export interface CoaPrevio {
  id: string;
  proveedor: string;
  producto: string;
  lote: string | null;
  vencimiento: string | null;
  fecha_entrega: string | null;
  valores: { name: string; unit?: string | null; value: number | null }[];
  notas: string | null;
  created_at: string;
}

export async function linkProveedorVigente(db: SupabaseClient, token: string): Promise<LinkProveedor | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const { data } = await db
    .from("proveedor_links")
    .select("id, plant_id, proveedor, contacto, created_by_name, created_at, expires_at, revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!data || data.revoked_at || Date.parse(data.expires_at) <= Date.now()) return null;
  return data as LinkProveedor;
}

/** COAs enviados por proveedores que todavía no se usaron en una recepción. */
export async function coasPreviosPendientes(db: SupabaseClient, plantId: string): Promise<CoaPrevio[]> {
  const desde = new Date(Date.now() - DIAS_COA_PREVIO * 86400_000).toISOString();
  const { data } = await db
    .from("coas_previos")
    .select("id, proveedor, producto, lote, vencimiento, fecha_entrega, valores, notas, created_at")
    .eq("plant_id", plantId)
    .gte("created_at", desde)
    .order("created_at", { ascending: false })
    .limit(100);
  const previos = (data ?? []) as CoaPrevio[];
  if (previos.length === 0) return [];
  const { data: usados } = await db
    .from("reception_logs")
    .select("coa_previo_id")
    .in(
      "coa_previo_id",
      previos.map((p) => p.id)
    );
  const usadosSet = new Set((usados ?? []).map((u) => u.coa_previo_id as string));
  return previos.filter((p) => !usadosSet.has(p.id));
}
