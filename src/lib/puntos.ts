// Tipos de punto de control: nombre, ayuda, prefijo del QR y qué se configura en cada uno.
// Lo usan la configuración, el alta de la prueba gratis y las pantallas. Sin imports de Node.
import { BPM, esBpm, TIPOS_BPM } from "@/lib/bpm";
import type { ControlType } from "@/lib/types";

export const TIPOS: ControlType[] = ["temperature", "poes", "reception", ...TIPOS_BPM, "capa"];

export const TIPO_LABEL: Record<ControlType, string> = {
  temperature: "Temperatura",
  poes: "POES / limpieza",
  reception: "Recepción de materias primas",
  capa: "Reporte de desvíos",
  ...Object.fromEntries(TIPOS_BPM.map((t) => [t, BPM[t].nombre])),
} as Record<ControlType, string>;

export const TIPO_AYUDA: Record<ControlType, string> = {
  temperature: "Cámaras, heladeras, freezers, hornos o producto. El operario carga la temperatura con su PIN.",
  poes: "Lista de verificación de limpieza y desinfección de un sector.",
  reception: "Ingreso de mercadería con COA del proveedor, vencimiento, rótulo y temperatura.",
  capa: "QR general para que cualquiera reporte un problema (no tiene meta).",
  ...Object.fromEntries(TIPOS_BPM.map((t) => [t, BPM[t].descripcion + (BPM[t].nota ? ` ${BPM[t].nota}` : "")])),
} as Record<ControlType, string>;

const PREFIJO_BASE = { temperature: "TEMP", poes: "POES", reception: "REC", capa: "DESVIO" } as const;

export function prefijoQr(tipo: ControlType): string {
  return esBpm(tipo) ? BPM[tipo].prefijo : PREFIJO_BASE[tipo];
}

/** Código corto para la URL del QR: TEMP-CAMARA-1, POES-DEPOSITO, etc. */
export function codigoQr(tipo: ControlType, nombre: string): string {
  const base = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/g, "");
  return `${prefijoQr(tipo)}-${base || "PUNTO"}`;
}

/** ¿El punto se configura con mínimo y máximo (°C, mg/L) o con tolerancia? */
export function usaRango(tipo: ControlType): boolean {
  return tipo === "temperature" || tipo === "reception" || (esBpm(tipo) && BPM[tipo].limites !== null);
}

/** ¿El punto tiene meta de registros por período? */
export function conMeta(tipo: ControlType): boolean {
  if (tipo === "capa") return false;
  return esBpm(tipo) ? BPM[tipo].conMeta : true;
}

/** Orden de pantalla de los tipos. */
export const ORDEN_TIPO: Record<string, number> = Object.fromEntries(TIPOS.map((t, i) => [t, i]));

/** Mensaje para quien escanea un cartel que el DT reemplazó por uno nuevo. */
export const MENSAJE_CARTEL_REEMPLAZADO =
  "Este cartel fue reemplazado por uno nuevo. Escaneá el cartel nuevo del mismo lugar y cargá el registro de nuevo.";

/** ¿El código es de un cartel anulado (reemplazado)? Sin la migración 20261220: false. */
export async function cartelReemplazado(
  db: import("@supabase/supabase-js").SupabaseClient,
  plantId: string,
  qrCode: string
): Promise<boolean> {
  const { data, error } = await db
    .from("checkpoints")
    .select("id")
    .eq("plant_id", plantId)
    .contains("qr_anteriores", [qrCode])
    .limit(1);
  return !error && (data ?? []).length > 0;
}

/** Código nuevo para reimprimir un cartel: el de siempre con 4 letras al azar ("TEMP-CAMARA-1-K7QD"). */
export function codigoQrNuevo(tipo: ControlType, nombre: string): string {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const azar = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => letras[b % letras.length]).join("");
  return `${codigoQr(tipo, nombre)}-${azar}`;
}
