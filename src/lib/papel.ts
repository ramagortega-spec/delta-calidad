// Planillas en papel archivadas por foto, sin IA. La foto no se lee ni se transcribe: se guarda
// con su SHA-256, el punto de control y el período que cubre, y entra en la carpeta de inspección.
import { diaAR } from "@/lib/agenda";

export const PAPEL_BUCKET = "planillas";
export const PAPEL_MAX_BYTES = 5 * 1024 * 1024;
/** Fotos por hora y por planta: alcanza de sobra para cerrar la semana de todos los puntos. */
export const PAPEL_MAX_POR_HORA = 60;
/** Período máximo que puede cubrir una foto (una planilla mensual completa). */
export const PAPEL_MAX_DIAS = 31;

export interface PlanillaPapel {
  id: string;
  plant_id: string;
  checkpoint_id: string;
  periodo_desde: string;
  periodo_hasta: string;
  /** Ruta en el bucket privado (solo servidor). */
  path?: string;
  sha256: string;
  media_type: string;
  bytes: number;
  nota: string | null;
  origen: "qr" | "panel";
  operator_id?: string | null;
  operator_name: string | null;
  subida_por_nombre: string;
  created_at: string;
  anulado_at: string | null;
  anulado_motivo: string | null;
  anulado_por_nombre: string | null;
}

/** Detecta el tipo real por los primeros bytes (no confía en el tipo que manda el navegador). */
export function tipoImagen(buf: Buffer): { mediaType: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mediaType: "image/jpeg", ext: "jpg" };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mediaType: "image/png", ext: "png" };
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return { mediaType: "image/webp", ext: "webp" };
  return null;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(s: string): boolean {
  if (!FECHA.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Diferencia en días entre dos fechas YYYY-MM-DD. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
}

/** Valida el período que cubre la planilla. Devuelve un mensaje de error o null. */
export function errorPeriodo(desde: string, hasta: string, ahora: Date = new Date()): string | null {
  if (!fechaValida(desde) || !fechaValida(hasta)) return "Indicá las fechas que cubre la planilla.";
  if (hasta < desde) return "La fecha final no puede ser anterior a la inicial.";
  if (hasta > diaAR(ahora)) return "La planilla no puede cubrir días que todavía no pasaron.";
  if (diasEntre(desde, hasta) > PAPEL_MAX_DIAS) return `Cada foto puede cubrir hasta ${PAPEL_MAX_DIAS} días.`;
  return null;
}

/** Lunes (YYYY-MM-DD) de la semana de un día, en calendario argentino. */
export function lunesDe(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = lunes
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

/** Días (YYYY-MM-DD) entre dos fechas, inclusive. */
export function diasDel(desde: string, hasta: string): string[] {
  const out: string[] = [];
  const d = new Date(`${desde}T12:00:00Z`);
  const fin = Date.parse(`${hasta}T12:00:00Z`);
  while (d.getTime() <= fin && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** "07/12 al 13/12/2026" o "07/12/2026" si es un solo día. */
export function textoPeriodo(desde: string, hasta: string): string {
  const f = (s: string, anio: boolean) => `${s.slice(8, 10)}/${s.slice(5, 7)}${anio ? `/${s.slice(0, 4)}` : ""}`;
  if (desde === hasta) return f(desde, true);
  return `${f(desde, desde.slice(0, 4) !== hasta.slice(0, 4))} al ${f(hasta, true)}`;
}

/** La tabla todavía no existe (migración 20261224 sin aplicar). */
export function faltaTablaPapel(error: { code?: string; message?: string } | null): boolean {
  return !!error && error.code !== "42501" && (error.code === "42P01" || error.code === "PGRST205" || /planillas_papel/.test(error.message ?? ""));
}

export const MENSAJE_FALTA_MIGRACION_PAPEL =
  "El archivo de planillas en papel todavía no está activado en esta instalación (falta aplicar la migración 20261224).";
