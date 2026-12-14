"use client";

// Plan HACCP liviano: análisis de peligros por etapa con el árbol de decisión del Codex en
// preguntas sí/no, y cada PCC con su límite crítico, el punto de control con QR que lo monitorea,
// la acción correctiva y la verificación. El estado de cada PCC sale de los registros que ya se
// cargan: un desvío en ese punto abre la CAPA sola. Sin IA.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Pencil, Plus, Printer, ShieldAlert, Trash2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import { TIPO_LABEL } from "@/lib/puntos";
import type { Checkpoint } from "@/lib/types";
import {
  arbol,
  colorRiesgo,
  mismoPlan,
  esSignificativo,
  NIVEL_LABEL,
  plantillaHaccp,
  PREGUNTAS,
  respuestasUsadas,
  riesgo,
  RUBROS_HACCP,
  TIPO_PELIGRO_LABEL,
  type PeligroHaccp,
  type TipoPeligro,
  type VersionHaccp,
} from "@/lib/haccp";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const boton = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60";
const DIAS_MONITOREO = 30;

async function llamar(cuerpo: Record<string, unknown>) {
  const res = await fetch("/api/haccp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  }).catch(() => null);
  const data = res ? await res.json().catch(() => null) : null;
  if (!res?.ok) throw new Error(data?.error ?? "No hay conexión. Probá de nuevo.");
  return data;
}

interface EstadoPcc {
  registros: number;
  fuera: number;
  ultimo: string | null;
  capasAbiertas: number;
}

/** Registros y desvíos de los últimos días en los puntos vinculados a un PCC. */
async function estadoPccs(plantId: string, puntos: Checkpoint[]): Promise<Map<string, EstadoPcc>> {
  const out = new Map<string, EstadoPcc>();
  if (puntos.length === 0) return out;
  const desde = new Date(Date.now() - DIAS_MONITOREO * 86400_000).toISOString();
  const ids = puntos.map((p) => p.id);
  const [t, p, b, c] = await Promise.all([
    supabase.from("temperature_logs").select("checkpoint_id, is_out_of_range, recorded_at").eq("plant_id", plantId).in("checkpoint_id", ids).is("amends_id", null).gte("recorded_at", desde).limit(5000),
    supabase.from("poes_logs").select("checkpoint_id, all_passed, recorded_at").eq("plant_id", plantId).in("checkpoint_id", ids).is("amends_id", null).gte("recorded_at", desde).limit(5000),
    supabase.from("bpm_logs").select("checkpoint_id, conforme, recorded_at").eq("plant_id", plantId).in("checkpoint_id", ids).gte("recorded_at", desde).limit(5000),
    supabase.from("capas").select("checkpoint_id, status").eq("plant_id", plantId).in("checkpoint_id", ids).neq("status", "cerrada"),
  ]);
  const filas: { cp: string; fuera: boolean; at: string }[] = [
    ...((t.data ?? []) as { checkpoint_id: string; is_out_of_range: boolean; recorded_at: string }[]).map((x) => ({ cp: x.checkpoint_id, fuera: x.is_out_of_range, at: x.recorded_at })),
    ...((p.data ?? []) as { checkpoint_id: string; all_passed: boolean; recorded_at: string }[]).map((x) => ({ cp: x.checkpoint_id, fuera: !x.all_passed, at: x.recorded_at })),
    ...((b.data ?? []) as { checkpoint_id: string; conforme: boolean; recorded_at: string }[]).map((x) => ({ cp: x.checkpoint_id, fuera: !x.conforme, at: x.recorded_at })),
  ];
  for (const id of ids) {
    const mias = filas.filter((f) => f.cp === id);
    out.set(id, {
      registros: mias.length,
      fuera: mias.filter((f) => f.fuera).length,
      ultimo: mias.reduce<string | null>((m, f) => (!m || f.at > m ? f.at : m), null),
      capasAbiertas: ((c.data ?? []) as { checkpoint_id: string }[]).filter((x) => x.checkpoint_id === id).length,
    });
  }
  return out;
}

export default function HaccpPage() {
  const { plant, canWrite } = usePlant();
  const [peligros, setPeligros] = useState<PeligroHaccp[]>([]);
  const [versiones, setVersiones] = useState<VersionHaccp[]>([]);
  const [puntos, setPuntos] = useState<Checkpoint[]>([]);
  const [estados, setEstados] = useState<Map<string, EstadoPcc>>(new Map());
  const [sinMigracion, setSinMigracion] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<PeligroHaccp | "nuevo" | null>(null);

  const cargar = useCallback(async () => {
    if (!plant) return;
    setCargando(true);
    const [pel, ver, cps] = await Promise.all([
      supabase.from("haccp_peligros").select("*").eq("plant_id", plant.id).eq("activo", true).order("orden").order("created_at"),
      supabase.from("haccp_versiones").select("*").eq("plant_id", plant.id).order("version", { ascending: false }).limit(20),
      supabase.from("checkpoints").select("*").eq("plant_id", plant.id).eq("active", true).order("name"),
    ]);
    setSinMigracion(!!pel.error);
    const lista = (pel.data ?? []) as PeligroHaccp[];
    const cpList = (cps.data ?? []) as Checkpoint[];
    setPeligros(lista);
    setVersiones((ver.data ?? []) as VersionHaccp[]);
    setPuntos(cpList);
    const vinculados = cpList.filter((cp) => lista.some((p) => p.es_pcc && p.checkpoint_id === cp.id));
    setEstados(await estadoPccs(plant.id, vinculados).catch(() => new Map()));
    setCargando(false);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const hecho = (texto: string) => {
    setAviso(texto);
    setError(null);
    setEditando(null);
    cargar();
  };

  const pccs = peligros.filter((p) => p.es_pcc);
  const porEtapa = useMemo(() => {
    const m = new Map<string, PeligroHaccp[]>();
    for (const p of peligros) m.set(p.etapa, [...(m.get(p.etapa) ?? []), p]);
    return [...m.entries()];
  }, [peligros]);
  const vigente = versiones[0] ?? null;
  const cambiosSinAprobar = useMemo(() => {
    if (!vigente) return peligros.length > 0;
    return !mismoPlan(peligros, vigente.contenido);
  }, [peligros, vigente]);
  const pendientesArbol = peligros.filter((p) => esSignificativo(p) && arbol(p).pcc === null).length;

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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-slate-500" />
              <h1 className="text-lg font-semibold text-slate-900">Plan HACCP</h1>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Peligros por etapa, árbol de decisión y puntos críticos de control. Un desvío en el punto que monitorea un
              PCC abre una CAPA crítica sola.
            </p>
          </div>
          <button onClick={() => window.print()} className={`${boton} no-print border border-slate-200 bg-white text-slate-700`}>
            <Printer className="h-4 w-4" /> Imprimir
          </button>
        </div>

        {sinMigracion && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Esta sección todavía no está activa: falta aplicar la migración 20261226_plan_haccp.sql en Supabase.
          </p>
        )}
        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {aviso && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}

        {!sinMigracion && (
          <>
            <Versiones
              plantId={plant.id}
              vigente={vigente}
              versiones={versiones}
              cambios={cambiosSinAprobar}
              pendientesArbol={pendientesArbol}
              canWrite={canWrite}
              hayPeligros={peligros.length > 0}
              onHecho={hecho}
              onError={setError}
            />

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-1 font-semibold text-slate-900">Puntos críticos de control ({pccs.length})</h2>
              <p className="mb-3 text-xs text-slate-500">Estado de los últimos {DIAS_MONITOREO} días en el punto de control vinculado.</p>
              {pccs.length === 0 && <p className="text-sm text-slate-500">Todavía no hay PCC. Salen del árbol de decisión de cada peligro.</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                {pccs.map((p) => (
                  <TarjetaPcc key={p.id} p={p} punto={puntos.find((c) => c.id === p.checkpoint_id) ?? null} estado={p.checkpoint_id ? estados.get(p.checkpoint_id) ?? null : null} />
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Análisis de peligros</h2>
                {canWrite && editando === null && (
                  <button onClick={() => setEditando("nuevo")} className={`${boton} no-print bg-emerald-600 text-white`}>
                    <Plus className="h-4 w-4" /> Agregar peligro
                  </button>
                )}
              </div>
              {editando === "nuevo" && (
                <FormPeligro plantId={plant.id} puntos={puntos} inicial={null} onGuardado={() => hecho("Peligro guardado.")} onCancelar={() => setEditando(null)} onError={setError} />
              )}
              {cargando && peligros.length === 0 && <p className="text-sm text-slate-500">Cargando…</p>}
              {!cargando && peligros.length === 0 && (
                <p className="text-sm text-slate-500">El plan está vacío. Agregá los peligros a mano o empezá con la plantilla de tu rubro.</p>
              )}
              <div className="space-y-4">
                {porEtapa.map(([etapa, lista]) => (
                  <div key={etapa}>
                    <h3 className="mb-1 text-sm font-semibold text-slate-800">{etapa}</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                            <th className="p-2">Tipo</th>
                            <th className="p-2">Peligro</th>
                            <th className="p-2">Riesgo</th>
                            <th className="p-2">Medida de control</th>
                            <th className="p-2">Árbol de decisión</th>
                            {canWrite && <th className="no-print p-2" />}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {lista.map((p) =>
                            editando !== "nuevo" && editando?.id === p.id ? (
                              <tr key={p.id}>
                                <td colSpan={canWrite ? 6 : 5} className="p-2">
                                  <FormPeligro plantId={plant.id} puntos={puntos} inicial={p} onGuardado={() => hecho("Peligro actualizado.")} onCancelar={() => setEditando(null)} onError={setError} />
                                </td>
                              </tr>
                            ) : (
                              <FilaPeligro key={p.id} p={p} canWrite={canWrite} onEditar={() => setEditando(p)} plantId={plant.id} onHecho={hecho} onError={setError} />
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {canWrite && <Plantilla plantId={plant.id} onHecho={hecho} onError={setError} />}
          </>
        )}
      </main>
    </div>
  );
}

function TarjetaPcc({ p, punto, estado }: { p: PeligroHaccp; punto: Checkpoint | null; estado: EstadoPcc | null }) {
  const alerta = !punto || (estado && (estado.fuera > 0 || estado.capasAbiertas > 0 || estado.registros === 0));
  return (
    <div className={`rounded-lg border p-3 text-sm ${alerta ? "border-amber-200 bg-amber-50/40" : "border-emerald-200 bg-emerald-50/40"}`}>
      <p className="font-semibold text-slate-900">
        {p.pcc_codigo || "PCC"} · {p.etapa}
      </p>
      <p className="text-xs text-slate-600">
        {TIPO_PELIGRO_LABEL[p.tipo]}: {p.peligro}
      </p>
      <dl className="mt-2 space-y-1 text-xs">
        <div>
          <dt className="inline font-semibold text-slate-700">Límite crítico: </dt>
          <dd className="inline text-slate-700">{p.limite_critico}</dd>
        </div>
        {p.monitoreo && (
          <div>
            <dt className="inline font-semibold text-slate-700">Monitoreo: </dt>
            <dd className="inline text-slate-700">{p.monitoreo}</dd>
          </div>
        )}
        {p.accion_correctiva && (
          <div>
            <dt className="inline font-semibold text-slate-700">Acción correctiva: </dt>
            <dd className="inline text-slate-700">{p.accion_correctiva}</dd>
          </div>
        )}
        {p.verificacion && (
          <div>
            <dt className="inline font-semibold text-slate-700">Verificación: </dt>
            <dd className="inline text-slate-700">{p.verificacion}</dd>
          </div>
        )}
      </dl>
      <div className="mt-2 border-t border-slate-200 pt-2 text-xs">
        {!punto ? (
          <p className="flex items-center gap-1 text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" /> Sin punto de control con QR vinculado. Editalo y elegí uno (se crean en Ajustes).
          </p>
        ) : (
          <>
            <p className="text-slate-700">
              Punto: <strong>{punto.name}</strong> ({TIPO_LABEL[punto.control_type]}
              {punto.control_type === "temperature" && (punto.min_temp !== null || punto.max_temp !== null)
                ? `, ${punto.min_temp ?? "—"} a ${punto.max_temp ?? "—"} °C`
                : ""}
              )
            </p>
            {estado && (
              <p className={estado.fuera > 0 || estado.capasAbiertas > 0 ? "text-amber-800" : "text-slate-600"}>
                {estado.registros} registros, {estado.fuera} fuera de límite, {estado.capasAbiertas} CAPA
                {estado.capasAbiertas === 1 ? "" : "s"} abierta{estado.capasAbiertas === 1 ? "" : "s"}.
                {estado.ultimo ? ` Último: ${formatDateTimeAR(estado.ultimo)}.` : " Sin registros en el período."}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function FilaPeligro({
  p,
  canWrite,
  onEditar,
  plantId,
  onHecho,
  onError,
}: {
  p: PeligroHaccp;
  canWrite: boolean;
  onEditar: () => void;
  plantId: string;
  onHecho: (t: string) => void;
  onError: (t: string) => void;
}) {
  const r = riesgo(p);
  const res = arbol(p);
  const [quitando, setQuitando] = useState(false);
  const quitar = async () => {
    if (!confirm(`¿Quitar "${p.peligro}" del plan? Queda en el historial de versiones aprobadas.`)) return;
    setQuitando(true);
    try {
      await llamar({ accion: "quitar", plantId, id: p.id });
      onHecho("Peligro quitado del plan.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "No se pudo quitar");
      setQuitando(false);
    }
  };
  return (
    <tr className="align-top">
      <td className="whitespace-nowrap p-2">{TIPO_PELIGRO_LABEL[p.tipo]}</td>
      <td className="p-2">
        {p.peligro}
        {p.producto && <span className="block text-[11px] text-slate-500">{p.producto}</span>}
      </td>
      <td className="whitespace-nowrap p-2">
        <span className={`rounded px-1.5 py-0.5 font-semibold ${colorRiesgo(r)}`}>{r}</span>
        <span className="block text-[11px] text-slate-500">
          S {NIVEL_LABEL[p.severidad]} · P {NIVEL_LABEL[p.probabilidad]}
        </span>
      </td>
      <td className="p-2">{p.medida_control ?? "—"}</td>
      <td className="p-2">
        {!esSignificativo(p) && res.pcc === null ? (
          <span className="text-slate-500">No significativo: se controla con BPM</span>
        ) : res.pcc === true ? (
          <span className="font-semibold text-red-700">{p.pcc_codigo || "PCC"}</span>
        ) : res.pcc === false ? (
          <span className="text-slate-600">No es PCC</span>
        ) : (
          <span className="font-semibold text-amber-700">Faltan respuestas</span>
        )}
      </td>
      {canWrite && (
        <td className="no-print whitespace-nowrap p-2 text-right">
          <button onClick={onEditar} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="Editar" aria-label="Editar">
            <Pencil className="h-4 w-4" />
          </button>
          <button onClick={quitar} disabled={quitando} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="Quitar del plan" aria-label="Quitar del plan">
            <Trash2 className="h-4 w-4" />
          </button>
        </td>
      )}
    </tr>
  );
}

function SiNo({ valor, onCambio }: { valor: boolean | null; onCambio: (v: boolean) => void }) {
  const clase = (activo: boolean) =>
    `rounded-lg border px-3 py-1 text-xs font-semibold ${activo ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`;
  return (
    <div className="flex gap-1">
      <button type="button" className={clase(valor === true)} onClick={() => onCambio(true)}>
        Sí
      </button>
      <button type="button" className={clase(valor === false)} onClick={() => onCambio(false)}>
        No
      </button>
    </div>
  );
}

function FormPeligro({
  plantId,
  puntos,
  inicial,
  onGuardado,
  onCancelar,
  onError,
}: {
  plantId: string;
  puntos: Checkpoint[];
  inicial: PeligroHaccp | null;
  onGuardado: () => void;
  onCancelar: () => void;
  onError: (t: string) => void;
}) {
  const [f, setF] = useState({
    producto: inicial?.producto ?? "",
    etapa: inicial?.etapa ?? "",
    orden: String(inicial?.orden ?? ""),
    tipo: (inicial?.tipo ?? "biologico") as TipoPeligro,
    peligro: inicial?.peligro ?? "",
    severidad: inicial?.severidad ?? 2,
    probabilidad: inicial?.probabilidad ?? 2,
    medidaControl: inicial?.medida_control ?? "",
    p1: inicial?.p1 ?? null,
    p2: inicial?.p2 ?? null,
    p3: inicial?.p3 ?? null,
    p4: inicial?.p4 ?? null,
    pccCodigo: inicial?.pcc_codigo ?? "",
    limiteCritico: inicial?.limite_critico ?? "",
    checkpointId: inicial?.checkpoint_id ?? "",
    monitoreo: inicial?.monitoreo ?? "",
    accionCorrectiva: inicial?.accion_correctiva ?? "",
    verificacion: inicial?.verificacion ?? "",
  });
  const [guardando, setGuardando] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const res = arbol(f);
  const significativo = f.severidad * f.probabilidad >= 4;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    try {
      await llamar({ accion: "guardar", plantId, peligro: { ...f, id: inicial?.id } });
      onGuardado();
    } catch (er) {
      onError(er instanceof Error ? er.message : "No se pudo guardar");
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} className="no-print mb-4 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/30 p-4">
      <div className="grid gap-2 sm:grid-cols-[2fr_2fr_1fr]">
        <label className="text-xs text-slate-600">
          Etapa del proceso
          <input className={input} value={f.etapa} onChange={(e) => set("etapa", e.target.value)} placeholder="Pasteurización" required maxLength={120} />
        </label>
        <label className="text-xs text-slate-600">
          Producto o línea (opcional)
          <input className={input} value={f.producto} onChange={(e) => set("producto", e.target.value)} placeholder="Queso cremoso" maxLength={120} />
        </label>
        <label className="text-xs text-slate-600">
          Orden
          <input className={input} value={f.orden} onChange={(e) => set("orden", e.target.value)} inputMode="numeric" placeholder="10" />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_3fr]">
        <label className="text-xs text-slate-600">
          Tipo
          <select className={input} value={f.tipo} onChange={(e) => set("tipo", e.target.value as TipoPeligro)}>
            {Object.entries(TIPO_PELIGRO_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Peligro
          <input className={input} value={f.peligro} onChange={(e) => set("peligro", e.target.value)} placeholder="Supervivencia de Listeria por tratamiento insuficiente" required maxLength={300} />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_3fr]">
        <label className="text-xs text-slate-600">
          Severidad
          <select className={input} value={f.severidad} onChange={(e) => set("severidad", Number(e.target.value))}>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {NIVEL_LABEL[n]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Probabilidad
          <select className={input} value={f.probabilidad} onChange={(e) => set("probabilidad", Number(e.target.value))}>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {NIVEL_LABEL[n]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Medida de control
          <input className={input} value={f.medidaControl} onChange={(e) => set("medidaControl", e.target.value)} maxLength={500} />
        </label>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          Árbol de decisión{" "}
          <span className={`ml-1 rounded px-1.5 py-0.5 ${colorRiesgo(f.severidad * f.probabilidad)}`}>riesgo {f.severidad * f.probabilidad}</span>
        </p>
        {!significativo && (
          <p className="mb-2 text-xs text-slate-500">Con riesgo menor a 4 el peligro no es significativo: alcanza con las BPM. Podés responder igual.</p>
        )}
        <div className="space-y-2">
          {PREGUNTAS.filter((_, i) => i < res.hasta).map((q, i) => (
            <div key={q.clave} className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-800">
                  P{i + 1}. {q.texto}
                </p>
                <p className="text-[11px] text-slate-500">{q.ayuda}</p>
              </div>
              <SiNo valor={f[q.clave]} onCambio={(v) => set(q.clave, v)} />
            </div>
          ))}
        </div>
        <p className={`mt-2 text-sm font-semibold ${res.pcc === true ? "text-red-700" : res.pcc === false ? "text-slate-700" : "text-amber-700"}`}>{res.texto}</p>
      </div>

      {res.pcc === true && (
        <div className="grid gap-2 rounded-lg border border-red-200 bg-white p-3 sm:grid-cols-2">
          <label className="text-xs text-slate-600">
            Código del PCC
            <input className={input} value={f.pccCodigo} onChange={(e) => set("pccCodigo", e.target.value)} placeholder="PCC 1" maxLength={20} />
          </label>
          <label className="text-xs text-slate-600">
            Punto de control con QR que lo monitorea
            <select className={input} value={f.checkpointId} onChange={(e) => set("checkpointId", e.target.value)}>
              <option value="">Sin vincular</option>
              {puntos
                .filter((c) => c.control_type !== "capa")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({TIPO_LABEL[c.control_type]})
                  </option>
                ))}
            </select>
          </label>
          <label className="text-xs text-slate-600 sm:col-span-2">
            Límite crítico
            <input className={input} value={f.limiteCritico} onChange={(e) => set("limiteCritico", e.target.value)} placeholder="72 °C durante 15 s como mínimo" required maxLength={500} />
          </label>
          <label className="text-xs text-slate-600 sm:col-span-2">
            Monitoreo (qué, cómo, cada cuánto y quién)
            <input className={input} value={f.monitoreo} onChange={(e) => set("monitoreo", e.target.value)} maxLength={500} />
          </label>
          <label className="text-xs text-slate-600 sm:col-span-2">
            Acción correctiva
            <input className={input} value={f.accionCorrectiva} onChange={(e) => set("accionCorrectiva", e.target.value)} maxLength={500} />
          </label>
          <label className="text-xs text-slate-600 sm:col-span-2">
            Verificación
            <input className={input} value={f.verificacion} onChange={(e) => set("verificacion", e.target.value)} maxLength={500} />
          </label>
          <p className="text-[11px] text-slate-500 sm:col-span-2">
            Si el punto es de temperatura, sus mínimo y máximo en Ajustes tienen que coincidir con el límite crítico: así un
            registro fuera de límite abre la CAPA crítica del PCC.
          </p>
        </div>
      )}

      <div className="flex gap-2">
        <button disabled={guardando} className={`${boton} bg-emerald-600 text-white`}>
          {guardando ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" onClick={onCancelar} className={`${boton} border border-slate-200 bg-white text-slate-700`}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Versiones({
  plantId,
  vigente,
  versiones,
  cambios,
  pendientesArbol,
  canWrite,
  hayPeligros,
  onHecho,
  onError,
}: {
  plantId: string;
  vigente: VersionHaccp | null;
  versiones: VersionHaccp[];
  cambios: boolean;
  pendientesArbol: number;
  canWrite: boolean;
  hayPeligros: boolean;
  onHecho: (t: string) => void;
  onError: (t: string) => void;
}) {
  const [notas, setNotas] = useState("");
  const [aprobando, setAprobando] = useState(false);
  const aprobar = async () => {
    if (!confirm("¿Aprobar el plan HACCP tal como está? Queda una versión fija con tu nombre, fecha y hora.")) return;
    setAprobando(true);
    try {
      const r = await llamar({ accion: "aprobar", plantId, notas });
      setNotas("");
      onHecho(`Plan aprobado: versión ${r.version}.`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "No se pudo aprobar");
    } finally {
      setAprobando(false);
    }
  };
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-sm">
          {vigente ? (
            <p className="flex items-center gap-1.5 text-slate-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Versión {vigente.version} aprobada por {vigente.aprobado_por_nombre} el {formatDateAR(vigente.created_at)} ({vigente.peligros} peligros, {vigente.pcc} PCC).
            </p>
          ) : (
            <p className="text-slate-700">El plan todavía no tiene una versión aprobada.</p>
          )}
          {vigente && <p className="mt-0.5 font-mono text-[11px] text-slate-500">SHA-256 {vigente.sha256.slice(0, 16)}…</p>}
          {cambios && hayPeligros && (
            <p className="mt-1 flex items-center gap-1 text-amber-800">
              <AlertTriangle className="h-4 w-4" /> Hay cambios sin aprobar.
            </p>
          )}
          {pendientesArbol > 0 && (
            <p className="mt-1 text-amber-800">
              Faltan respuestas del árbol en {pendientesArbol} peligro{pendientesArbol === 1 ? "" : "s"} significativo{pendientesArbol === 1 ? "" : "s"}.
            </p>
          )}
        </div>
        {canWrite && cambios && hayPeligros && (
          <div className="no-print flex w-full flex-wrap gap-2 sm:w-auto">
            <input className={`${input} sm:w-64`} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Qué cambió (opcional)" maxLength={1000} />
            <button onClick={aprobar} disabled={aprobando || pendientesArbol > 0} className={`${boton} bg-slate-900 text-white`}>
              {aprobando ? "Aprobando…" : "Aprobar versión"}
            </button>
          </div>
        )}
      </div>
      {versiones.length > 1 && (
        <details className="mt-3 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold">Versiones anteriores</summary>
          <ul className="mt-1 space-y-0.5">
            {versiones.slice(1).map((v) => (
              <li key={v.id}>
                Versión {v.version}: {formatDateAR(v.created_at)}, {v.aprobado_por_nombre}, {v.peligros} peligros, {v.pcc} PCC
                {v.notas ? `. ${v.notas}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Plantilla({ plantId, onHecho, onError }: { plantId: string; onHecho: (t: string) => void; onError: (t: string) => void }) {
  const [rubro, setRubro] = useState(RUBROS_HACCP[0].id);
  const [producto, setProducto] = useState("");
  const [cargando, setCargando] = useState(false);
  const lista = useMemo(() => plantillaHaccp(rubro), [rubro]);
  const [elegidos, setElegidos] = useState<Set<number>>(() => new Set(lista.map((_, i) => i)));
  useEffect(() => setElegidos(new Set(lista.map((_, i) => i))), [lista]);
  const alternar = (i: number) =>
    setElegidos((x) => {
      const n = new Set(x);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  const cargar = async () => {
    setCargando(true);
    try {
      const r = await llamar({ accion: "plantilla", plantId, rubro, producto, indices: [...elegidos] });
      onHecho(`Se agregaron ${r.agregados} peligros sugeridos. Revisalos, adaptalos a tu proceso (podés editar o desactivar cada uno) y vinculá cada PCC a su punto de control.`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "No se pudo cargar la plantilla");
    } finally {
      setCargando(false);
    }
  };
  return (
    <section className="no-print rounded-xl border border-dashed border-slate-300 bg-white p-5">
      <h2 className="mb-1 font-semibold text-slate-900">Empezar con una plantilla</h2>
      <p className="mb-3 text-xs text-slate-500">
        Hay {RUBROS_HACCP.length} rubros con peligros típicos y una respuesta sugerida al árbol. Elegí cuáles te sirven: después
        cada uno se edita como cualquier otro peligro (etapa, límites, medidas) o se desactiva. Son un punto de partida: el
        Director Técnico los adapta a su proceso validado y aprueba el plan.{" "}
        <Link href="/configuracion" className="font-semibold text-emerald-700 hover:underline">
          Los puntos de control con QR se crean en Ajustes
        </Link>
        .
      </p>
      <div className="flex flex-wrap gap-2">
        <select className={`${input} sm:w-80`} value={rubro} onChange={(e) => setRubro(e.target.value as typeof rubro)}>
          {RUBROS_HACCP.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nombre}
            </option>
          ))}
        </select>
        <input className={`${input} sm:w-56`} value={producto} onChange={(e) => setProducto(e.target.value)} placeholder="Producto (opcional)" maxLength={120} />
      </div>
      <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
        {lista.map((x, i) => {
          const pcc = x.respuestas ? arbol(respuestasUsadas(x.respuestas)).pcc === true : false;
          return (
            <li key={i}>
              <label className="flex cursor-pointer items-start gap-2 px-3 py-2 hover:bg-slate-50">
                <input type="checkbox" className="mt-0.5" checked={elegidos.has(i)} onChange={() => alternar(i)} />
                <span className="flex-1">
                  <span className="font-semibold text-slate-800">{x.etapa}</span>
                  <span className="text-slate-500"> · {TIPO_PELIGRO_LABEL[x.tipo]}</span>
                  {pcc && <span className="ml-1 rounded bg-red-50 px-1 font-semibold text-red-700">PCC sugerido</span>}
                  <span className="block text-slate-600">{x.peligro}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={cargar} disabled={cargando || elegidos.size === 0} className={`${boton} bg-slate-900 text-white`}>
          {cargando ? "Cargando…" : `Agregar ${elegidos.size} ${elegidos.size === 1 ? "peligro" : "peligros"}`}
        </button>
        <button type="button" onClick={() => setElegidos(elegidos.size === lista.length ? new Set() : new Set(lista.map((_, i) => i)))} className="text-xs font-semibold text-emerald-700 hover:underline">
          {elegidos.size === lista.length ? "Desmarcar todos" : "Marcar todos"}
        </button>
      </div>
    </section>
  );
}
