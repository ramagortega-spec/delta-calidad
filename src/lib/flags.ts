import { envFlag, envVar } from "@/lib/env";
// Interruptores de funciones. Solo servidor.
// La IA (lectura de COAs y carga de planillas por foto) ya no tiene interruptor global: cada planta
// la activa en Ajustes con su propia clave de API (ver ia-planta.ts). Decisión 2026-12-10: la carga
// diaria es solo QR + PIN; la foto queda para contingencia, apagada salvo que la planta la active.
export const MENSAJE_FOTO_APAGADA =
  "La carga por foto no está activada en esta planta. Cargá el registro desde el formulario del QR.";

// Prueba gratis con alta desde la web (/registro): apagada salvo PRUEBA_GRATIS_HABILITADA=true.
export function pruebaGratisHabilitada(): boolean {
  return envFlag("PRUEBA_GRATIS_HABILITADA");
}

/** Días de prueba gratis (PRUEBA_DIAS, 30 por defecto, entre 7 y 90). */
export function pruebaDias(): number {
  const n = Math.round(Number(envVar("PRUEBA_DIAS") ?? 30));
  return Number.isFinite(n) && n >= 7 && n <= 90 ? n : 30;
}

/** Slug de la planta de ejemplo que ven (solo lectura) los usuarios de prueba. Vacío: ninguna. */
export function pruebaPlantaDemo(): string | undefined {
  return envVar("PRUEBA_PLANTA_DEMO");
}

// Fase 3. Empiezan apagadas.
/** Portal para que los proveedores suban el COA antes de la entrega (PORTAL_PROVEEDORES_HABILITADO=true). */
export function portalProveedoresHabilitado(): boolean {
  return envFlag("PORTAL_PROVEEDORES_HABILITADO");
}

/** API para sensores y data loggers de temperatura (SENSORES_HABILITADOS=true). */
export function sensoresHabilitados(): boolean {
  return envFlag("SENSORES_HABILITADOS");
}

/** Copia semanal automática de cada planta al bucket privado "respaldos" (RESPALDO_SEMANAL=true). */
export function respaldoSemanalHabilitado(): boolean {
  return envFlag("RESPALDO_SEMANAL");
}
