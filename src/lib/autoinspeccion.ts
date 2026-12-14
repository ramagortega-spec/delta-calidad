// Autoinspección BPM con puntaje: una recorrida por la planta con una lista fija de ítems por
// sección (cumple, no cumple, no aplica). El puntaje es el porcentaje de ítems que cumplen sobre
// los que aplican, y un ítem crítico que no cumple impide el verde. Sin IA. Lo usan el navegador y
// el servidor. Los ítems siguen las Buenas Prácticas de Manufactura del Código Alimentario
// Argentino (capítulo II) escritas en palabras simples.

export type Respuesta = "cumple" | "no_cumple" | "no_aplica";
export type Semaforo = "verde" | "amarillo" | "rojo";

export interface ItemAutoinspeccion {
  id: string;
  texto: string;
  critico?: boolean;
}

export interface SeccionAutoinspeccion {
  id: string;
  nombre: string;
  items: ItemAutoinspeccion[];
}

export const SECCIONES: SeccionAutoinspeccion[] = [
  {
    id: "personal",
    nombre: "Personal e higiene",
    items: [
      { id: "per1", texto: "El personal usa ropa de trabajo limpia, cofia o gorro y calzado de uso exclusivo." },
      { id: "per2", texto: "Hay lavamanos con jabón, toallas descartables y cartel en las zonas de elaboración.", critico: true },
      { id: "per3", texto: "Nadie trabaja con alhajas, uñas largas o esmalte, ni come o fuma en la zona de producción." },
      { id: "per4", texto: "Quien manipula alimentos tiene la libreta sanitaria o el carnet de manipulador vigente." },
      { id: "per5", texto: "Las heridas están cubiertas y nadie con síntomas de enfermedad manipula alimentos.", critico: true },
    ],
  },
  {
    id: "instalaciones",
    nombre: "Instalaciones y estructura",
    items: [
      { id: "ins1", texto: "Pisos, paredes y techos están sanos, lisos y fáciles de limpiar, sin descascarados." },
      { id: "ins2", texto: "Las aberturas tienen mosquiteros y las puertas cierran bien." },
      { id: "ins3", texto: "La iluminación alcanza y las luminarias sobre el producto están protegidas." },
      { id: "ins4", texto: "Los vestuarios y sanitarios están limpios y no abren directo a la zona de elaboración." },
      { id: "ins5", texto: "Los equipos y utensilios están en buen estado, sin óxido ni partes sueltas." },
    ],
  },
  {
    id: "limpieza",
    nombre: "Limpieza y desinfección",
    items: [
      { id: "lim1", texto: "Las superficies en contacto con alimentos están limpias al inicio del turno.", critico: true },
      { id: "lim2", texto: "Los productos de limpieza están rotulados, son aptos para la industria alimentaria y se guardan aparte." },
      { id: "lim3", texto: "Los POES están escritos, a mano, y se registran como dicen." },
      { id: "lim4", texto: "Los residuos están en recipientes con tapa y se retiran con la frecuencia necesaria." },
    ],
  },
  {
    id: "plagas",
    nombre: "Control de plagas",
    items: [
      { id: "pla1", texto: "No hay señales de plagas (insectos, roedores, aves, excrementos o nidos).", critico: true },
      { id: "pla2", texto: "Los cebos y trampas están numerados, en su lugar y según el plano." },
      { id: "pla3", texto: "Están el contrato y los certificados del servicio de control de plagas al día." },
    ],
  },
  {
    id: "agua",
    nombre: "Agua",
    items: [
      { id: "agu1", texto: "El agua es potable y hay análisis vigente (físico-químico y microbiológico).", critico: true },
      { id: "agu2", texto: "El tanque se limpió en el plazo previsto y está tapado." },
      { id: "agu3", texto: "Se controla el cloro libre y queda registrado." },
    ],
  },
  {
    id: "almacenamiento",
    nombre: "Almacenamiento y materias primas",
    items: [
      { id: "alm1", texto: "Las cámaras y heladeras están en temperatura y con registro del día.", critico: true },
      { id: "alm2", texto: "La mercadería está sobre tarimas o estantes, separada de paredes y piso." },
      { id: "alm3", texto: "Se usa primero lo que vence primero y no hay productos vencidos en depósito.", critico: true },
      { id: "alm4", texto: "Todo está rotulado: producto, lote y vencimiento, también lo fraccionado." },
      { id: "alm5", texto: "Lo rechazado o en observación está separado e identificado." },
    ],
  },
  {
    id: "proceso",
    nombre: "Proceso y contaminación cruzada",
    items: [
      { id: "pro1", texto: "Crudo y cocido, o sucio y limpio, no se cruzan (circulación, utensilios y superficies)." },
      { id: "pro2", texto: "Los alérgenos se identifican y se separan, con limpieza entre productos.", critico: true },
      { id: "pro3", texto: "Las temperaturas de cocción, enfriado o pasteurización se controlan y registran." },
      { id: "pro4", texto: "No hay vidrio, madera ni objetos sueltos que puedan caer en el producto." },
      { id: "pro5", texto: "El rótulo del producto terminado tiene lote, vencimiento y los datos obligatorios." },
    ],
  },
  {
    id: "documentacion",
    nombre: "Documentación y registros",
    items: [
      { id: "doc1", texto: "Los registros del día están completos y firmados por quien los hizo." },
      { id: "doc2", texto: "Las CAPAs abiertas tienen responsable y fecha, y ninguna está vencida." },
      { id: "doc3", texto: "Se puede rastrear un lote producido hasta sus insumos y sus clientes." },
      { id: "doc4", texto: "La capacitación del personal en BPM está registrada en el último año." },
    ],
  },
];

export const ITEMS = SECCIONES.flatMap((s) => s.items.map((i) => ({ ...i, seccion: s.nombre })));
const POR_ID = new Map(ITEMS.map((i) => [i.id, i]));

export const UMBRAL_VERDE = 85;
export const UMBRAL_AMARILLO = 70;

export const SEMAFORO_LABEL: Record<Semaforo, string> = { verde: "Verde", amarillo: "Amarillo", rojo: "Rojo" };
export const SEMAFORO_CLASE: Record<Semaforo, string> = {
  verde: "bg-emerald-100 text-emerald-800",
  amarillo: "bg-amber-100 text-amber-800",
  rojo: "bg-red-100 text-red-800",
};

export interface RespuestaItem {
  r: Respuesta;
  obs?: string;
}

export type Respuestas = Record<string, RespuestaItem>;

export interface Resultado {
  puntaje: number | null;
  cumple: number;
  noCumple: number;
  noAplica: number;
  sinResponder: number;
  criticosNoCumple: number;
  semaforo: Semaforo | null;
  /** Ítems que no cumplen, para la CAPA. */
  fallas: { id: string; texto: string; seccion: string; critico: boolean; obs: string }[];
}

/** Puntaje = cumple / (cumple + no cumple) × 100, con un decimal. Un crítico que falla impide el verde. */
export function evaluar(respuestas: Respuestas): Resultado {
  let cumple = 0;
  let noCumple = 0;
  let noAplica = 0;
  let criticos = 0;
  const fallas: Resultado["fallas"] = [];
  for (const item of ITEMS) {
    const r = respuestas[item.id]?.r;
    if (r === "cumple") cumple++;
    else if (r === "no_aplica") noAplica++;
    else if (r === "no_cumple") {
      noCumple++;
      if (item.critico) criticos++;
      fallas.push({ id: item.id, texto: item.texto, seccion: item.seccion, critico: !!item.critico, obs: respuestas[item.id]?.obs?.trim() ?? "" });
    }
  }
  const aplican = cumple + noCumple;
  const puntaje = aplican === 0 ? null : Math.round((cumple / aplican) * 1000) / 10;
  let semaforo: Semaforo | null = null;
  if (puntaje !== null) {
    semaforo = puntaje >= UMBRAL_VERDE ? "verde" : puntaje >= UMBRAL_AMARILLO ? "amarillo" : "rojo";
    if (criticos > 0 && semaforo === "verde") semaforo = "amarillo";
  }
  return {
    puntaje,
    cumple,
    noCumple,
    noAplica,
    sinResponder: ITEMS.length - cumple - noCumple - noAplica,
    criticosNoCumple: criticos,
    semaforo,
    fallas,
  };
}

/** Deja solo ítems conocidos y respuestas válidas (lo que llega del navegador). */
export function limpiarRespuestas(v: unknown): Respuestas {
  const out: Respuestas = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, valor] of Object.entries(v as Record<string, unknown>)) {
    if (!POR_ID.has(id) || !valor || typeof valor !== "object") continue;
    const r = (valor as { r?: unknown }).r;
    if (r !== "cumple" && r !== "no_cumple" && r !== "no_aplica") continue;
    const obs = (valor as { obs?: unknown }).obs;
    out[id] = { r, ...(typeof obs === "string" && obs.trim() ? { obs: obs.trim().slice(0, 300) } : {}) };
  }
  return out;
}

export interface Autoinspeccion {
  id: string;
  plant_id: string;
  fecha: string;
  sector: string | null;
  respuestas: Respuestas;
  puntaje: number | null;
  cumple: number;
  no_cumple: number;
  no_aplica: number;
  criticos_no_cumple: number;
  semaforo: Semaforo | null;
  observaciones: string | null;
  capa_id: string | null;
  realizada_por_nombre: string;
  created_at: string;
}
