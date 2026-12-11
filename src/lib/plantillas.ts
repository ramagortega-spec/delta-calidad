// Plantillas de puntos de control por rubro para la prueba gratis. Son un punto de partida: los
// límites de temperatura son sugerencias que el Director Técnico tiene que revisar y ajustar en
// Ajustes. Sin imports de Node.
import type { ControlType, Frequency } from "@/lib/types";

export const POES_SUGERIDO = [
  "Pisos y zócalos limpios",
  "Superficies de trabajo limpias y desinfectadas",
  "Utensilios lavados y guardados",
  "Desagües limpios y sin olores",
  "Sin restos de producción ni plagas visibles",
];

export interface PuntoPlantilla {
  name: string;
  tipo: ControlType;
  min?: number | null;
  max?: number | null;
  target?: number;
  frequency?: Frequency;
  items?: string[];
}

export type Rubro = "pastas" | "lacteos" | "panificados" | "carnes" | "otro";

export const RUBROS: { id: Rubro; nombre: string }[] = [
  { id: "pastas", nombre: "Pastas frescas" },
  { id: "lacteos", nombre: "Lácteos" },
  { id: "panificados", nombre: "Panificados" },
  { id: "carnes", nombre: "Carnes y chacinados" },
  { id: "otro", nombre: "Otro rubro" },
];

const COMUNES: PuntoPlantilla[] = [
  { name: "Sala de elaboración", tipo: "poes", items: POES_SUGERIDO, target: 1, frequency: "diaria" },
  { name: "Recepción de materias primas", tipo: "reception", min: null, max: null, target: 1 },
  { name: "Control de agua", tipo: "agua", min: 0.2, max: null, target: 1, frequency: "diaria" },
  { name: "Control de plagas", tipo: "plagas", target: 1, frequency: "mensual" },
  { name: "Calibración de termómetros", tipo: "calibracion", max: 1, target: 1, frequency: "mensual" },
  { name: "Capacitaciones", tipo: "capacitacion", target: 1, frequency: "mensual" },
  { name: "Carnets de manipulador", tipo: "carnets", target: 0 },
  { name: "Reporte de desvíos", tipo: "capa", target: 0 },
];

const ESPECIFICOS: Record<Rubro, PuntoPlantilla[]> = {
  pastas: [
    { name: "Cámara de producto terminado", tipo: "temperature", min: 0, max: 5, target: 2, frequency: "diaria" },
    { name: "Cambio de línea (rellenos con alérgenos)", tipo: "alergenos", target: 0 },
  ],
  lacteos: [
    { name: "Cámara de frío", tipo: "temperature", min: 0, max: 5, target: 2, frequency: "diaria" },
    { name: "Cambio de línea (alérgenos)", tipo: "alergenos", target: 0 },
  ],
  panificados: [
    { name: "Heladera de insumos", tipo: "temperature", min: 0, max: 5, target: 2, frequency: "diaria" },
    { name: "Freezer", tipo: "temperature", min: -25, max: -18, target: 1, frequency: "diaria" },
    { name: "Cambio de línea (alérgenos)", tipo: "alergenos", target: 0 },
  ],
  carnes: [
    { name: "Cámara de carnes", tipo: "temperature", min: 0, max: 4, target: 2, frequency: "diaria" },
    { name: "Freezer", tipo: "temperature", min: -25, max: -18, target: 1, frequency: "diaria" },
  ],
  otro: [{ name: "Cámara de frío", tipo: "temperature", min: 0, max: 5, target: 2, frequency: "diaria" }],
};

export function plantilla(rubro: Rubro): PuntoPlantilla[] {
  return [...ESPECIFICOS[rubro], ...COMUNES];
}

export function esRubro(r: unknown): r is Rubro {
  return RUBROS.some((x) => x.id === r);
}
