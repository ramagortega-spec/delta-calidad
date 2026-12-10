// Interruptores de funciones. Solo servidor.
// Carga por foto de planillas en papel: apagada salvo CARGA_FOTO_HABILITADA=true.
// Decisión 2026-12-10: la carga diaria es solo QR + PIN; la foto queda para contingencia.
export function cargaFotoHabilitada(): boolean {
  return process.env.CARGA_FOTO_HABILITADA === "true";
}

export const MENSAJE_FOTO_APAGADA =
  "La carga por foto no está habilitada en esta planta. Cargá el registro desde el formulario del QR.";
