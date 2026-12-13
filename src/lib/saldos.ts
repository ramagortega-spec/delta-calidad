// Saldo y vencimiento por lote, sin stock general ni compras: con lo que ya se carga (lo
// producido en cada lote, lo despachado, lo recibido y lo usado en producción) más las bajas
// (descarte, merma o cierre) la app calcula cuánto queda de cada lote y avisa los que vencen
// con saldo. Las cantidades se cargan como texto libre ("120 kg", "1.500 u", "30 cajas"), así que
// el saldo solo se calcula cuando las cantidades se pueden leer y están en la misma unidad; si no,
// el lote queda "sin dato" y se avisa por vencimiento igual. Lo usan el navegador y el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface Cantidad {
  valor: number;
  unidad: string;
}

const UNIDADES: Record<string, { unidad: string; factor: number }> = {
  kg: { unidad: "kg", factor: 1 },
  kgs: { unidad: "kg", factor: 1 },
  kilo: { unidad: "kg", factor: 1 },
  kilos: { unidad: "kg", factor: 1 },
  kilogramo: { unidad: "kg", factor: 1 },
  kilogramos: { unidad: "kg", factor: 1 },
  g: { unidad: "kg", factor: 0.001 },
  gr: { unidad: "kg", factor: 0.001 },
  grs: { unidad: "kg", factor: 0.001 },
  gramo: { unidad: "kg", factor: 0.001 },
  gramos: { unidad: "kg", factor: 0.001 },
  t: { unidad: "kg", factor: 1000 },
  tn: { unidad: "kg", factor: 1000 },
  ton: { unidad: "kg", factor: 1000 },
  tonelada: { unidad: "kg", factor: 1000 },
  toneladas: { unidad: "kg", factor: 1000 },
  l: { unidad: "l", factor: 1 },
  lt: { unidad: "l", factor: 1 },
  lts: { unidad: "l", factor: 1 },
  litro: { unidad: "l", factor: 1 },
  litros: { unidad: "l", factor: 1 },
  ml: { unidad: "l", factor: 0.001 },
  cc: { unidad: "l", factor: 0.001 },
  u: { unidad: "u", factor: 1 },
  un: { unidad: "u", factor: 1 },
  uni: { unidad: "u", factor: 1 },
  unid: { unidad: "u", factor: 1 },
  unids: { unidad: "u", factor: 1 },
  unidad: { unidad: "u", factor: 1 },
  unidades: { unidad: "u", factor: 1 },
};

/** Lee un número escrito a la argentina: "1.500" es mil quinientos, "2,5" es dos y medio. */
function leerNumero(s: string): number | null {
  let t = s.trim();
  if (!/^\d[\d.,]*$/.test(t)) return null;
  if (t.includes(",")) {
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, "");
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** "120 kg", "1.500 u", "2,5 l", "30 cajas", "500" → valor y unidad normalizada. null si no se entiende. */
export function parseCantidad(texto: string | null | undefined): Cantidad | null {
  if (!texto) return null;
  const m = texto
    .trim()
    .toLowerCase()
    .match(/^(\d[\d.,]*)\s*([a-záéíóúñ.]*)\s*$/);
  if (!m) return null;
  const valor = leerNumero(m[1]);
  if (valor === null) return null;
  const palabra = m[2].replace(/\.$/, "");
  const conocida = UNIDADES[palabra];
  if (conocida) return { valor: valor * conocida.factor, unidad: conocida.unidad };
  if (palabra === "") return { valor, unidad: "u" };
  // Envases y otras unidades propias de la planta: "cajas" y "caja", "bidones" y "bidón" cuentan igual.
  const base = palabra.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const singular =
    base.length > 4 && /(on|or|al|el|il|ar|ur)es$/.test(base) ? base.slice(0, -2) : base.length > 3 && base.endsWith("s") ? base.slice(0, -1) : base;
  return { valor, unidad: singular };
}

export function formatCantidad(valor: number, unidad: string): string {
  const n = Math.round(valor * 1000) / 1000;
  const texto = n.toLocaleString("es-AR", { maximumFractionDigits: 3 });
  return unidad === "u" ? `${texto} u` : `${texto} ${unidad}`;
}

export type EstadoSaldo = "con_saldo" | "agotado" | "sin_dato" | "cerrado";
export type EstadoVencimiento = "vencido" | "por_vencer" | "ok" | "sin_fecha";

export const DIAS_POR_VENCER = 7;

export const ESTADO_SALDO_LABEL: Record<EstadoSaldo, string> = {
  con_saldo: "Con saldo",
  agotado: "Agotado",
  sin_dato: "Sin dato",
  cerrado: "Cerrado",
};

export interface Movimiento {
  fecha: string;
  tipo: "despacho" | "uso" | "descarte" | "merma" | "cierre";
  detalle: string;
  cantidad: string | null;
}

export interface FilaSaldo {
  /** id del lote producido o de la recepción. */
  id: string;
  origen: "lote" | "insumo";
  producto: string;
  codigo: string | null;
  proveedor: string | null;
  fecha: string;
  vencimiento: string | null;
  inicial: string | null;
  saldo: number | null;
  unidad: string | null;
  estado: EstadoSaldo;
  /** Por qué no se pudo calcular el saldo. */
  motivo: string | null;
  venc: EstadoVencimiento;
  diasParaVencer: number | null;
  /** Vence o venció y todavía puede quedar algo en la planta. */
  alerta: boolean;
  movimientos: Movimiento[];
}

export interface BajaLote {
  id: string;
  lote_id: string | null;
  reception_log_id: string | null;
  tipo: "descarte" | "merma" | "cierre";
  cantidad: string | null;
  motivo: string;
  fecha: string;
  creado_por_nombre: string;
  anulado_at: string | null;
}

const MS_DIA = 86400_000;

function diasHasta(fecha: string, hoy: string): number {
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / MS_DIA);
}

/** Calcula saldo y estado a partir de la cantidad inicial y de las salidas (despachos, usos y bajas). */
export function calcular(
  inicial: string | null,
  salidas: Movimiento[],
  vencimiento: string | null,
  hoy: string
): Pick<FilaSaldo, "saldo" | "unidad" | "estado" | "motivo" | "venc" | "diasParaVencer" | "alerta"> {
  const cerrado = salidas.some((s) => s.tipo === "cierre");
  let saldo: number | null = null;
  let unidad: string | null = null;
  let motivo: string | null = null;
  const base = parseCantidad(inicial);
  if (!base) {
    motivo = inicial ? `No se entiende la cantidad "${inicial}"` : "El lote no tiene cantidad cargada";
  } else {
    let total = base.valor;
    for (const s of salidas) {
      if (s.tipo === "cierre") continue;
      const c = parseCantidad(s.cantidad);
      if (!c) {
        motivo = s.cantidad ? `No se entiende la cantidad "${s.cantidad}" de un ${s.tipo}` : `Hay un ${s.tipo} sin cantidad`;
        break;
      }
      if (c.unidad !== base.unidad) {
        motivo = `Hay salidas en otra unidad (${c.unidad} y ${base.unidad})`;
        break;
      }
      total -= c.valor;
    }
    if (!motivo) {
      saldo = Math.max(0, Math.round(total * 1000) / 1000);
      unidad = base.unidad;
    }
  }
  const estado: EstadoSaldo = cerrado ? "cerrado" : saldo === null ? "sin_dato" : saldo <= 0.0005 ? "agotado" : "con_saldo";
  const dias = vencimiento ? diasHasta(vencimiento, hoy) : null;
  const venc: EstadoVencimiento = dias === null ? "sin_fecha" : dias < 0 ? "vencido" : dias <= DIAS_POR_VENCER ? "por_vencer" : "ok";
  const alerta = (estado === "con_saldo" || estado === "sin_dato") && (venc === "vencido" || venc === "por_vencer");
  return { saldo, unidad, estado, motivo: estado === "sin_dato" ? motivo : null, venc, diasParaVencer: dias, alerta };
}

export interface ResultadoSaldos {
  filas: FilaSaldo[];
  /** Falta la migración 20261227: no hay bajas, el resto se calcula igual. */
  sinBajas: boolean;
  /** Falta la migración de lotes (20261217). */
  sinLotes: boolean;
}

/** Fecha de hoy en Argentina (YYYY-MM-DD). */
export function hoyAR(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
}

/**
 * Saldos de los lotes producidos y de los insumos recibidos del último año de una planta.
 * Funciona con el cliente del navegador (lee con RLS) o con el del servidor.
 */
export async function cargarSaldos(db: SupabaseClient, plantId: string, hoy = hoyAR()): Promise<ResultadoSaldos> {
  const desde = new Date(Date.now() - 365 * MS_DIA).toISOString();
  const [lotes, insumos, despachos, recepciones, bajas] = await Promise.all([
    db.from("lotes_produccion").select("id, codigo, producto, fecha_elaboracion, vencimiento, cantidad, created_at").eq("plant_id", plantId).is("anulado_at", null).gte("created_at", desde).order("created_at", { ascending: false }).limit(2000),
    db.from("lote_insumos").select("lote_id, reception_log_id, cantidad, created_at").eq("plant_id", plantId).not("reception_log_id", "is", null).gte("created_at", desde).limit(10000),
    db.from("despachos").select("lote_id, cliente, fecha, cantidad").eq("plant_id", plantId).is("anulado_at", null).gte("created_at", desde).limit(10000),
    db.from("reception_logs").select("id, product, supplier, lot, expiry_date, quantity, recorded_at").eq("plant_id", plantId).eq("accepted", true).gte("recorded_at", desde).order("recorded_at", { ascending: false }).limit(3000),
    db.from("lote_bajas").select("id, lote_id, reception_log_id, tipo, cantidad, motivo, fecha, creado_por_nombre, anulado_at").eq("plant_id", plantId).is("anulado_at", null).limit(10000),
  ]);
  const sinLotes = !!lotes.error;
  const sinBajas = !!bajas.error;
  const listaBajas = (bajas.data ?? []) as BajaLote[];
  const lotesVivos = new Map(((lotes.data ?? []) as { id: string; codigo: string }[]).map((l) => [l.id, l.codigo]));
  const bajaMov = (b: BajaLote): Movimiento => ({ fecha: b.fecha, tipo: b.tipo, detalle: `${b.motivo} (${b.creado_por_nombre})`, cantidad: b.cantidad });

  const filas: FilaSaldo[] = [];
  type Lote = { id: string; codigo: string; producto: string; fecha_elaboracion: string; vencimiento: string | null; cantidad: string | null };
  for (const l of (lotes.data ?? []) as Lote[]) {
    const movs: Movimiento[] = [
      ...((despachos.data ?? []) as { lote_id: string; cliente: string; fecha: string; cantidad: string | null }[])
        .filter((d) => d.lote_id === l.id)
        .map((d) => ({ fecha: d.fecha, tipo: "despacho" as const, detalle: d.cliente, cantidad: d.cantidad })),
      ...listaBajas.filter((b) => b.lote_id === l.id).map(bajaMov),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha));
    filas.push({
      id: l.id,
      origen: "lote",
      producto: l.producto,
      codigo: l.codigo,
      proveedor: null,
      fecha: l.fecha_elaboracion,
      vencimiento: l.vencimiento,
      inicial: l.cantidad,
      movimientos: movs,
      ...calcular(l.cantidad, movs, l.vencimiento, hoy),
    });
  }

  type Recepcion = { id: string; product: string; supplier: string; lot: string | null; expiry_date: string | null; quantity: string | null; recorded_at: string };
  const usos = (insumos.data ?? []) as { lote_id: string; reception_log_id: string; cantidad: string | null; created_at: string }[];
  for (const r of (recepciones.data ?? []) as Recepcion[]) {
    const movs: Movimiento[] = [
      // Un uso en un lote que después se anuló no cuenta (el lote no existió).
      ...usos
        .filter((u) => u.reception_log_id === r.id && (sinLotes || lotesVivos.has(u.lote_id)))
        .map((u) => ({ fecha: u.created_at.slice(0, 10), tipo: "uso" as const, detalle: `Lote ${lotesVivos.get(u.lote_id) ?? ""}`.trim(), cantidad: u.cantidad })),
      ...listaBajas.filter((b) => b.reception_log_id === r.id).map(bajaMov),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha));
    filas.push({
      id: r.id,
      origen: "insumo",
      producto: r.product,
      codigo: r.lot,
      proveedor: r.supplier,
      fecha: r.recorded_at.slice(0, 10),
      vencimiento: r.expiry_date,
      inicial: r.quantity,
      movimientos: movs,
      ...calcular(r.quantity, movs, r.expiry_date, hoy),
    });
  }

  const peso = (f: FilaSaldo) => (f.alerta ? (f.venc === "vencido" ? 0 : 1) : f.estado === "con_saldo" ? 2 : f.estado === "sin_dato" ? 3 : 4);
  filas.sort((a, b) => peso(a) - peso(b) || (a.vencimiento ?? "9999").localeCompare(b.vencimiento ?? "9999") || b.fecha.localeCompare(a.fecha));
  return { filas, sinBajas, sinLotes };
}
