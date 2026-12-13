// Trazabilidad: de la materia prima (recepción) al lote producido y de ahí a cada cliente.
// rastrear() arma el alcance de un retiro a partir de un lote de insumo o de un lote producido.
// Solo servidor (usa el cliente con service role que le pasen, ya filtrando por planta).
import type { SupabaseClient } from "@supabase/supabase-js";

export interface LoteProduccion {
  id: string;
  plant_id: string;
  codigo: string;
  producto: string;
  fecha_elaboracion: string;
  vencimiento: string | null;
  cantidad: string | null;
  notas: string | null;
  creado_por_nombre: string;
  created_at: string;
  anulado_at: string | null;
  anulado_motivo: string | null;
  anulado_por_nombre: string | null;
}

export interface LoteInsumo {
  id: string;
  lote_id: string;
  reception_log_id: string | null;
  insumo_producto: string | null;
  insumo_proveedor: string | null;
  insumo_lote: string | null;
  cantidad: string | null;
}

export interface Despacho {
  id: string;
  lote_id: string;
  cliente: string;
  cliente_contacto: string | null;
  fecha: string;
  cantidad: string | null;
  remito: string | null;
  creado_por_nombre: string;
  created_at: string;
  anulado_at: string | null;
  anulado_motivo: string | null;
}

export interface InsumoTrazado {
  producto: string;
  proveedor: string | null;
  lote: string | null;
  recepcion: string | null; // fecha de recepción (ISO), si vino de Grapalia
  receptionLogId: string | null;
  cantidad: string | null;
}

export interface LoteTrazado {
  id: string;
  codigo: string;
  producto: string;
  fechaElaboracion: string;
  vencimiento: string | null;
  cantidad: string | null;
  insumos: InsumoTrazado[];
  despachos: { cliente: string; contacto: string | null; fecha: string; cantidad: string | null; remito: string | null }[];
}

export interface ResultadoRetiro {
  criterio: Criterio;
  insumosCoincidentes: InsumoTrazado[];
  lotes: LoteTrazado[];
  clientes: { cliente: string; contacto: string | null; lotes: string[]; despachos: number }[];
}

export type Criterio =
  | { tipo: "insumo"; lote: string; producto?: string; proveedor?: string }
  | { tipo: "lote"; codigo: string };

const escapar = (s: string) => s.replace(/[%_\\]/g, (c) => `\\${c}`);
/** Igual sin distinguir mayúsculas, sin que % o _ actúen como comodines. */
const exacto = (s: string) => escapar(s.trim());
const like = (s: string) => `%${escapar(s.trim())}%`;

async function trazarLotes(db: SupabaseClient, plantId: string, loteIds: string[]): Promise<LoteTrazado[]> {
  if (loteIds.length === 0) return [];
  const [{ data: lotes }, { data: insumos }, { data: despachos }] = await Promise.all([
    db.from("lotes_produccion").select("*").eq("plant_id", plantId).in("id", loteIds).is("anulado_at", null),
    db.from("lote_insumos").select("*").eq("plant_id", plantId).in("lote_id", loteIds),
    db.from("despachos").select("*").eq("plant_id", plantId).in("lote_id", loteIds).is("anulado_at", null),
  ]);
  const recIds = [...new Set((insumos ?? []).map((i) => i.reception_log_id).filter(Boolean))] as string[];
  const { data: recs } = recIds.length
    ? await db.from("reception_logs").select("id, supplier, product, lot, recorded_at").in("id", recIds)
    : { data: [] as { id: string; supplier: string; product: string; lot: string | null; recorded_at: string }[] };
  const recMap = new Map((recs ?? []).map((r) => [r.id, r]));
  return ((lotes ?? []) as LoteProduccion[])
    .sort((a, b) => b.fecha_elaboracion.localeCompare(a.fecha_elaboracion))
    .map((l) => ({
      id: l.id,
      codigo: l.codigo,
      producto: l.producto,
      fechaElaboracion: l.fecha_elaboracion,
      vencimiento: l.vencimiento,
      cantidad: l.cantidad,
      insumos: ((insumos ?? []) as LoteInsumo[])
        .filter((i) => i.lote_id === l.id)
        .map((i) => {
          const r = i.reception_log_id ? recMap.get(i.reception_log_id) : undefined;
          return {
            producto: r?.product ?? i.insumo_producto ?? "—",
            proveedor: r?.supplier ?? i.insumo_proveedor,
            lote: r?.lot ?? i.insumo_lote,
            recepcion: r?.recorded_at ?? null,
            receptionLogId: i.reception_log_id,
            cantidad: i.cantidad,
          };
        }),
      despachos: ((despachos ?? []) as Despacho[])
        .filter((d) => d.lote_id === l.id)
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .map((d) => ({ cliente: d.cliente, contacto: d.cliente_contacto, fecha: d.fecha, cantidad: d.cantidad, remito: d.remito })),
    }));
}

export async function rastrear(db: SupabaseClient, plantId: string, c: Criterio): Promise<ResultadoRetiro> {
  let loteIds: string[] = [];
  let insumosCoincidentes: InsumoTrazado[] = [];

  if (c.tipo === "lote") {
    const { data } = await db
      .from("lotes_produccion")
      .select("id")
      .eq("plant_id", plantId)
      .ilike("codigo", exacto(c.codigo))
      .is("anulado_at", null);
    loteIds = (data ?? []).map((l) => l.id as string);
  } else {
    // Recepciones de ese lote de insumo, y cargas manuales de insumos con ese lote.
    let q = db.from("reception_logs").select("id, supplier, product, lot, recorded_at, quantity").eq("plant_id", plantId).ilike("lot", exacto(c.lote));
    if (c.producto) q = q.ilike("product", like(c.producto));
    if (c.proveedor) q = q.ilike("supplier", like(c.proveedor));
    let m = db.from("lote_insumos").select("*").eq("plant_id", plantId).ilike("insumo_lote", exacto(c.lote));
    if (c.producto) m = m.ilike("insumo_producto", like(c.producto));
    if (c.proveedor) m = m.ilike("insumo_proveedor", like(c.proveedor));
    const [{ data: recs }, { data: manuales }] = await Promise.all([q, m]);
    const recIds = (recs ?? []).map((r) => r.id as string);
    const { data: porRecepcion } = recIds.length
      ? await db.from("lote_insumos").select("lote_id").eq("plant_id", plantId).in("reception_log_id", recIds)
      : { data: [] as { lote_id: string }[] };
    loteIds = [...new Set([...(porRecepcion ?? []).map((i) => i.lote_id), ...(manuales ?? []).map((i) => i.lote_id as string)])];
    insumosCoincidentes = [
      ...(recs ?? []).map((r) => ({
        producto: r.product as string,
        proveedor: r.supplier as string,
        lote: r.lot as string | null,
        recepcion: r.recorded_at as string,
        receptionLogId: r.id as string,
        cantidad: (r.quantity as string | null) ?? null,
      })),
      ...((manuales ?? []) as LoteInsumo[]).map((i) => ({
        producto: i.insumo_producto ?? "—",
        proveedor: i.insumo_proveedor,
        lote: i.insumo_lote,
        recepcion: null,
        receptionLogId: null,
        cantidad: i.cantidad,
      })),
    ];
  }

  const lotes = await trazarLotes(db, plantId, loteIds);
  const porCliente = new Map<string, { cliente: string; contacto: string | null; lotes: Set<string>; despachos: number }>();
  for (const l of lotes) {
    for (const d of l.despachos) {
      const k = d.cliente.trim().toLowerCase();
      const e = porCliente.get(k) ?? { cliente: d.cliente, contacto: d.contacto, lotes: new Set<string>(), despachos: 0 };
      e.lotes.add(l.codigo);
      e.despachos++;
      if (!e.contacto && d.contacto) e.contacto = d.contacto;
      porCliente.set(k, e);
    }
  }
  return {
    criterio: c,
    insumosCoincidentes,
    lotes,
    clientes: [...porCliente.values()]
      .map((e) => ({ cliente: e.cliente, contacto: e.contacto, lotes: [...e.lotes], despachos: e.despachos }))
      .sort((a, b) => a.cliente.localeCompare(b.cliente, "es")),
  };
}

/** Borrador del aviso a la autoridad sanitaria. Lo revisa y completa el DT antes de enviarlo. */
export function borradorAviso(r: ResultadoRetiro, planta: { name: string; rne?: string | null; location?: string | null; technical_director?: string | null }): string {
  const motivo =
    r.criterio.tipo === "insumo"
      ? `materia prima ${[r.criterio.producto, r.criterio.proveedor && `de ${r.criterio.proveedor}`].filter(Boolean).join(" ")} lote ${r.criterio.lote}`.replace(/\s+/g, " ")
      : `lote producido ${r.criterio.codigo}`;
  const lineasLotes = r.lotes.map(
    (l) =>
      `- ${l.producto}, lote ${l.codigo}, elaborado el ${l.fechaElaboracion}${l.vencimiento ? `, vence el ${l.vencimiento}` : ""}${l.cantidad ? `, cantidad ${l.cantidad}` : ""}`
  );
  const lineasClientes = r.clientes.map(
    (c) => `- ${c.cliente}${c.contacto ? ` (${c.contacto})` : ""}: lotes ${c.lotes.join(", ")}`
  );
  return [
    "BORRADOR PARA REVISAR CON EL DIRECTOR TÉCNICO ANTES DE ENVIAR",
    "",
    `Establecimiento: ${planta.name}${planta.rne ? ` (RNE ${planta.rne})` : ""}${planta.location ? `, ${planta.location}` : ""}`,
    `Director Técnico: ${planta.technical_director ?? "[completar]"}`,
    "",
    `Motivo: [describir el problema de inocuidad detectado] relacionado con ${motivo}.`,
    "",
    `Productos y lotes involucrados (${r.lotes.length}):`,
    ...(lineasLotes.length ? lineasLotes : ["- Ninguno registrado en Grapalia"]),
    "",
    `Distribución (${r.clientes.length} clientes):`,
    ...(lineasClientes.length ? lineasClientes : ["- Sin despachos registrados en Grapalia"]),
    "",
    "Medidas tomadas: [inmovilización del stock, aviso a los clientes, retiro del mercado, destino del producto].",
    "Contacto: [nombre, teléfono y correo del responsable].",
  ].join("\n");
}
