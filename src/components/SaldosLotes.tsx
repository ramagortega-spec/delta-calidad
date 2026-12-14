"use client";

// Saldo y vencimiento por lote: cuánto queda de cada lote producido y de cada insumo recibido,
// y cuáles vencen con saldo. Las bajas (descarte, merma, cierre) se cargan acá.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Scale } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatDateAR } from "@/lib/format";
import {
  cargarSaldos,
  DIAS_POR_VENCER,
  ESTADO_SALDO_LABEL,
  formatCantidad,
  hoyAR,
  type FilaSaldo,
  type ResultadoSaldos,
} from "@/lib/saldos";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const boton = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60";

type Filtro = "revisar" | "saldo" | "todos";

const fechaCorta = (iso: string) => formatDateAR(`${iso}T12:00:00Z`);

function Vence({ f }: { f: FilaSaldo }) {
  if (!f.vencimiento) return <span className="text-slate-400">—</span>;
  const clase =
    f.venc === "vencido" && f.alerta
      ? "bg-red-100 text-red-800"
      : f.venc === "por_vencer" && f.alerta
        ? "bg-amber-100 text-amber-800"
        : "text-slate-700";
  const dias = f.diasParaVencer ?? 0;
  const detalle = f.venc === "vencido" ? `venció hace ${-dias} d` : f.venc === "por_vencer" ? (dias === 0 ? "vence hoy" : `en ${dias} d`) : "";
  return (
    <span className={`rounded px-1.5 py-0.5 ${clase}`}>
      {fechaCorta(f.vencimiento)}
      {f.alerta && detalle ? ` · ${detalle}` : ""}
    </span>
  );
}

export function SaldosLotes({ plantId, canWrite }: { plantId: string; canWrite: boolean }) {
  const [res, setRes] = useState<ResultadoSaldos | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("revisar");
  const [origen, setOrigen] = useState<"todos" | "lote" | "insumo">("todos");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setRes(await cargarSaldos(supabase, plantId).catch(() => null));
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filas = useMemo(() => {
    const todas = (res?.filas ?? []).filter((f) => origen === "todos" || f.origen === origen);
    if (filtro === "revisar") return todas.filter((f) => f.alerta);
    if (filtro === "saldo") return todas.filter((f) => f.estado === "con_saldo" || f.estado === "sin_dato");
    return todas;
  }, [res, filtro, origen]);
  const alertas = (res?.filas ?? []).filter((f) => f.alerta).length;

  if (res?.sinLotes) return null;

  const chip = (activo: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-semibold ${activo ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-1 flex items-center gap-2">
        <Scale className="h-4 w-4 text-slate-500" />
        <h2 className="font-semibold text-slate-900">Saldo y vencimiento por lote</h2>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Lo producido menos lo despachado, y lo recibido menos lo usado en producción, menos descartes y mermas. Se
        calcula cuando las cantidades están en la misma unidad (por ejemplo, todo en kg). Avisa lo que vence en {DIAS_POR_VENCER} días o ya venció
        y todavía puede quedar en la planta.
      </p>
      {res?.sinBajas && canWrite && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
          Para cargar descartes, mermas y cierres falta aplicar la migración 20261227_saldos_lotes.sql en Supabase. El saldo se calcula igual.
        </p>
      )}
      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {aviso && <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-800">{aviso}</p>}

      <div className="mb-3 flex flex-wrap gap-2">
        <button className={chip(filtro === "revisar")} onClick={() => setFiltro("revisar")}>
          Para revisar ({alertas})
        </button>
        <button className={chip(filtro === "saldo")} onClick={() => setFiltro("saldo")}>
          Con saldo
        </button>
        <button className={chip(filtro === "todos")} onClick={() => setFiltro("todos")}>
          Todos
        </button>
        <span className="mx-1 border-l border-slate-200" />
        <button className={chip(origen === "todos")} onClick={() => setOrigen("todos")}>
          Producidos e insumos
        </button>
        <button className={chip(origen === "lote")} onClick={() => setOrigen("lote")}>
          Producidos
        </button>
        <button className={chip(origen === "insumo")} onClick={() => setOrigen("insumo")}>
          Insumos
        </button>
      </div>

      {!res && <p className="text-sm text-slate-500">Calculando…</p>}
      {res && filas.length === 0 && (
        <p className="text-sm text-slate-500">{filtro === "revisar" ? "No hay lotes vencidos ni por vencer con saldo." : "No hay lotes para mostrar."}</p>
      )}
      {filas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="p-2" />
                <th className="p-2">Lote</th>
                <th className="p-2">Vence</th>
                <th className="p-2">Inicial</th>
                <th className="p-2">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.slice(0, 200).map((f) => (
                <Fila
                  key={f.id}
                  f={f}
                  abierto={abierto === f.id}
                  onAbrir={() => setAbierto(abierto === f.id ? null : f.id)}
                  plantId={plantId}
                  canWrite={canWrite && !res?.sinBajas}
                  onHecho={(t) => {
                    setAviso(t);
                    setError(null);
                    cargar();
                  }}
                  onError={setError}
                />
              ))}
            </tbody>
          </table>
          {filas.length > 200 && <p className="mt-2 text-xs text-slate-500">Se muestran los primeros 200.</p>}
        </div>
      )}
    </section>
  );
}

function Fila({
  f,
  abierto,
  onAbrir,
  plantId,
  canWrite,
  onHecho,
  onError,
}: {
  f: FilaSaldo;
  abierto: boolean;
  onAbrir: () => void;
  plantId: string;
  canWrite: boolean;
  onHecho: (t: string) => void;
  onError: (t: string) => void;
}) {
  const Icono = abierto ? ChevronDown : ChevronRight;
  return (
    <>
      <tr className="cursor-pointer align-top hover:bg-slate-50" onClick={onAbrir}>
        <td className="p-2">
          <Icono className="h-4 w-4 text-slate-400" />
        </td>
        <td className="p-2">
          <span className="font-semibold text-slate-900">{f.producto}</span>
          <span className="block text-[11px] text-slate-500">
            {f.origen === "lote" ? `Producido · lote ${f.codigo}` : `Insumo · ${f.proveedor ?? ""}${f.codigo ? ` · lote ${f.codigo}` : ""}`} · {fechaCorta(f.fecha)}
          </span>
        </td>
        <td className="whitespace-nowrap p-2">
          <Vence f={f} />
        </td>
        <td className="whitespace-nowrap p-2 text-slate-700">{f.inicial ?? "—"}</td>
        <td className="whitespace-nowrap p-2">
          {f.estado === "con_saldo" && f.saldo !== null && f.unidad ? (
            <span className="font-semibold text-slate-900">{formatCantidad(f.saldo, f.unidad)}</span>
          ) : (
            <span className={f.estado === "sin_dato" ? "text-amber-700" : "text-slate-500"}>{ESTADO_SALDO_LABEL[f.estado]}</span>
          )}
        </td>
      </tr>
      {abierto && (
        <tr>
          <td />
          <td colSpan={4} className="space-y-2 p-2 pb-4">
            {f.motivo && (
              <p className="flex items-center gap-1 text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" /> {f.motivo}. Revisá cómo se cargaron las cantidades.
              </p>
            )}
            {f.movimientos.length === 0 ? (
              <p className="text-slate-500">Sin salidas registradas.</p>
            ) : (
              <ul className="space-y-0.5 text-slate-700">
                {f.movimientos.map((m, i) => (
                  <li key={i}>
                    {fechaCorta(m.fecha)} · {m.tipo === "uso" ? "Usado" : m.tipo.charAt(0).toUpperCase() + m.tipo.slice(1)}
                    {m.cantidad ? ` ${m.cantidad}` : ""} · {m.detalle}
                  </li>
                ))}
              </ul>
            )}
            {canWrite && f.estado !== "cerrado" && <NuevaBaja f={f} plantId={plantId} onHecho={onHecho} onError={onError} />}
          </td>
        </tr>
      )}
    </>
  );
}

function NuevaBaja({ f, plantId, onHecho, onError }: { f: FilaSaldo; plantId: string; onHecho: (t: string) => void; onError: (t: string) => void }) {
  const [tipo, setTipo] = useState<"descarte" | "merma" | "cierre">(f.venc === "vencido" ? "descarte" : "merma");
  const [cantidad, setCantidad] = useState(f.saldo !== null && f.unidad && f.venc === "vencido" ? formatCantidad(f.saldo, f.unidad) : "");
  const [motivo, setMotivo] = useState(f.venc === "vencido" ? "Producto vencido" : "");
  const [fecha, setFecha] = useState(hoyAR());
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    const r = await fetch("/api/lotes/bajas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accion: "crear",
        plantId,
        loteId: f.origen === "lote" ? f.id : undefined,
        receptionLogId: f.origen === "insumo" ? f.id : undefined,
        tipo,
        cantidad: tipo === "cierre" ? "" : cantidad,
        motivo,
        fecha,
      }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => null) : null;
    setGuardando(false);
    if (!r?.ok) {
      onError(data?.error ?? "No hay conexión. Probá de nuevo.");
      return;
    }
    onHecho(tipo === "cierre" ? `Lote ${f.codigo ?? f.producto} cerrado.` : `Baja registrada en ${f.codigo ?? f.producto}.`);
  };

  return (
    <form onSubmit={guardar} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_2fr_1fr_auto]" onClick={(e) => e.stopPropagation()}>
      <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} aria-label="Tipo de baja">
        <option value="descarte">Descarte</option>
        <option value="merma">Merma</option>
        <option value="cierre">Cerrar (no queda nada)</option>
      </select>
      <input className={input} value={tipo === "cierre" ? "" : cantidad} onChange={(e) => setCantidad(e.target.value)} placeholder={f.unidad ? `5 ${f.unidad}` : "5 kg"} disabled={tipo === "cierre"} aria-label="Cantidad" maxLength={60} />
      <input className={input} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" required aria-label="Motivo" maxLength={500} />
      <input className={input} type="date" value={fecha} max={hoyAR()} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha" />
      <button disabled={guardando} className={`${boton} bg-slate-900 text-white`}>
        {guardando ? "Guardando…" : "Registrar"}
      </button>
    </form>
  );
}
