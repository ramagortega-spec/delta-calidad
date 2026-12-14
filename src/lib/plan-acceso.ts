// Qué puede hacer una planta según su plan. Al terminar la prueba gratis hay 7 días de gracia (se
// sigue cargando, con una franja de aviso). Después, si no contrató, la planta queda en solo
// lectura: se ve, se exporta y se emiten documentos, pero no se cargan ni se cambian registros.
// Rige solo para plantas que tuvieron prueba (prueba_hasta cargado) y no tienen el plan activo.
// Interruptor de emergencia: PRUEBA_SOLO_LECTURA=false lo apaga sin tocar código.
// Sin dependencias de servidor: lo usa también la franja del panel. El bloqueo está en plan-acceso-servidor.ts.
import { envVar } from "@/lib/env";

export const DIAS_GRACIA = 7;
const DIA_MS = 86_400_000;

export const MENSAJE_SOLO_LECTURA =
  "La prueba gratis de esta planta terminó y Grapalia quedó en solo lectura: podés ver y exportar todo, pero no cargar ni cambiar registros. Para seguir cargando, contratá el plan en Plan.";
export const MENSAJE_SOLO_LECTURA_OPERARIO =
  "Esta planta no puede cargar registros por ahora. Avisale al encargado de calidad.";

export interface PlanAcceso {
  plan_estado?: string | null;
  prueba_hasta?: string | null;
}

export interface Acceso {
  /** La prueba terminó y corren los días de gracia: se carga, con aviso. */
  enGracia: boolean;
  /** Pasaron los días de gracia sin contratar: no se carga. */
  soloLectura: boolean;
  /** Último día de gracia (ISO), si la planta tuvo prueba. */
  graciaHasta: string | null;
}

function apagado(): boolean {
  return envVar("PRUEBA_SOLO_LECTURA")?.toLowerCase() === "false";
}

export function acceso(p: PlanAcceso | null | undefined, ahora: Date = new Date()): Acceso {
  const sin: Acceso = { enGracia: false, soloLectura: false, graciaHasta: null };
  if (!p?.prueba_hasta) return sin;
  const fin = new Date(p.prueba_hasta).getTime();
  if (!Number.isFinite(fin)) return sin;
  const graciaHasta = new Date(fin + DIAS_GRACIA * DIA_MS).toISOString();
  // Con el plan activo, o una planta que se maneja a mano, no hay límite.
  if (p.plan_estado === "activa" || p.plan_estado === "manual") return { ...sin, graciaHasta };
  const t = ahora.getTime();
  if (t < fin) return { ...sin, graciaHasta };
  if (t < fin + DIAS_GRACIA * DIA_MS) return { enGracia: true, soloLectura: false, graciaHasta };
  return { enGracia: false, soloLectura: !apagado(), graciaHasta };
}
