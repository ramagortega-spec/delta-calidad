// Procedimientos operativos (POE) con versión. Cada versión publicada se guarda con su archivo
// (PDF o foto) y su SHA-256; al publicar otra, la anterior deja de regir. La carátula impresa lleva
// un QR a /vp/<token>, que dice si esa versión es la vigente sin mostrar el contenido.

export const POE_BUCKET = "poe";
export const POE_MAX_BYTES = 10 * 1024 * 1024;

export interface PoeDocumento {
  id: string;
  plant_id: string;
  codigo: string;
  titulo: string;
  version: number;
  vigente_desde: string;
  motivo: string | null;
  /** Ruta en el bucket privado (solo servidor). */
  path?: string;
  sha256: string;
  media_type: string;
  bytes: number;
  token?: string;
  publicado_por_nombre: string;
  created_at: string;
  reemplazado_at: string | null;
  reemplazado_por: string | null;
  baja_motivo: string | null;
  baja_por_nombre: string | null;
}

export const POE_COLUMNAS =
  "id, plant_id, codigo, titulo, version, vigente_desde, motivo, sha256, media_type, bytes, token, publicado_por_nombre, created_at, reemplazado_at, reemplazado_por, baja_motivo, baja_por_nombre";

/** Tipo real del archivo por sus primeros bytes: PDF o foto. */
export function tipoArchivoPoe(buf: Buffer): { mediaType: string; ext: string } | null {
  if (buf.length > 5 && buf.toString("ascii", 0, 5) === "%PDF-") return { mediaType: "application/pdf", ext: "pdf" };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mediaType: "image/jpeg", ext: "jpg" };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mediaType: "image/png", ext: "png" };
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return { mediaType: "image/webp", ext: "webp" };
  return null;
}

/** Código del POE en mayúsculas, como lo guarda la base ("poes-01" → "POES-01"). */
export function normalizarCodigo(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, "-");
}

export const CODIGO_POE = /^[A-Z0-9][A-Z0-9._-]{0,29}$/;

/** Vigente en un instante: publicada antes y todavía sin reemplazo ni baja en ese momento. */
export function vigenteEn(d: Pick<PoeDocumento, "created_at" | "reemplazado_at">, iso: string): boolean {
  const t = Date.parse(iso);
  return Date.parse(d.created_at) <= t && (!d.reemplazado_at || Date.parse(d.reemplazado_at) > t);
}

/** Una versión por código: la vigente en ese instante. Ordenadas por código. */
export function listaMaestra<T extends PoeDocumento>(docs: T[], iso: string): T[] {
  return docs.filter((d) => vigenteEn(d, iso)).sort((a, b) => a.codigo.localeCompare(b.codigo, "es"));
}

/** La tabla todavía no existe (migración 20261225 sin aplicar). */
export function faltaTablaPoe(error: { code?: string; message?: string } | null): boolean {
  return !!error && error.code !== "42501" && (error.code === "42P01" || error.code === "PGRST205" || /poe_documentos|publicar_poe/.test(error.message ?? ""));
}

export const MENSAJE_FALTA_MIGRACION_POE =
  "Los POE con versión todavía no están activados en esta instalación (falta aplicar la migración 20261225).";
