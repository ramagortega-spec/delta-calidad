export function formatDateTimeAR(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("es-AR", {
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
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function isToday(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

/**
 * Momento del control: para cargas por foto es la fecha/hora escrita en la planilla de papel;
 * para cargas por QR, la hora del servidor. (recorded_at siempre es la hora de carga digital.)
 */
export function momentoControl(log: { recorded_at: string; paper_recorded_at?: string | null }): string {
  return log.paper_recorded_at ?? log.recorded_at;
}
