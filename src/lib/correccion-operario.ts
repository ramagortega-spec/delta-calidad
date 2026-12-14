// Corrección del operario: dentro de los primeros minutos después de cargar un registro, quien lo
// cargó (con su PIN, desde el mismo QR) puede corregir un error de tipeo. No es una edición: el
// registro original queda igual y la corrección se guarda aparte, como las enmiendas y
// correcciones del DT, con el valor anterior, el nuevo, el motivo, quién y la hora del servidor.
// Pasada la ventana, solo el DT o el dueño pueden enmendar desde el panel. Lo usan el navegador
// (la constante) y el servidor.

/** Minutos que tiene el operario para corregir su propio registro. */
export const VENTANA_CORRECCION_MIN = 15;
/** Cuántas correcciones puede hacer el operario sobre un mismo registro dentro de la ventana. */
export const MAX_CORRECCIONES_OPERARIO = 3;
/** Marca en el motivo, para distinguir en la carpeta las correcciones del operario. */
export const PREFIJO_MOTIVO = `Corrección del operario (dentro de ${VENTANA_CORRECCION_MIN} min)`;

export function correccionVence(recordedAt: string): string {
  return new Date(Date.parse(recordedAt) + VENTANA_CORRECCION_MIN * 60_000).toISOString();
}
