// IA opcional con la clave de API de cada planta (decisión de Ramiro, 2026-12-12): Delta no paga
// la IA. Una planta que quiera la lectura de COAs o de planillas por foto carga su propia clave de
// Anthropic en Ajustes y Anthropic le cobra el uso a ella. Sin clave, la IA no existe para esa planta.
// - La clave se guarda cifrada (AES-256-GCM) con IA_CLAVES_SECRETO, atada a la planta.
// - Nunca vuelve al navegador: solo los últimos 4 caracteres. Nunca va a los logs.
// - No hay respaldo con una clave global: si la planta no tiene clave, no se llama a la IA.
// Solo servidor.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { envVar } from "@/lib/env";

export type UsoIa = "coa" | "foto";

export interface EstadoIa {
  /** La planta tiene una clave cargada. */
  clave: boolean;
  /** Últimos 4 caracteres de la clave, para reconocerla. */
  ultimos: string | null;
  /** Lectura de COAs con IA activada (y con clave). */
  coa: boolean;
  /** Carga de planillas en papel por foto activada (y con clave). */
  foto: boolean;
  actualizadoEn: string | null;
}

const SIN_IA: EstadoIa = { clave: false, ultimos: null, coa: false, foto: false, actualizadoEn: null };

export const MENSAJE_COA_SIN_IA = "La lectura con IA no está activada en esta planta. Cargá los valores a mano.";

export class IaPlantaError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** true si el servidor puede cifrar claves (IA_CLAVES_SECRETO con 32 caracteres o más). */
export function servidorListoParaClaves(): boolean {
  return (envVar("IA_CLAVES_SECRETO")?.length ?? 0) >= 32;
}

function llave(): Buffer {
  const secreto = envVar("IA_CLAVES_SECRETO");
  if (!secreto || secreto.length < 32) {
    throw new IaPlantaError("El servidor todavía no está preparado para guardar claves de IA. Avisale a Grapalia.", 503);
  }
  return Buffer.from(hkdfSync("sha256", secreto, "delta-ia-claves", "aes-256-gcm v1", 32));
}

const b64 = (b: Buffer) => b.toString("base64url");

/** Cifra la clave. El id de la planta va como dato asociado: la fila no sirve copiada a otra planta. */
export function cifrarClave(clave: string, plantId: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llave(), iv);
  c.setAAD(Buffer.from(plantId));
  const ct = Buffer.concat([c.update(clave, "utf8"), c.final()]);
  return `v1.${b64(iv)}.${b64(c.getAuthTag())}.${b64(ct)}`;
}

function descifrarClave(texto: string, plantId: string): string {
  const [v, iv, tag, ct] = texto.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new IaPlantaError("La clave de IA guardada está dañada. Cargala de nuevo en Ajustes.", 409);
  try {
    const d = createDecipheriv("aes-256-gcm", llave(), Buffer.from(iv, "base64url"));
    d.setAAD(Buffer.from(plantId));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch (e) {
    if (e instanceof IaPlantaError) throw e;
    throw new IaPlantaError("No se pudo leer la clave de IA guardada. Cargala de nuevo en Ajustes.", 409);
  }
}

/** Formato de una clave de API de Anthropic. */
export function claveValida(clave: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(clave);
}

/** Tapa cualquier cosa con forma de clave antes de guardar o registrar un texto. */
export function ocultarClaves(texto: string): string {
  return texto.replace(/sk-ant-[A-Za-z0-9_-]+/g, "[clave oculta]");
}

function cliente(apiKey: string): Anthropic {
  // Clave explícita y authToken en null: el SDK no busca credenciales en el entorno del servidor.
  return new Anthropic({ apiKey, authToken: null, maxRetries: 1 });
}

/** Estado de la IA de una planta, sin descifrar la clave. Sin la tabla (migración sin aplicar): sin IA. */
export async function estadoIa(db: SupabaseClient, plantId: string): Promise<EstadoIa> {
  const { data, error } = await db
    .from("plant_ia")
    .select("ultimos, coa_habilitada, foto_habilitada, actualizado_en")
    .eq("plant_id", plantId)
    .maybeSingle();
  if (error || !data) return SIN_IA;
  return {
    clave: true,
    ultimos: data.ultimos,
    coa: data.coa_habilitada === true,
    foto: data.foto_habilitada === true,
    actualizadoEn: data.actualizado_en,
  };
}

/**
 * Cliente de Anthropic con la clave de la planta, si la planta activó ese uso.
 * Devuelve null si no hay clave o el uso está apagado: en ese caso no se llama a la IA.
 */
export async function clienteIaPlanta(db: SupabaseClient, plantId: string, uso: UsoIa): Promise<Anthropic | null> {
  const { data, error } = await db
    .from("plant_ia")
    .select("clave_cifrada, coa_habilitada, foto_habilitada")
    .eq("plant_id", plantId)
    .maybeSingle();
  if (error || !data?.clave_cifrada) return null;
  if (uso === "coa" ? !data.coa_habilitada : !data.foto_habilitada) return null;
  return cliente(descifrarClave(data.clave_cifrada, plantId));
}

/** Comprueba la clave con Anthropic sin gastar tokens (lista de modelos). */
export async function comprobarClave(clave: string): Promise<void> {
  try {
    await cliente(clave).models.list({ limit: 1 });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) {
      throw new IaPlantaError("Anthropic no reconoce esa clave. Revisá que esté completa y activa.");
    }
    if (e instanceof Anthropic.PermissionDeniedError) {
      throw new IaPlantaError("Esa clave no tiene permiso para usar la API de Anthropic.");
    }
    throw new IaPlantaError("No se pudo comprobar la clave con Anthropic en este momento. Probá de nuevo en unos minutos.", 502);
  }
}

/** Mensaje en español para quien carga cuando falla la llamada con la clave de la planta. null: error genérico. */
export function mensajeErrorIa(e: unknown): string | null {
  if (e instanceof IaPlantaError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) {
    return "La clave de IA de la planta no es válida o fue dada de baja. Un responsable puede cambiarla en Ajustes. Mientras tanto, cargá a mano.";
  }
  if (e instanceof Anthropic.PermissionDeniedError) {
    return "La clave de IA de la planta no tiene permiso para usar este servicio. Cargá a mano.";
  }
  if (e instanceof Anthropic.RateLimitError) {
    return "La cuenta de IA de la planta llegó a su límite de uso por ahora. Probá más tarde o cargá a mano.";
  }
  if (e instanceof Anthropic.APIError) {
    const msg = (e.message ?? "").toLowerCase();
    const tipo = (e as { type?: unknown }).type;
    if (e.status === 402 || tipo === "billing_error" || msg.includes("credit balance")) {
      return "La cuenta de IA de la planta no tiene saldo. Un responsable puede cargarlo en su cuenta de Anthropic. Mientras tanto, cargá a mano.";
    }
  }
  return null;
}

/** Texto seguro para los logs del servidor: tipo de error y estado, sin claves. */
export function errorParaLog(e: unknown): string {
  if (e instanceof Anthropic.APIError) {
    const tipo = (e as { type?: unknown }).type;
    return ocultarClaves(`API de IA ${e.status ?? "sin estado"} ${typeof tipo === "string" ? tipo : ""}`.trim());
  }
  if (e instanceof Error) return ocultarClaves(`${e.name}: ${e.message}`).slice(0, 300);
  return "error";
}
