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
    texto: "¿Esta etapa está hecha para eliminar el peligro / bajarlo a un nivel aceptable?",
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

export type RubroHaccp =
  | "lacteos"
  | "carnes"
  | "panificados"
  | "pastas"
  | "viandas"
  | "helados"
  | "conservas"
  | "secos"
  | "vegetales"
  | "jugos"
  | "chacinados_secos"
  | "reposteria";

export const RUBROS_HACCP: { id: RubroHaccp; nombre: string }[] = [
  { id: "lacteos", nombre: "Lácteos (quesos y leches)" },
  { id: "carnes", nombre: "Cárnicos cocidos" },
  { id: "chacinados_secos", nombre: "Chacinados secos (salames, bondiolas)" },
  { id: "panificados", nombre: "Panificados" },
  { id: "reposteria", nombre: "Repostería y pastelería con crema" },
  { id: "pastas", nombre: "Pastas frescas" },
  { id: "viandas", nombre: "Viandas, catering y comidas listas" },
  { id: "helados", nombre: "Helados artesanales" },
  { id: "conservas", nombre: "Conservas y dulces en frasco" },
  { id: "secos", nombre: "Fraccionado de secos (harinas, legumbres, especias)" },
  { id: "vegetales", nombre: "Vegetales listos para consumir (IV gama)" },
  { id: "jugos", nombre: "Jugos y bebidas" },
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
  viandas: [
    ...RECEPCION,
    { ...ALMACENAMIENTO, etapa: "Almacenamiento de materias primas refrigeradas" },
    {
      etapa: "Cocción",
      tipo: "biologico",
      peligro: "Supervivencia de patógenos (Salmonella, Listeria, E. coli) por cocción insuficiente",
      severidad: 3,
      probabilidad: 2,
      medida: "Cocción con temperatura en el centro del producto controlada",
      respuestas: PCC_P2,
      limite: "75 °C o más en el centro del producto, o la combinación validada por el DT",
      monitoreo: "Temperatura en el centro de una porción por tanda, registrada por QR",
      accion: "Seguir cocinando hasta llegar al límite o descartar",
      verificacion: "Calibración del termómetro pinche y revisión semanal de registros",
    },
    {
      etapa: "Enfriamiento rápido",
      tipo: "biologico",
      peligro: "Multiplicación de Clostridium perfringens y Bacillus cereus por enfriamiento lento",
      severidad: 3,
      probabilidad: 2,
      medida: "Abatidor o enfriamiento en porciones chicas con tiempo controlado",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "De 60 °C a menos de 10 °C en 2 horas o menos (o lo validado por el DT)",
      monitoreo: "Temperatura y hora al entrar y salir del abatidor, registradas por QR",
      accion: "Retener las porciones y evaluar con el DT; descartar si no se puede justificar",
      verificacion: "Revisión semanal de registros y del funcionamiento del abatidor",
    },
    {
      etapa: "Porcionado y armado",
      tipo: "biologico",
      peligro: "Recontaminación por manipulación (Staphylococcus aureus, Listeria)",
      severidad: 2,
      probabilidad: 2,
      medida: "BPM del personal, guantes y utensilios limpios, sala refrigerada",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Porcionado y armado",
      tipo: "alergeno",
      peligro: "Alérgeno no declarado por cambio de receta o contacto cruzado",
      severidad: 3,
      probabilidad: 2,
      medida: "Rótulo por receta, orden de armado y limpieza entre preparaciones",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Distribución",
      tipo: "biologico",
      peligro: "Multiplicación de bacterias por corte de frío en el reparto",
      severidad: 3,
      probabilidad: 2,
      medida: "Transporte refrigerado o conservadoras con control de temperatura al despachar",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "Producto a 5 °C o menos al despachar y al entregar",
      monitoreo: "Temperatura de una vianda por envío, registrada por QR",
      accion: "No entregar la partida y avisar al cliente; revisar la cadena de frío",
      verificacion: "Revisión semanal de registros de despacho",
    },
  ],
  helados: [
    ...RECEPCION,
    {
      etapa: "Pasteurización de la mezcla",
      tipo: "biologico",
      peligro: "Supervivencia de patógenos (Listeria, Salmonella) en la mezcla con leche o huevo",
      severidad: 3,
      probabilidad: 2,
      medida: "Pasteurización con tiempo y temperatura validados",
      respuestas: PCC_P2,
      limite: "85 °C durante 15 s, 65 °C durante 30 min, o lo validado para el equipo",
      monitoreo: "Temperatura y tiempo de cada tanda en la pasteurizadora, registrados por QR",
      accion: "Repasteurizar la mezcla o descartarla; revisar el equipo",
      verificacion: "Calibración del termómetro y análisis microbiológico periódico",
    },
    {
      etapa: "Maduración",
      tipo: "biologico",
      peligro: "Multiplicación de bacterias si la mezcla no se enfría rápido",
      severidad: 3,
      probabilidad: 1,
      medida: "Enfriamiento a menos de 5 °C y maduración en frío",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Agregado de salsas y trozos",
      tipo: "alergeno",
      peligro: "Contacto cruzado con frutos secos, maní, huevo o gluten",
      severidad: 3,
      probabilidad: 2,
      medida: "Utensilios separados por sabor y limpieza de la máquina entre sabores con alérgenos",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Almacenamiento y exhibición",
      tipo: "biologico",
      peligro: "Descongelado y recongelado del producto",
      severidad: 2,
      probabilidad: 2,
      medida: "Freezer a -18 °C o menos y exhibidora controlada",
      respuestas: NO_PCC_P3,
    },
  ],
  conservas: [
    ...RECEPCION,
    {
      etapa: "Acidificación",
      tipo: "biologico",
      peligro: "Desarrollo de Clostridium botulinum en conservas poco ácidas",
      severidad: 3,
      probabilidad: 2,
      medida: "Formulación con pH controlado",
      respuestas: PCC_P2,
      limite: "pH 4,5 o menos en el producto antes de envasar",
      monitoreo: "pH de cada tanda con peachímetro calibrado, registrado por QR",
      accion: "Corregir la acidez y volver a medir, o reprocesar como conserva poco ácida",
      verificacion: "Calibración diaria del peachímetro con buffer y revisión de registros",
    },
    {
      etapa: "Tratamiento térmico de los frascos",
      tipo: "biologico",
      peligro: "Supervivencia de mohos, levaduras o esporas por tratamiento insuficiente",
      severidad: 3,
      probabilidad: 2,
      medida: "Baño o autoclave con tiempo y temperatura validados por tamaño de frasco",
      respuestas: PCC_P2,
      limite: "Tiempo y temperatura validados para cada tamaño de frasco",
      monitoreo: "Hora de inicio y fin y temperatura del baño en cada tanda, registradas por QR",
      accion: "Reprocesar la tanda o descartar",
      verificacion: "Prueba de incubación de muestras y revisión de registros",
    },
    {
      etapa: "Cierre del envase",
      tipo: "biologico",
      peligro: "Recontaminación por cierre defectuoso",
      severidad: 3,
      probabilidad: 1,
      medida: "Control visual de tapas y vacío",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Envasado",
      tipo: "fisico",
      peligro: "Fragmentos de vidrio por rotura de frascos",
      severidad: 3,
      probabilidad: 1,
      medida: "Política de vidrio: registro de roturas y limpieza de la zona",
      respuestas: NO_PCC_P3,
    },
  ],
  secos: [
    ...RECEPCION,
    {
      etapa: "Recepción de materias primas",
      tipo: "quimico",
      peligro: "Micotoxinas (aflatoxinas) en granos, frutos secos o especias",
      severidad: 3,
      probabilidad: 1,
      medida: "COA del proveedor con micotoxinas y control de humedad",
    },
    {
      etapa: "Almacenamiento",
      tipo: "fisico",
      peligro: "Insectos de granos y roedores",
      severidad: 2,
      probabilidad: 2,
      medida: "Control de plagas, rotación y depósito seco y ventilado",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Tamizado",
      tipo: "fisico",
      peligro: "Cuerpos extraños (piedras, hilos, insectos)",
      severidad: 2,
      probabilidad: 2,
      medida: "Tamiz con malla definida, revisada al inicio y al final del turno",
      respuestas: { p1: true, p2: true, p3: null, p4: null },
      limite: "Malla entera y sin roturas",
      monitoreo: "Revisión visual de la malla en cada turno, registrada por QR",
      accion: "Retener lo tamizado desde la última revisión buena y volver a tamizar",
      verificacion: "Revisión semanal de registros",
    },
    {
      etapa: "Fraccionado y envasado",
      tipo: "alergeno",
      peligro: "Contacto cruzado entre productos con y sin gluten, maní o sésamo",
      severidad: 3,
      probabilidad: 2,
      medida: "Orden de fraccionado, limpieza en el cambio y equipos separados si se rotula sin TACC",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "Línea limpia y verificada antes de cambiar a un producto sin el alérgeno",
      monitoreo: "Registro del cambio de producto por QR",
      accion: "Rotular con el alérgeno o descartar; repetir la limpieza",
      verificacion: "Análisis de gluten periódico en productos sin TACC",
    },
    {
      etapa: "Fraccionado y envasado",
      tipo: "fisico",
      peligro: "Metal de la máquina fraccionadora",
      severidad: 2,
      probabilidad: 1,
      medida: "Mantenimiento preventivo e imán o detector de metales",
      respuestas: NO_PCC_P3,
    },
  ],
  vegetales: [
    ...RECEPCION,
    {
      etapa: "Lavado y selección",
      tipo: "fisico",
      peligro: "Tierra, piedras o insectos",
      severidad: 1,
      probabilidad: 2,
      medida: "Lavado por inmersión y selección visual",
    },
    {
      etapa: "Desinfección",
      tipo: "biologico",
      peligro: "Patógenos (E. coli, Salmonella, Listeria) que llegan del campo",
      severidad: 3,
      probabilidad: 2,
      medida: "Inmersión en agua clorada con concentración y tiempo controlados",
      respuestas: PCC_P2,
      limite: "Cloro libre y tiempo de contacto definidos por el DT (por ejemplo, 100 a 200 ppm durante 2 min)",
      monitoreo: "Cloro libre de la pileta con tiras o kit, cada hora, registrado por QR",
      accion: "Corregir el cloro y repetir la desinfección de lo procesado desde el último control bueno",
      verificacion: "Análisis microbiológico periódico de producto terminado",
    },
    {
      etapa: "Desinfección",
      tipo: "quimico",
      peligro: "Restos de desinfectante en el producto",
      severidad: 2,
      probabilidad: 1,
      medida: "Enjuague con agua potable y dosificación controlada",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Envasado y frío",
      tipo: "biologico",
      peligro: "Multiplicación de Listeria por temperatura alta",
      severidad: 3,
      probabilidad: 2,
      medida: "Sala y cámara a 5 °C o menos",
      respuestas: NO_PCC_P3,
    },
  ],
  jugos: [
    ...RECEPCION,
    {
      etapa: "Agua de proceso",
      tipo: "biologico",
      peligro: "Agua no potable",
      severidad: 3,
      probabilidad: 1,
      medida: "Análisis de agua vigente y control de cloro",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Lavado de la fruta",
      tipo: "biologico",
      peligro: "Patógenos en la cáscara que pasan al jugo",
      severidad: 3,
      probabilidad: 2,
      medida: "Lavado y desinfección de la fruta",
      respuestas: POSTERIOR,
    },
    {
      etapa: "Pasteurización",
      tipo: "biologico",
      peligro: "Supervivencia de E. coli O157 y Salmonella",
      severidad: 3,
      probabilidad: 2,
      medida: "Pasteurización con tiempo y temperatura validados",
      respuestas: PCC_P2,
      limite: "Temperatura y tiempo validados para el producto y el equipo",
      monitoreo: "Temperatura de salida del pasteurizador en cada tanda, registrada por QR",
      accion: "Repasteurizar o descartar; revisar el equipo",
      verificacion: "Calibración del termómetro y análisis microbiológico periódico",
    },
    {
      etapa: "Envasado",
      tipo: "fisico",
      peligro: "Vidrio o partículas en la botella",
      severidad: 3,
      probabilidad: 1,
      medida: "Inspección de envases y enjuague antes de llenar",
      respuestas: NO_PCC_P3,
    },
  ],
  chacinados_secos: [
    ...RECEPCION,
    {
      etapa: "Picado y embutido",
      tipo: "fisico",
      peligro: "Fragmentos de hueso o metal",
      severidad: 2,
      probabilidad: 2,
      medida: "Revisión de cuchillas y placas al inicio y al final",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Agregado de curas",
      tipo: "quimico",
      peligro: "Exceso de nitritos o nitratos",
      severidad: 3,
      probabilidad: 1,
      medida: "Pesada de la sal de cura con balanza calibrada y por receta",
      respuestas: PCC_P2,
      limite: "Dosis máxima de nitrito según el Código Alimentario y la receta aprobada",
      monitoreo: "Pesada de la sal de cura por tanda, registrada por QR",
      accion: "Retener la tanda y evaluar con el DT",
      verificacion: "Calibración de la balanza y análisis de nitritos periódico",
    },
    {
      etapa: "Fermentación y secado",
      tipo: "biologico",
      peligro: "Supervivencia de patógenos (Salmonella, E. coli, Listeria) por secado insuficiente",
      severidad: 3,
      probabilidad: 2,
      medida: "Secadero con temperatura y humedad controladas hasta la pérdida de peso o la actividad de agua definidas",
      respuestas: PCC_P2,
      limite: "Pérdida de peso o actividad de agua definidas por el DT para cada producto",
      monitoreo: "Peso de piezas testigo y condiciones del secadero, registrados por QR",
      accion: "Prolongar el secado y volver a medir; no liberar el lote",
      verificacion: "Análisis de actividad de agua o pH periódico",
    },
    {
      etapa: "Feteado y envasado",
      tipo: "biologico",
      peligro: "Listeria por contaminación en la feteadora",
      severidad: 3,
      probabilidad: 2,
      medida: "Limpieza y desinfección de la feteadora y sala refrigerada",
      respuestas: NO_PCC_P3,
    },
  ],
  reposteria: [
    ...RECEPCION,
    {
      etapa: "Elaboración de cremas y rellenos",
      tipo: "biologico",
      peligro: "Salmonella por huevo crudo o crema mal cocida",
      severidad: 3,
      probabilidad: 2,
      medida: "Huevo pasteurizado o cocción de la crema con temperatura controlada",
      respuestas: PCC_P2,
      limite: "Crema pastelera a 85 °C o más, o huevo pasteurizado",
      monitoreo: "Temperatura de la crema por tanda, registrada por QR",
      accion: "Seguir cocinando hasta llegar al límite o descartar",
      verificacion: "Calibración del termómetro y revisión de registros",
    },
    {
      etapa: "Armado y decoración",
      tipo: "biologico",
      peligro: "Staphylococcus aureus por manipulación",
      severidad: 2,
      probabilidad: 2,
      medida: "BPM, mangas descartables y sala fresca",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Armado y decoración",
      tipo: "alergeno",
      peligro: "Frutos secos, maní o gluten no declarados",
      severidad: 3,
      probabilidad: 2,
      medida: "Rótulo por receta y utensilios separados",
      respuestas: NO_PCC_P3,
    },
    {
      etapa: "Exhibición refrigerada",
      tipo: "biologico",
      peligro: "Multiplicación de bacterias en productos con crema",
      severidad: 3,
      probabilidad: 2,
      medida: "Heladera exhibidora a 5 °C o menos con registro",
      respuestas: { p1: true, p2: false, p3: true, p4: false },
      limite: "5 °C o menos",
      monitoreo: "Temperatura de la exhibidora dos veces por día, registrada por QR",
      accion: "Evaluar el producto con el DT y descartar si estuvo fuera de rango más de 2 horas",
      verificacion: "Revisión semanal de registros y calibración del termómetro",
    },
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
