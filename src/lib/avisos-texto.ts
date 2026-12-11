// Partes puras de los avisos (sin base de datos): qué puntos recordar hoy y cómo listarlos.
import { diaAR, frecuencia } from "@/lib/agenda";
import type { Checkpoint } from "@/lib/types";

/** ¿Corresponde recordar hoy un punto de control con esta frecuencia? */
export function tocaRecordar(cp: Pick<Checkpoint, "frequency">, ahora: Date): boolean {
  const freq = frecuencia(cp);
  if (freq === "diaria") return true;
  const hoy = diaAR(ahora);
  if (freq === "semanal") {
    // De viernes a domingo (la semana va de lunes a domingo).
    const dow = new Date(`${hoy}T00:00:00Z`).getUTCDay();
    return dow === 5 || dow === 6 || dow === 0;
  }
  // Mensual: los últimos 5 días del mes.
  const [y, m] = hoy.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(hoy.slice(8, 10)) > ultimo - 5;
}

/** "Cámara 1 (2 registros), POES depósito (1 registro) y 3 más". Máximo ~280 caracteres. */
export function listaFaltantes(items: { cp: Pick<Checkpoint, "name">; faltan: number }[]): string {
  const partes = items.map((x) => `${x.cp.name} (${x.faltan} ${x.faltan === 1 ? "registro" : "registros"})`);
  const out: string[] = [];
  let largo = 0;
  for (const p of partes) {
    if (largo + p.length > 250) break;
    out.push(p);
    largo += p.length + 2;
  }
  const resto = partes.length - out.length;
  if (resto > 0) return `${out.join(", ")} y ${resto} ${resto === 1 ? "punto más" : "puntos más"}`;
  if (out.length === 1) return out[0];
  return `${out.slice(0, -1).join(", ")} y ${out[out.length - 1]}`;
}

