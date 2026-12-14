// Plan HACCP liviano: análisis de peligros por etapa, árbol de decisión del Codex como cuatro
// preguntas sí/no, y cada PCC con su límite crítico, su monitoreo (un punto de control con QR que
// ya existe) y su acción correctiva. Sin IA: las plantillas por rubro son un punto de partida que
// el Director Técnico revisa. Sin imports de Node (lo usan el navegador y el servidor).
import type { SupabaseClient } from "@supabase/supabase-js";

export type TipoPeligro = "biologico" | "quimico" | "fisico" | "alergeno";

export const TIPO_PELIGRO_LABEL: Record<TipoPeligro, string> = {
  biologico: "Biológico",
  quimico: "Químico",
  fisico: "Físico",
  alergeno: "Alérgeno",
};

export const NIVEL_LABEL: Record<number, string> = { 1: "Baja", 2: "Media", 3: "Alta" };

export interface PeligroHaccp {
  id: string;
  plant_id: string;
  producto: string;
  etapa: string;
  orden: number;
  tipo: TipoPeligro;
  peligro: string;
  severidad: number;
  probabilidad: number;
  medida_control: string | null;
  p1: boolean | null;
  p2: boolean | null;
  p3: boolean | null;
  p4: boolean | null;
  es_pcc: boolean;
  pcc_codigo: string | null;
  limite_critico: string | null;
  checkpoint_id: string | null;
  monitoreo: string | null;
  accion_correctiva: string | null;
  verificacion: string | null;
  activo: boolean;
  actualizado_por_nombre: string;
  created_at: string;
  updated_at: string;
}

export interface VersionHaccp {
  id: string;
  plant_id: string;
  version: number;
  contenido: unknown;
  sha256: string;
  peligros: number;
  pcc: number;
  notas: string | null;
  aprobado_por_nombre: string;
  created_at: string;
}

/** Las cuatro preguntas del árbol de decisión del Codex (CAC/RCP 1-1969), en palabras simples. */
export const PREGUNTAS: { clave: "p1" | "p2" | "p3" | "p4"; texto: string; ayuda: string }[] = [
  {
    clave: "p1",
    texto: "¿Hay alguna medida de control para este peligro (en esta etapa o en otra)?",
    ayuda: "Si no la hay y el control es necesario para la inocuidad, hay que cambiar la etapa o el proceso.",
  },
  {
    clave: "p2",
    texto: "¿Esta etapa está hecha para eliminar el peligro o bajarlo a un nivel aceptable?",
    ayuda: "Por ejemplo, la pasteurización o la cocción frente a las bacterias.",
  },
  {
    clave: "p3",
    texto: "¿Puede el peligro superar el nivel aceptable, o aumentar hasta un nivel inaceptable, en esta etapa?",
    ayuda: "Pensá en contaminación, multiplicación o restos que se acumulan.",
  },
  {
    clave: "p4",
    texto: "¿Una etapa posterior lo elimina o lo baja a un nivel aceptable?",
    ayuda: "Si una etapa siguiente lo controla, el PCC está más adelante.",
  },
];

export type Respuestas = Pick<PeligroHaccp, "p1" | "p2" | "p3" | "p4">;

export interface ResultadoArbol {
  /** true: es PCC; false: no es PCC; null: faltan respuestas. */
  pcc: boolean | null;
  /** Hasta qué pregunta hace falta responder (las siguientes no aplican). */
  hasta: 1 | 2 | 3 | 4;
  texto: string;
}

/** Recorre el árbol del Codex con las respuestas dadas. */
export function arbol(r: Respuestas): ResultadoArbol {
  if (r.p1 === null) return { pcc: null, hasta: 1, texto: "Falta responder" };
  if (r.p1 === false)
    return { pcc: false, hasta: 1, texto: "No es PCC. Si el control es necesario, hay que modificar la etapa o el proceso." };
  if (r.p2 === null) return { pcc: null, hasta: 2, texto: "Falta responder" };
  if (r.p2 === true) return { pcc: true, hasta: 2, texto: "Es PCC: la etapa está hecha para controlar el peligro." };
  if (r.p3 === null) return { pcc: null, hasta: 3, texto: "Falta responder" };
  if (r.p3 === false) return { pcc: false, hasta: 3, texto: "No es PCC: el peligro no llega a un nivel inaceptable acá." };
  if (r.p4 === null) return { pcc: null, hasta: 4, texto: "Falta responder" };
  if (r.p4 === true) return { pcc: false, hasta: 4, texto: "No es PCC: lo controla una etapa posterior." };
  return { pcc: true, hasta: 4, texto: "Es PCC: ninguna etapa posterior lo controla." };
}

/** Deja en null las respuestas que el árbol no usa (por ejemplo, P3 y P4 cuando P2 es sí). */
export function respuestasUsadas(r: Respuestas): Respuestas {
  const { hasta } = arbol(r);
  return {
    p1: r.p1,
    p2: hasta >= 2 ? r.p2 : null,
    p3: hasta >= 3 ? r.p3 : null,
    p4: hasta >= 4 ? r.p4 : null,
  };
}

/** Riesgo = severidad × probabilidad (1 a 9). Desde 4 el peligro es significativo y pasa por el árbol. */
export const riesgo = (p: Pick<PeligroHaccp, "severidad" | "probabilidad">) => p.severidad * p.probabilidad;
export const RIESGO_SIGNIFICATIVO = 4;
export const esSignificativo = (p: Pick<PeligroHaccp, "severidad" | "probabilidad">) => riesgo(p) >= RIESGO_SIGNIFICATIVO;

export function colorRiesgo(n: number): string {
  if (n >= 6) return "bg-red-100 text-red-800";
  if (n >= RIESGO_SIGNIFICATIVO) return "bg-amber-100 text-amber-800";
  return "bg-emerald-50 text-emerald-800";
}

// Plantillas por rubro --------------------------------------------------------------------

export interface PeligroPlantilla {
  etapa: string;
  tipo: TipoPeligro;
  peligro: string;
  severidad: number;
  probabilidad: number;
  medida: string;
  respuestas?: Respuestas;
  limite?: string;
  monitoreo?: string;
  accion?: string;
  verificacion?: string;
}

export type RubroHaccp = "lacteos" | "carnes" | "panificados" | "pastas";

export const RUBROS_HACCP: { id: RubroHaccp; nombre: string }[] = [
  { id: "lacteos", nombre: "Lácteos (quesos y leches)" },
  { id: "carnes", nombre: "Cárnicos y chacinados" },
  { id: "panificados", nombre: "Panificados" },
  { id: "pastas", nombre: "Pastas frescas" },
];

const NO_PCC_P3: Respuestas = { p1: true, p2: false, p3: false, p4: null };
const PCC_P2: Respuestas = { p1: true, p2: true, p3: null, p4: null };
const POSTERIOR: Respuestas = { p1: true, p2: false, p3: true, p4: true };

const RECEPCION: PeligroPlantilla[] = [
  {
    etapa: "Recepción de materias primas",
    tipo: "biologico",
    peligro: "Materia prima contaminada o fuera de temperatura",
    severidad: 3,
    probabilidad: 2,
    medida: "Proveedores aprobados, control de temperatura y rótulo, COA cuando corresponde",
    respuestas: POSTERIOR,
  },
  {
    etapa: "Recepción de materias primas",
    tipo: "quimico",
    peligro: "Residuos de plaguicidas, medicamentos veterinarios o contaminantes",
    severidad: 3,
    probabilidad: 1,
    medida: "Proveedores aprobados con análisis (COA) y especificación",
  },
  {
    etapa: "Recepción de materias primas",
    tipo: "alergeno",
    peligro: "Insumo con alérgenos no declarados en el rótulo",
    severidad: 3,
    probabilidad: 1,
    medida: "Revisión del rótulo y ficha técnica del proveedor",
  },
];

const ALMACENAMIENTO: PeligroPlantilla = {
  etapa: "Almacenamiento refrigerado",
  tipo: "biologico",
  peligro: "Multiplicación de bacterias por cortes de frío",
  severidad: 3,
  probabilidad: 2,
  medida: "Cámara con control de temperatura y registro",
  respuestas: NO_PCC_P3,
};

const PLANTILLAS: Record<RubroHaccp, PeligroPlantilla[]> = {
  lacteos: [
    ...RECEPCION,
    {
      etapa: "Pasteurización de la leche",
      tipo: "biologico",
      peligro: "Supervivencia de patógenos (Listeria, Salmonella, E. coli) por tratamiento insuficiente",
      severidad: 3,
      probabilidad: 2,
      medida: "Tratamiento térmico con tiempo y temperatura validados",
      respuestas: PCC_P2,
      limite: "Temperatura y tiempo validados para el equipo (por ejemplo, 72 °C durante 15 s en pasteurización rápida)",
      monitoreo: "Lectura del termómetro del pasteurizador en cada tanda, registrada por QR",
      accion: "Retener el lote, repasteurizar o descartar, y revisar el equipo",
      verificacion: "Calibración del termómetro y fosfatasa alcalina según el plan del DT",
    },
    {
      etapa: "Agregado de cultivos y cuajo",
      tipo: "alergeno",
      peligro: "Contaminación cruzada con alérgenos de otros productos",
      severidad: 2,
      probabilidad: 1,
      medida: "Orden de producción y limpieza en el cambio de línea",
    },
    ALMACENAMIENTO,
    {
      etapa: "Envasado",
      tipo: "fisico",
      peligro: "Cuerpos extraños (plástico, metal) en el producto",
      severidad: 2,
      probabilidad: 1,
      medida: "BPM, control de envases y mantenimiento",
    },
  ],
  carnes: [
    ...RECEPCION,
    {
      etapa: "Picado y mezclado",
      tipo: "fisico",
      peligro: "Fragmentos de hueso o metal de la picadora",
      severidad: 2,
      probabilidad: 2,
      medida: "Revisión de cuchillas y placas al inicio y al final",
      respuestas: POSTERIOR,
    },
    {
      etapa: "Cocción",
      tipo: "biologico",
      peligro: "Supervivencia de patógenos (Salmonella, E. coli O157, Listeria) por cocción insuficiente",
      severidad: 3,
      probabilidad: 2,
      medida: "Cocción con temperatura en el centro del producto controlada",
      respuestas: PCC_P2,
      limite: "Temperatura mínima en el centro del producto definida y validada por el DT",
      monitoreo: "Temperatura en el centro de una pieza por tanda, registrada por QR",
      accion: "Seguir cocinando hasta llegar al límite o descartar; revisar el horno",
      verificacion: "Calibración del termómetro pinche y revisión semanal de registros",
    },
    {
      etapa: "Enfriamiento",
      tipo: "biologico",
      peligro: "Multiplicación de esporulados (Clostridium) por enfriamiento lento",
      severidad: 3,
      probabilidad: 2,
      medida: "Enfriamiento rápido con tiempo y temperatura controlados",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "Tiempo y temperatura de enfriamiento definidos por el DT",
      monitoreo: "Temperatura al inicio y al final del enfriamiento, registrada por QR",
      accion: "Retener el lote y evaluar con el DT",
      verificacion: "Revisión semanal de registros",
    },
    { ...ALMACENAMIENTO, etapa: "Cámara de producto terminado" },
  ],
  panificados: [
    ...RECEPCION,
    {
      etapa: "Pesado y amasado",
      tipo: "alergeno",
      peligro: "Contaminación cruzada con alérgenos (frutos secos, sésamo, huevo, leche)",
      severidad: 3,
      probabilidad: 2,
      medida: "Orden de producción, utensilios separados y limpieza en el cambio de línea",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "Línea limpia y verificada antes de cambiar a un producto sin el alérgeno",
      monitoreo: "Registro de cambio de línea con alérgenos por QR",
      accion: "Rotular el producto con el alérgeno o descartarlo; repetir la limpieza",
      verificacion: "Revisión de los registros de cambio de línea por el DT",
    },
    {
      etapa: "Horneado",
      tipo: "biologico",
      peligro: "Producto crudo en el centro",
      severidad: 2,
      probabilidad: 1,
      medida: "Tiempo y temperatura de horno estandarizados",
    },
    {
      etapa: "Enfriado y envasado",
      tipo: "biologico",
      peligro: "Recontaminación o moho por manipulación",
      severidad: 2,
      probabilidad: 2,
      medida: "BPM del personal y limpieza del área",
      respuestas: NO_PCC_P3,
    },
  ],
  pastas: [
    ...RECEPCION,
    {
      etapa: "Elaboración de rellenos",
      tipo: "biologico",
      peligro: "Supervivencia de patógenos en rellenos cocidos (carne, verdura, ricota)",
      severidad: 3,
      probabilidad: 2,
      medida: "Cocción del relleno con temperatura controlada",
      respuestas: PCC_P2,
      limite: "Temperatura mínima en el centro del relleno definida y validada por el DT",
      monitoreo: "Temperatura del relleno por tanda, registrada por QR",
      accion: "Seguir cocinando hasta llegar al límite o descartar",
      verificacion: "Calibración del termómetro y revisión de registros",
    },
    {
      etapa: "Laminado y armado",
      tipo: "alergeno",
      peligro: "Contaminación cruzada entre rellenos con distintos alérgenos",
      severidad: 3,
      probabilidad: 2,
      medida: "Orden de producción y limpieza en el cambio de relleno",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "Línea limpia y verificada antes de cambiar de relleno",
      monitoreo: "Registro de cambio de línea con alérgenos por QR",
      accion: "Rotular con el alérgeno o descartar; repetir la limpieza",
      verificacion: "Revisión de los registros de cambio de línea por el DT",
    },
    { ...ALMACENAMIENTO, etapa: "Cámara de producto terminado" },
  ],
};

export function plantillaHaccp(rubro: RubroHaccp): PeligroPlantilla[] {
  return PLANTILLAS[rubro];
}

// Servidor ------------------------------------------------------------------------------

export interface PccDePunto {
  codigo: string;
  etapa: string;
  peligro: string;
  limite: string | null;
}

/**
 * PCC activo vinculado a un punto de control, para que un desvío en ese punto se marque como
 * desvío de un PCC. Sin la migración 20261226 (o ante cualquier error) devuelve null.
 */
export async function pccDelPunto(db: SupabaseClient, plantId: string, checkpointId: string): Promise<PccDePunto | null> {
  try {
    const { data, error } = await db
      .from("haccp_peligros")
      .select("pcc_codigo, etapa, peligro, limite_critico")
      .eq("plant_id", plantId)
      .eq("checkpoint_id", checkpointId)
      .eq("es_pcc", true)
      .eq("activo", true)
      .limit(1);
    if (error || !data?.length) return null;
    const p = data[0];
    return { codigo: (p.pcc_codigo as string | null) || "PCC", etapa: p.etapa as string, peligro: p.peligro as string, limite: p.limite_critico as string | null };
  } catch {
    return null;
  }
}

/** Contenido canónico del plan para aprobar una versión (orden estable, sin fechas de edición). */
export function contenidoPlan(peligros: PeligroHaccp[]) {
  return peligros
    .filter((p) => p.activo)
    .sort((a, b) => a.orden - b.orden || a.etapa.localeCompare(b.etapa, "es") || a.peligro.localeCompare(b.peligro, "es"))
    .map((p) => ({
      id: p.id,
      producto: p.producto,
      etapa: p.etapa,
      orden: p.orden,
      tipo: p.tipo,
      peligro: p.peligro,
      severidad: p.severidad,
      probabilidad: p.probabilidad,
      medida_control: p.medida_control,
      p1: p.p1,
      p2: p.p2,
      p3: p.p3,
      p4: p.p4,
      es_pcc: p.es_pcc,
      pcc_codigo: p.pcc_codigo,
      limite_critico: p.limite_critico,
      checkpoint_id: p.checkpoint_id,
      monitoreo: p.monitoreo,
      accion_correctiva: p.accion_correctiva,
      verificacion: p.verificacion,
    }));
}

/** JSON con las claves ordenadas: Postgres (jsonb) no conserva el orden de las claves. */
export function textoEstable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(textoEstable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${textoEstable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** ¿El plan actual es igual al de la versión aprobada? Compara fila por fila, sin importar el orden. */
export function mismoPlan(actual: PeligroHaccp[], aprobado: unknown): boolean {
  if (!Array.isArray(aprobado)) return false;
  const clave = (filas: unknown[]) =>
    filas
      .map(textoEstable)
      .sort()
      .join("\n");
  return clave(contenidoPlan(actual)) === clave(aprobado);
}
