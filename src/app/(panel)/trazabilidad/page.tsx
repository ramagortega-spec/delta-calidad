"use client";

// Trazabilidad: qué materias primas entraron en cada lote producido y a qué clientes se despachó.
// Arriba, el simulacro de retiro: se busca un lote (de insumo o propio) y se ve en segundos qué
// lotes y qué clientes están involucrados, con un borrador del aviso para revisar con el DT.
import { useCallback, useEffect, useState } from "react";
import { Boxes, Copy, Plus, Search, Trash2, Truck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { SaldosLotes } from "@/components/SaldosLotes";
import type { Despacho, LoteProduccion, ResultadoRetiro } from "@/lib/trazabilidad";

interface Recepcion {
  id: string;
  supplier: string;
  product: string;
  lot: string | null;
  recorded_at: string;
}
interface Simulacro {
  id: string;
  tipo: string;
  criterio: { tipo: string; lote?: string; codigo?: string; producto?: string };
  lotes: number;
  clientes: number;
  duracion_seg: number | null;
  creado_por_nombre: string;
  created_at: string;
}
interface InsumoForm {
  receptionLogId: string;
  producto: string;
  proveedor: string;
  lote: string;
  cantidad: string;
}

const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const dia = (s: string) =>
  new Date(s).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });
const insumoVacio = (): InsumoForm => ({ receptionLogId: "", producto: "", proveedor: "", lote: "", cantidad: "" });
const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const boton = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60";

async function llamar(cuerpo: Record<string, unknown>) {
  const res = await fetch("/api/trazabilidad", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  }).catch(() => null);
  const data = res ? await res.json().catch(() => null) : null;
  if (!res?.ok) throw new Error(data?.error ?? "No hay conexión. Probá de nuevo.");
  return data;
}

export default function TrazabilidadPage() {
  const { plant, canWrite } = usePlant();
  const [lotes, setLotes] = useState<LoteProduccion[]>([]);
  const [despachos, setDespachos] = useState<Despacho[]>([]);
  const [recepciones, setRecepciones] = useState<Recepcion[]>([]);
  const [simulacros, setSimulacros] = useState<Simulacro[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!plant) return;
    const desde = new Date(Date.now() - 120 * 86400_000).toISOString();
    const [l, d, r, s] = await Promise.all([
      supabase.from("lotes_produccion").select("*").eq("plant_id", plant.id).order("fecha_elaboracion", { ascending: false }).limit(60),
      supabase.from("despachos").select("*").eq("plant_id", plant.id).order("fecha", { ascending: false }).limit(300),
      supabase
        .from("reception_logs")
        .select("id, supplier, product, lot, recorded_at")
        .eq("plant_id", plant.id)
        .eq("accepted", true)
        .gte("recorded_at", desde)
        .order("recorded_at", { ascending: false })
        .limit(200),
      supabase.from("simulacros_retiro").select("id, tipo, criterio, lotes, clientes, duracion_seg, creado_por_nombre, created_at").eq("plant_id", plant.id).order("created_at", { ascending: false }).limit(10),
    ]);
    const e = l.error ?? d.error ?? r.error ?? s.error;
    if (e) setError("No se pudieron leer los datos. ¿Ya se aplicó la migración de la fase 2?");
    setLotes((l.data ?? []) as LoteProduccion[]);
    setDespachos((d.data ?? []) as Despacho[]);
    setRecepciones((r.data ?? []) as Recepcion[]);
    setSimulacros((s.data ?? []) as Simulacro[]);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const hecho = (texto: string) => {
    setAviso(texto);
    setError(null);
    cargar();
  };

  if (!plant) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div className="flex items-center gap-2">
          <Boxes className="h-5 w-5 text-slate-500" />
          <h1 className="text-lg font-semibold text-slate-900">Lotes y trazabilidad</h1>
        </div>
        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {aviso && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}

        <Retiro plantId={plant.id} canWrite={canWrite} onRegistrado={() => hecho("Simulacro registrado.")} />

        <SaldosLotes key={aviso ?? ""} plantId={plant.id} canWrite={canWrite} />

        {canWrite && <NuevoLote plantId={plant.id} recepciones={recepciones} onGuardado={() => hecho("Lote guardado.")} onError={setError} />}

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Lotes producidos</h2>
          {lotes.length === 0 && <p className="text-sm text-slate-500">Todavía no hay lotes cargados.</p>}
          <div className="space-y-3">
            {lotes.map((l) => (
              <FilaLote
                key={l.id}
                plantId={plant.id}
                lote={l}
                despachos={despachos.filter((d) => d.lote_id === l.id)}
                canWrite={canWrite}
                onCambio={hecho}
                onError={setError}
              />
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Simulacros registrados</h2>
          {simulacros.length === 0 && <p className="text-sm text-slate-500">Todavía no se registró ningún simulacro.</p>}
          <ul className="divide-y divide-slate-100 text-sm text-slate-700">
            {simulacros.map((s) => (
              <li key={s.id} className="py-2">
                {dia(s.created_at)} · {s.tipo === "real" ? "Retiro real" : "Simulacro"} por{" "}
                {s.criterio.tipo === "lote" ? `lote propio ${s.criterio.codigo}` : `insumo lote ${s.criterio.lote}`}: {s.lotes} lotes,{" "}
                {s.clientes} clientes
                {s.duracion_seg !== null && `, resuelto en ${Math.max(1, Math.round(s.duracion_seg / 60))} min`} · {s.creado_por_nombre}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

function Retiro({ plantId, canWrite, onRegistrado }: { plantId: string; canWrite: boolean; onRegistrado: () => void }) {
  const [tipo, setTipo] = useState<"insumo" | "lote">("insumo");
  const [lote, setLote] = useState("");
  const [producto, setProducto] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [inicio, setInicio] = useState<number | null>(null);
  const [resultado, setResultado] = useState<ResultadoRetiro | null>(null);
  const [borrador, setBorrador] = useState("");
  const [notas, setNotas] = useState("");
  const [esReal, setEsReal] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const criterio = () =>
    tipo === "lote" ? { tipo, codigo: lote } : { tipo, lote, producto: producto || undefined, proveedor: proveedor || undefined };

  const buscar = async () => {
    setCargando(true);
    setError(null);
    if (inicio === null) setInicio(Date.now());
    try {
      const data = await llamar({ accion: "rastrear", plantId, criterio: criterio() });
      setResultado(data.resultado);
      setBorrador(data.borrador);
    } catch (e) {
      setError((e as Error).message);
    }
    setCargando(false);
  };

  const registrar = async () => {
    setCargando(true);
    setError(null);
    try {
      await llamar({
        accion: "simulacro",
        plantId,
        criterio: criterio(),
        tipo: esReal ? "real" : "simulacro",
        duracionSeg: inicio === null ? null : (Date.now() - inicio) / 1000,
        notas,
      });
      setResultado(null);
      setBorrador("");
      setNotas("");
      setInicio(null);
      onRegistrado();
    } catch (e) {
      setError((e as Error).message);
    }
    setCargando(false);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">Simulacro de retiro</h2>
      <p className="mb-3 text-sm text-slate-500">
        Buscá un lote de materia prima o un lote propio y mirá qué productos y qué clientes habría que avisar.
      </p>
      <div className="mb-3 flex gap-2 text-sm">
        {(["insumo", "lote"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTipo(t)}
            className={`rounded-lg px-3 py-1.5 ${tipo === t ? "bg-sky-100 font-semibold text-sky-800" : "bg-slate-100 text-slate-600"}`}
          >
            {t === "insumo" ? "Lote de materia prima" : "Lote propio"}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <input className={input} placeholder={tipo === "insumo" ? "Lote del proveedor" : "Código del lote"} value={lote} onChange={(e) => setLote(e.target.value)} />
        {tipo === "insumo" && (
          <>
            <input className={input} placeholder="Producto (opcional)" value={producto} onChange={(e) => setProducto(e.target.value)} />
            <input className={input} placeholder="Proveedor (opcional)" value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
          </>
        )}
        <button onClick={buscar} disabled={cargando || !lote.trim()} className={`${boton} justify-center bg-sky-600 text-white hover:bg-sky-700`}>
          <Search className="h-4 w-4" /> Buscar
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

      {resultado && (
        <div className="mt-4 space-y-4 text-sm text-slate-700">
          {resultado.criterio.tipo === "insumo" && (
            <p>
              {resultado.insumosCoincidentes.length === 0
                ? "No hay recepciones ni insumos cargados con ese lote."
                : `Ese lote de materia prima aparece en ${resultado.insumosCoincidentes.length} ${resultado.insumosCoincidentes.length === 1 ? "registro" : "registros"}.`}
            </p>
          )}
          <p className="font-medium">
            {resultado.lotes.length} {resultado.lotes.length === 1 ? "lote involucrado" : "lotes involucrados"} y {resultado.clientes.length}{" "}
            {resultado.clientes.length === 1 ? "cliente a avisar" : "clientes a avisar"}.
          </p>
          {resultado.lotes.map((l) => (
            <div key={l.id} className="rounded-lg border border-slate-200 p-3">
              <p className="font-semibold text-slate-900">
                {l.producto} · lote {l.codigo} · elaborado {l.fechaElaboracion}
                {l.vencimiento && ` · vence ${l.vencimiento}`}
              </p>
              <p className="text-slate-500">
                Insumos: {l.insumos.map((i) => `${i.producto}${i.proveedor ? ` (${i.proveedor})` : ""}${i.lote ? ` lote ${i.lote}` : ""}`).join("; ") || "—"}
              </p>
              <p className="text-slate-500">
                Despachos: {l.despachos.map((d) => `${d.cliente} el ${d.fecha}${d.cantidad ? `, ${d.cantidad}` : ""}`).join("; ") || "sin despachos"}
              </p>
            </div>
          ))}
          {resultado.clientes.length > 0 && (
            <div>
              <p className="mb-1 font-medium">Clientes</p>
              <ul className="list-disc pl-5">
                {resultado.clientes.map((c) => (
                  <li key={c.cliente}>
                    {c.cliente}
                    {c.contacto && ` · ${c.contacto}`} · lotes {c.lotes.join(", ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <p className="font-medium">Borrador del aviso a la autoridad sanitaria</p>
              <button onClick={() => navigator.clipboard?.writeText(borrador)} className="inline-flex items-center gap-1 text-xs text-sky-700">
                <Copy className="h-3.5 w-3.5" /> Copiar
              </button>
            </div>
            <textarea className={`${input} h-56 font-mono text-xs`} value={borrador} onChange={(e) => setBorrador(e.target.value)} />
            <p className="mt-1 text-xs text-slate-500">
              Es un punto de partida. Revisalo con el Director Técnico y completá lo que está entre corchetes antes de enviarlo.
            </p>
          </div>
          {canWrite && (
            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              <textarea className={input} placeholder="Notas (qué salió bien, qué faltó)" value={notas} onChange={(e) => setNotas(e.target.value)} />
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={esReal} onChange={(e) => setEsReal(e.target.checked)} /> Es un retiro real, no un simulacro
              </label>
              <button onClick={registrar} disabled={cargando} className={`${boton} bg-emerald-600 text-white hover:bg-emerald-700`}>
                Registrar {esReal ? "retiro" : "simulacro"}
                {inicio !== null && ` (${Math.max(1, Math.round((Date.now() - inicio) / 60000))} min)`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function NuevoLote({
  plantId,
  recepciones,
  onGuardado,
  onError,
}: {
  plantId: string;
  recepciones: Recepcion[];
  onGuardado: () => void;
  onError: (e: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [producto, setProducto] = useState("");
  const [elaboracion, setElaboracion] = useState(hoy());
  const [vencimiento, setVencimiento] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [notas, setNotas] = useState("");
  const [insumos, setInsumos] = useState<InsumoForm[]>([insumoVacio()]);
  const [guardando, setGuardando] = useState(false);

  const cambiar = (i: number, campo: keyof InsumoForm, valor: string) =>
    setInsumos((xs) => xs.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));

  const guardar = async () => {
    setGuardando(true);
    try {
      await llamar({ accion: "lote", plantId, codigo, producto, fechaElaboracion: elaboracion, vencimiento: vencimiento || null, cantidad, notas, insumos });
      setCodigo("");
      setProducto("");
      setVencimiento("");
      setCantidad("");
      setNotas("");
      setInsumos([insumoVacio()]);
      setAbierto(false);
      onGuardado();
    } catch (e) {
      onError((e as Error).message);
    }
    setGuardando(false);
  };

  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} className={`${boton} bg-sky-600 text-white hover:bg-sky-700`}>
        <Plus className="h-4 w-4" /> Cargar lote producido
      </button>
    );
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm">
      <h2 className="font-semibold text-slate-900">Nuevo lote producido</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className={input} placeholder="Código del lote" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        <input className={input} placeholder="Producto" value={producto} onChange={(e) => setProducto(e.target.value)} />
        <input className={input} placeholder="Cantidad (opcional)" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
        <label className="text-slate-600">
          Elaboración
          <input type="date" className={input} value={elaboracion} onChange={(e) => setElaboracion(e.target.value)} />
        </label>
        <label className="text-slate-600">
          Vencimiento
          <input type="date" className={input} value={vencimiento} onChange={(e) => setVencimiento(e.target.value)} />
        </label>
        <input className={`${input} self-end`} placeholder="Notas (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} />
      </div>
      <p className="font-medium text-slate-700">Insumos usados</p>
      {insumos.map((x, i) => (
        <div key={i} className="grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[2fr_1fr_auto]">
          <select className={input} value={x.receptionLogId} onChange={(e) => cambiar(i, "receptionLogId", e.target.value)}>
            <option value="">Cargar a mano (no pasó por la recepción de Grapalia)</option>
            {recepciones.map((r) => (
              <option key={r.id} value={r.id}>
                {r.product} · {r.supplier}
                {r.lot ? ` · lote ${r.lot}` : ""} · recibido {dia(r.recorded_at)}
              </option>
            ))}
          </select>
          <input className={input} placeholder="Cantidad usada" value={x.cantidad} onChange={(e) => cambiar(i, "cantidad", e.target.value)} />
          <button onClick={() => setInsumos((xs) => xs.filter((_, j) => j !== i))} title="Quitar" className="px-2 text-slate-400 hover:text-red-600">
            <Trash2 className="h-4 w-4" />
          </button>
          {!x.receptionLogId && (
            <div className="grid gap-2 sm:col-span-3 sm:grid-cols-3">
              <input className={input} placeholder="Insumo" value={x.producto} onChange={(e) => cambiar(i, "producto", e.target.value)} />
              <input className={input} placeholder="Proveedor" value={x.proveedor} onChange={(e) => cambiar(i, "proveedor", e.target.value)} />
              <input className={input} placeholder="Lote del proveedor" value={x.lote} onChange={(e) => cambiar(i, "lote", e.target.value)} />
            </div>
          )}
        </div>
      ))}
      <button onClick={() => setInsumos((xs) => [...xs, insumoVacio()])} className="text-sky-700">
        + Agregar insumo
      </button>
      <div className="flex gap-2">
        <button onClick={guardar} disabled={guardando} className={`${boton} bg-emerald-600 text-white hover:bg-emerald-700`}>
          {guardando ? "Guardando..." : "Guardar lote"}
        </button>
        <button onClick={() => setAbierto(false)} className={`${boton} bg-slate-100 text-slate-700`}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

function FilaLote({
  plantId,
  lote,
  despachos,
  canWrite,
  onCambio,
  onError,
}: {
  plantId: string;
  lote: LoteProduccion;
  despachos: Despacho[];
  canWrite: boolean;
  onCambio: (t: string) => void;
  onError: (e: string) => void;
}) {
  const [nuevo, setNuevo] = useState(false);
  const [cliente, setCliente] = useState("");
  const [contacto, setContacto] = useState("");
  const [fecha, setFecha] = useState(hoy());
  const [cantidad, setCantidad] = useState("");
  const [remito, setRemito] = useState("");
  const anulado = lote.anulado_at !== null;

  const despachar = async () => {
    try {
      await llamar({ accion: "despacho", plantId, loteId: lote.id, cliente, contacto, fecha, cantidad, remito });
      setNuevo(false);
      setCliente("");
      setContacto("");
      setCantidad("");
      setRemito("");
      onCambio("Despacho guardado.");
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const anular = async (tabla: "lote" | "despacho", id: string) => {
    const motivo = window.prompt("¿Por qué lo anulás? Queda registrado.");
    if (!motivo) return;
    try {
      await llamar({ accion: "anular", plantId, tabla, id, motivo });
      onCambio(tabla === "lote" ? "Lote anulado." : "Despacho anulado.");
    } catch (e) {
      onError((e as Error).message);
    }
  };

  return (
    <div className={`rounded-lg border p-3 text-sm ${anulado ? "border-slate-100 bg-slate-50 text-slate-400" : "border-slate-200 text-slate-700"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`font-semibold ${anulado ? "line-through" : "text-slate-900"}`}>
          {lote.producto} · lote {lote.codigo} · {lote.fecha_elaboracion}
          {lote.vencimiento && ` · vence ${lote.vencimiento}`}
          {lote.cantidad && ` · ${lote.cantidad}`}
        </p>
        {canWrite && !anulado && (
          <div className="flex gap-2">
            <button onClick={() => setNuevo((v) => !v)} className="inline-flex items-center gap-1 text-sky-700">
              <Truck className="h-4 w-4" /> Despacho
            </button>
            <button onClick={() => anular("lote", lote.id)} className="text-slate-400 hover:text-red-600">
              Anular
            </button>
          </div>
        )}
      </div>
      {anulado && (
        <p>
          Anulado por {lote.anulado_por_nombre}: {lote.anulado_motivo}
        </p>
      )}
      {despachos.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {despachos.map((d) => (
            <li key={d.id} className={d.anulado_at ? "text-slate-400 line-through" : ""}>
              {d.fecha} · {d.cliente}
              {d.cantidad && ` · ${d.cantidad}`}
              {d.remito && ` · remito ${d.remito}`}
              {canWrite && !d.anulado_at && !anulado && (
                <button onClick={() => anular("despacho", d.id)} className="ml-2 text-xs text-slate-400 no-underline hover:text-red-600">
                  anular
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {nuevo && (
        <div className="mt-2 grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-3">
          <input className={input} placeholder="Cliente" value={cliente} onChange={(e) => setCliente(e.target.value)} />
          <input className={input} placeholder="Contacto (teléfono o correo)" value={contacto} onChange={(e) => setContacto(e.target.value)} />
          <input type="date" className={input} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          <input className={input} placeholder="Cantidad" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          <input className={input} placeholder="Remito" value={remito} onChange={(e) => setRemito(e.target.value)} />
          <button onClick={despachar} className={`${boton} justify-center bg-emerald-600 text-white hover:bg-emerald-700`}>
            Guardar despacho
          </button>
        </div>
      )}
    </div>
  );
}
