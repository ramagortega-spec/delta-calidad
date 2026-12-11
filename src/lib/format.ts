// Los registros se muestran siempre en hora de Argentina, aunque la compu que mira (o imprime la
// carpeta) tenga otra zona horaria configurada.
const TZ = "America/Argentina/Buenos_Aires";

export function formatDateTimeAR(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatDateAR(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

const diaTZ = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** ¿Es de hoy en Argentina? */
export function isToday(iso: string): boolean {
  return diaTZ(new Date(iso)) === diaTZ(new Date());
}

const ORDEN_TIPO: Record<string, number> = { temperature: 0, poes: 1, reception: 2, capa: 3 };

/** Orden de pantalla de los puntos de control: temperatura, POES, recepción, desvíos; luego por nombre. */
export function ordenPuntos<T extends { control_type: string; name: string }>(a: T, b: T): number {
  return (ORDEN_TIPO[a.control_type] ?? 9) - (ORDEN_TIPO[b.control_type] ?? 9) || a.name.localeCompare(b.name, "es");
}

/**
 * Momento del control: para cargas por foto es la fecha/hora escrita en la planilla de papel;
 * para cargas por QR, la hora del servidor. (recorded_at siempre es la hora de carga digital.)
 */
export function momentoControl(log: { recorded_at: string; paper_recorded_at?: string | null }): string {
  return log.paper_recorded_at ?? log.recorded_at;
}
