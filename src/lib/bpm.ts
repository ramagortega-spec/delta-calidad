// Registros BPM que se cargan desde un QR además de temperatura, POES y recepción:
// control de plagas, agua, calibración de termómetros, capacitaciones, cambio de línea por
// alérgenos y carnets de manipulador.
// Un solo lugar define los campos de cada uno (el formulario del operario se arma con esto) y
// qué es no conforme (lo decide el servidor con evaluarBpm, nunca el cliente).
// Sin imports de Node: lo usan tanto el servidor como las pantallas.

export const TIPOS_BPM = ["plagas", "agua", "calibracion", "capacitacion", "alergenos", "carnets"] as const;
export type TipoBpm = (typeof TIPOS_BPM)[number];

export function esBpm(tipo: unknown): tipo is TipoBpm {
  return typeof tipo === "string" && (TIPOS_BPM as readonly string[]).includes(tipo);
}

export type TipoCampo = "texto" | "largo" | "numero" | "opciones" | "sino" | "fecha";

export interface CampoBpm {
  key: string;
  label: string;
  tipo: TipoCampo;
  requerido?: boolean;
  opciones?: string[];
  ayuda?: string;
  unidad?: string;
  min?: number;
  max?: number;
  /** En un campo sí/no: la respuesta que es conforme. */
  okSi?: boolean;
}

/** Límites del punto de control (se guardan en min_temp / max_temp de checkpoints). */
export interface LimitesBpm {
  /** Qué se configura, para la pantalla de configuración. */
  etiqueta: string;
  unidad: string;
  /** Si es una tolerancia ±, solo se usa max_temp. */
  tolerancia?: boolean;
  minSugerido: number | null;
  maxSugerido: number | null;
  ayuda: string;
}

export interface DefBpm {
  tipo: TipoBpm;
  nombre: string;
  /** Prefijo del código del QR. */
  prefijo: string;
  descripcion: string;
  frecuenciaSugerida: "diaria" | "semanal" | "mensual";
  metaSugerida: number;
  /** Si es false, no tiene meta por período (se carga cuando corresponde). */
  conMeta: boolean;
  limites: LimitesBpm | null;
  campos: CampoBpm[];
  /** Capacitación: los asistentes firman con su PIN. */
  firmas?: boolean;
  /** Si un registro no conforme abre una CAPA. */
  abreCapa: boolean;
  nota?: string;
}

export const BPM: Record<TipoBpm, DefBpm> = {
  plagas: {
    tipo: "plagas",
    nombre: "Control de plagas",
    prefijo: "PLAGAS",
    descripcion: "Visita de la empresa de control de plagas o revisión interna de cebaderas y trampas.",
    frecuenciaSugerida: "mensual",
    metaSugerida: 1,
    conMeta: true,
    limites: null,
    abreCapa: true,
    campos: [
      { key: "empresa", label: "Empresa de control de plagas", tipo: "texto", requerido: true },
      { key: "certificado", label: "N.º de certificado o constancia", tipo: "texto" },
      {
        key: "visita",
        label: "Tipo de visita",
        tipo: "opciones",
        requerido: true,
        opciones: ["Servicio programado", "Refuerzo", "Revisión interna"],
      },
      { key: "estaciones", label: "Cebaderas y trampas revisadas", tipo: "numero", requerido: true, min: 0, max: 1000 },
      {
        key: "conActividad",
        label: "Con actividad (consumo o captura)",
        tipo: "numero",
        requerido: true,
        min: 0,
        max: 1000,
      },
      { key: "productos", label: "Productos aplicados", tipo: "texto", ayuda: "Nombre comercial y principio activo." },
      { key: "sinEvidencia", label: "¿Sin evidencia de plagas en las salas?", tipo: "sino", requerido: true, okSi: true },
      { key: "hallazgos", label: "Hallazgos y recomendaciones", tipo: "largo" },
    ],
  },
  agua: {
    tipo: "agua",
    nombre: "Control de agua",
    prefijo: "AGUA",
    descripcion: "Cloro libre en una canilla de la planta y aspecto del agua.",
    frecuenciaSugerida: "diaria",
    metaSugerida: 1,
    conMeta: true,
    limites: {
      etiqueta: "Cloro libre",
      unidad: "mg/L",
      minSugerido: 0.2,
      maxSugerido: null,
      ayuda: "Valor sugerido: mínimo 0,2 mg/L. Revisalo con el Director Técnico antes de usarlo.",
    },
    abreCapa: true,
    campos: [
      { key: "punto", label: "Punto de muestreo (canilla)", tipo: "texto", requerido: true },
      { key: "cloro", label: "Cloro libre", tipo: "numero", requerido: true, unidad: "mg/L", min: 0, max: 20 },
      { key: "aspecto", label: "¿Agua limpia, sin olor ni color?", tipo: "sino", requerido: true, okSi: true },
      {
        key: "laboratorio",
        label: "Análisis de laboratorio",
        tipo: "opciones",
        opciones: ["No corresponde hoy", "Muestra enviada", "Resultado conforme", "Resultado no conforme"],
      },
    ],
  },
  calibracion: {
    tipo: "calibracion",
    nombre: "Calibración de termómetros",
    prefijo: "CALIB",
    descripcion: "Verificación de un termómetro contra una referencia.",
    frecuenciaSugerida: "mensual",
    metaSugerida: 1,
    conMeta: true,
    limites: {
      etiqueta: "Tolerancia",
      unidad: "°C",
      tolerancia: true,
      minSugerido: null,
      maxSugerido: 1,
      ayuda: "Diferencia máxima aceptada entre el termómetro y la referencia (sugerido: ±1 °C).",
    },
    abreCapa: true,
    campos: [
      { key: "instrumento", label: "Termómetro (identificación)", tipo: "texto", requerido: true },
      {
        key: "metodo",
        label: "Método",
        tipo: "opciones",
        requerido: true,
        opciones: ["Agua con hielo (0 °C)", "Agua hirviendo", "Termómetro patrón"],
      },
      { key: "referencia", label: "Temperatura de referencia", tipo: "numero", requerido: true, unidad: "°C", min: -60, max: 150 },
      { key: "lectura", label: "Lo que marcó el termómetro", tipo: "numero", requerido: true, unidad: "°C", min: -60, max: 150 },
      { key: "accion", label: "Si no dio bien: qué se hizo", tipo: "texto", ayuda: "Ajuste, reemplazo o fuera de uso." },
    ],
  },
  capacitacion: {
    tipo: "capacitacion",
    nombre: "Capacitación",
    prefijo: "CAPACIT",
    descripcion: "Capacitación del personal, con lista de asistentes que firman con su PIN.",
    frecuenciaSugerida: "mensual",
    metaSugerida: 1,
    conMeta: true,
    limites: null,
    abreCapa: false,
    firmas: true,
    campos: [
      { key: "tema", label: "Tema", tipo: "texto", requerido: true },
      { key: "capacitador", label: "Quién la dio", tipo: "texto", requerido: true },
      { key: "minutos", label: "Duración", tipo: "numero", requerido: true, unidad: "min", min: 1, max: 600 },
      { key: "contenido", label: "Contenido", tipo: "largo" },
      {
        key: "evaluacion",
        label: "Evaluación",
        tipo: "opciones",
        opciones: ["Sin evaluación", "Aprobada", "A repetir"],
      },
    ],
  },
  alergenos: {
    tipo: "alergenos",
    nombre: "Cambio de línea (alérgenos)",
    prefijo: "ALERG",
    descripcion: "Limpieza y liberación de la línea al pasar de un producto con alérgenos a otro.",
    frecuenciaSugerida: "diaria",
    metaSugerida: 0,
    conMeta: false,
    limites: null,
    abreCapa: true,
    campos: [
      { key: "linea", label: "Línea o equipo", tipo: "texto", requerido: true },
      { key: "saliente", label: "Producto que sale", tipo: "texto", requerido: true },
      {
        key: "alergenos",
        label: "Alérgenos del producto que sale",
        tipo: "texto",
        requerido: true,
        ayuda: "Por ejemplo: gluten, huevo, leche.",
      },
      { key: "entrante", label: "Producto que entra", tipo: "texto", requerido: true },
      { key: "limpieza", label: "¿Se hizo la limpieza completa del cambio de línea?", tipo: "sino", requerido: true, okSi: true },
      { key: "inspeccion", label: "¿Inspección visual sin restos?", tipo: "sino", requerido: true, okSi: true },
      {
        key: "test",
        label: "Test rápido de alérgenos",
        tipo: "opciones",
        opciones: ["No se hizo", "Negativo", "Positivo"],
      },
      { key: "liberada", label: "¿Línea liberada para producir?", tipo: "sino", requerido: true, okSi: true },
    ],
  },
  carnets: {
    tipo: "carnets",
    nombre: "Carnets de manipulador",
    prefijo: "CARNET",
    descripcion: "Legajo de carnets de manipulador de alimentos del personal que lo tiene.",
    frecuenciaSugerida: "mensual",
    metaSugerida: 0,
    conMeta: false,
    limites: null,
    abreCapa: false,
    nota: "Cargá el carnet de quien lo tenga. No se guarda el DNI.",
    campos: [
      { key: "persona", label: "Nombre de la persona", tipo: "texto", requerido: true },
      { key: "numero", label: "N.º de carnet", tipo: "texto" },
      { key: "emision", label: "Fecha de emisión", tipo: "fecha" },
      { key: "emisor", label: "Municipio o entidad que lo emitió", tipo: "texto" },
    ],
  },
};

export type ValorBpm = string | number | boolean | null;
export type DatosBpm = Record<string, ValorBpm>;

export interface EvaluacionBpm {
  datos: DatosBpm;
  conforme: boolean;
  fallas: string[];
  resumen: string;
  severidad: "media" | "alta";
}

export class BpmError extends Error {}

const num = (v: number) => String(v).replace(".", ",");

/** Límites del punto de control, para mostrar. */
export function limitesBpmTexto(tipo: TipoBpm, min: number | null, max: number | null): string {
  const lim = BPM[tipo].limites;
  if (!lim) return "";
  if (lim.tolerancia) return `± ${num(max ?? lim.maxSugerido ?? 1)} ${lim.unidad}`;
  if (min !== null && max !== null) return `${num(min)} a ${num(max)} ${lim.unidad}`;
  if (min !== null) return `mínimo ${num(min)} ${lim.unidad}`;
  if (max !== null) return `máximo ${num(max)} ${lim.unidad}`;
  return "sin límites";
}

/** Normaliza lo que mandó el formulario según la definición del tipo. Lanza BpmError. */
export function normalizarBpm(tipo: TipoBpm, raw: unknown): DatosBpm {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const datos: DatosBpm = {};
  for (const c of BPM[tipo].campos) {
    const v = src[c.key];
    const vacio = v === undefined || v === null || (typeof v === "string" && v.trim() === "");
    if (vacio) {
      if (c.requerido) throw new BpmError(`Completá: ${c.label}.`);
      datos[c.key] = null;
      continue;
    }
    switch (c.tipo) {
      case "numero": {
        const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
        if (!Number.isFinite(n)) throw new BpmError(`Valor inválido en: ${c.label}.`);
        if ((c.min !== undefined && n < c.min) || (c.max !== undefined && n > c.max)) {
          throw new BpmError(`Valor fuera de lo posible en: ${c.label}.`);
        }
        datos[c.key] = n;
        break;
      }
      case "sino":
        if (typeof v !== "boolean") throw new BpmError(`Respondé: ${c.label}`);
        datos[c.key] = v;
        break;
      case "opciones": {
        const s = String(v);
        if (!c.opciones?.includes(s)) throw new BpmError(`Elegí una opción en: ${c.label}.`);
        datos[c.key] = s;
        break;
      }
      case "fecha": {
        const s = String(v).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) {
          throw new BpmError(`Fecha inválida en: ${c.label}.`);
        }
        datos[c.key] = s;
        break;
      }
      default:
        datos[c.key] = String(v).trim().slice(0, c.tipo === "largo" ? 2000 : 200);
    }
  }
  return datos;
}

/**
 * Valida y evalúa un registro BPM con los límites del punto de control.
 * Lo no conforme lo decide esta función, no el formulario.
 */
export function evaluarBpm(
  tipo: TipoBpm,
  raw: unknown,
  cp: { min_temp: number | null; max_temp: number | null }
): EvaluacionBpm {
  const d = normalizarBpm(tipo, raw);
  const def = BPM[tipo];
  const fallas: string[] = [];
  let severidad: "media" | "alta" = "media";
  for (const c of def.campos) {
    if (c.tipo === "sino" && c.okSi !== undefined && d[c.key] !== null && d[c.key] !== c.okSi) {
      fallas.push(c.label.replace(/^¿|\?$/g, "") + `: ${d[c.key] ? "sí" : "no"}`);
    }
  }
  let resumen = "";
  switch (tipo) {
    case "plagas": {
      const est = d.estaciones as number;
      const act = d.conActividad as number;
      if (act > est) throw new BpmError("Las estaciones con actividad no pueden ser más que las revisadas.");
      if (act > 0) fallas.push(`${act} de ${est} estaciones con actividad`);
      if (d.sinEvidencia === false) severidad = "alta";
      resumen = `${d.visita} de ${d.empresa}: ${est} estaciones revisadas, ${act} con actividad`;
      break;
    }
    case "agua": {
      const cloro = d.cloro as number;
      const min = cp.min_temp ?? def.limites!.minSugerido;
      const max = cp.max_temp;
      if ((min !== null && cloro < min) || (max !== null && cloro > max)) {
        fallas.push(`cloro libre ${num(cloro)} mg/L (${limitesBpmTexto("agua", min, max)})`);
        severidad = "alta";
      }
      if (d.laboratorio === "Resultado no conforme") {
        fallas.push("análisis de laboratorio no conforme");
        severidad = "alta";
      }
      if (d.aspecto === false) severidad = "alta";
      resumen = `Cloro libre ${num(cloro)} mg/L en ${d.punto}`;
      break;
    }
    case "calibracion": {
      const tol = cp.max_temp ?? def.limites!.maxSugerido ?? 1;
      const dif = Math.round(((d.lectura as number) - (d.referencia as number)) * 100) / 100;
      if (Math.abs(dif) > tol) {
        fallas.push(`diferencia de ${num(dif)} °C (tolerancia ± ${num(tol)} °C)`);
      }
      resumen = `${d.instrumento}: marcó ${num(d.lectura as number)} °C contra ${num(d.referencia as number)} °C (${d.metodo})`;
      break;
    }
    case "capacitacion": {
      if (d.evaluacion === "A repetir") fallas.push("evaluación a repetir");
      resumen = `${d.tema}, a cargo de ${d.capacitador} (${d.minutos} min)`;
      break;
    }
    case "alergenos": {
      if (d.test === "Positivo") fallas.push("test rápido de alérgenos positivo");
      if (fallas.length) severidad = "alta";
      resumen = `${d.linea}: de ${d.saliente} (${d.alergenos}) a ${d.entrante}`;
      break;
    }
    case "carnets": {
      resumen = `Carnet de ${d.persona}${d.numero ? ` N.º ${d.numero}` : ""}`;
      break;
    }
  }
  return { datos: d, conforme: fallas.length === 0, fallas, resumen, severidad };
}

/** Texto de un valor guardado, para tablas e informes. */
export function valorBpmTexto(c: CampoBpm, v: ValorBpm | undefined): string {
  if (v === null || v === undefined || v === "") return "—";
  if (c.tipo === "sino") return v ? "Sí" : "No";
  if (c.tipo === "numero") return `${num(v as number)}${c.unidad ? ` ${c.unidad}` : ""}`;
  return String(v);
}
