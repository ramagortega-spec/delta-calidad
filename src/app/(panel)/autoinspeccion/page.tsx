"use client";

// Autoinspección BPM: recorrida con una lista fija por sección (cumple, cumple parcialmente, no
// cumple, no aplica), con observación, oportunidad de mejora o mejora observada en cada ítem,
// puntaje en vivo con los límites de aceptación que define el responsable, contador de cuántas
// veces se repitió cada hallazgo y una CAPA solo con lo que el responsable elige. Abajo, el historial.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ListChecks, Printer, Repeat, SlidersHorizontal } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { formatDateAR } from "@/lib/format";
import { hoyAR } from "@/lib/saldos";
import {
  CONFIG_DEFECTO,
  evaluar,
  ITEMS,
  limpiarConfig,
  NOTAS_ITEM,
  repeticiones,
  RESPUESTA_LABEL,
  SECCIONES,
  SEMAFORO_CLASE,
  SEMAFORO_LABEL,
  type Autoinspeccion,
  type ConfigAutoinspeccion,
  type Respuesta,
  type RespuestaItem,
  type Respuestas,
} from "@/lib/autoinspeccion";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const boton = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60";
const fechaCorta = (iso: string) => formatDateAR(`${iso}T12:00:00Z`);

const OPCIONES: { r: Respuesta; label: string; activo: string }[] = [
  { r: "cumple", label: "Cumple", activo: "border-emerald-600 bg-emerald-600 text-white" },
  { r: "cumple_parcial", label: "Cumple parcialmente", activo: "border-amber-500 bg-amber-500 text-white" },
  { r: "no_cumple", label: "No cumple", activo: "border-red-600 bg-red-600 text-white" },
  { r: "no_aplica", label: "No aplica", activo: "border-slate-500 bg-slate-500 text-white" },
];

const COLOR_R: Record<Respuesta, string> = {
  cumple: "text-slate-700",
  cumple_parcial: "text-amber-700",
  no_cumple: "text-red-700",
  no_aplica: "text-slate-500",
};

function Contador({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span
      className="ml-1 inline-flex items-center gap-0.5 rounded bg-violet-50 px-1 text-[11px] font-semibold text-violet-700"
      title="Veces que este ítem no cumplió o cumplió parcialmente en las autoinspecciones anteriores"
    >
      <Repeat className="h-3 w-3" aria-hidden="true" /> {n} {n === 1 ? "vez antes" : "veces antes"}
    </span>
  );
}

export default function AutoinspeccionPage() {
  const { plant, canWrite } = usePlant();
  const [historial, setHistorial] = useState<Autoinspeccion[]>([]);
  const [config, setConfig] = useState<ConfigAutoinspeccion>(CONFIG_DEFECTO);
  const [configActiva, setConfigActiva] = useState(true);
  const [sinMigracion, setSinMigracion] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const [limites, setLimites] = useState(false);
  const [verId, setVerId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!plant) return;
    const [{ data, error: e }, conf] = await Promise.all([
      supabase
        .from("autoinspecciones")
        .select("*")
        .eq("plant_id", plant.id)
        .order("fecha", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("autoinspeccion_config").select("*").eq("plant_id", plant.id).maybeSingle(),
    ]);
    setSinMigracion(!!e);
    setHistorial((data ?? []) as Autoinspeccion[]);
    setConfigActiva(!conf.error);
    setConfig(conf.data ? limpiarConfig(conf.data) : CONFIG_DEFECTO);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const veces = useMemo(() => repeticiones(historial), [historial]);

  if (!plant) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
      </div>
    );
  }

  const ver = historial.find((h) => h.id === verId) ?? null;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-slate-500" />
              <h1 className="text-lg font-semibold text-slate-900">Autoinspección BPM</h1>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Una recorrida por la planta con {ITEMS.length} ítems. El puntaje es lo que cumple sobre lo que aplica (un parcial
              suma el {config.valorParcial}%): verde desde {config.umbralVerde}, amarillo desde {config.umbralAmarillo}, rojo
              debajo.{config.criticoImpideVerde ? " Un ítem crítico que no cumple impide el verde." : ""}
            </p>
          </div>
          {canWrite && !sinMigracion && (
            <div className="no-print flex flex-wrap gap-2">
              <button
                onClick={() => { setLimites((x) => !x); setNueva(false); }}
                className={`${boton} border border-slate-200 bg-white text-slate-700`}
              >
                <SlidersHorizontal className="h-4 w-4" /> Límites de aceptación
              </button>
              {!nueva && (
                <button onClick={() => { setNueva(true); setLimites(false); setVerId(null); setAviso(null); }} className={`${boton} bg-emerald-600 text-white`}>
                  Nueva autoinspección
                </button>
              )}
            </div>
          )}
        </div>

        {sinMigracion && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Esta sección todavía no está activa: falta aplicar la migración 20261228_autoinspeccion_bpm.sql en Supabase.
          </p>
        )}
        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {aviso && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}

        {limites && (
          <Limites
            plantId={plant.id}
            inicial={config}
            activa={configActiva}
            onCerrar={() => setLimites(false)}
            onError={setError}
            onGuardado={(c) => {
              setConfig(c);
              setLimites(false);
              setError(null);
              setAviso("Límites de aceptación guardados. Se aplican a las próximas autoinspecciones; las anteriores conservan los suyos.");
            }}
          />
        )}

        {nueva && (
          <Formulario
            plantId={plant.id}
            config={config}
            veces={veces}
            onCancelar={() => setNueva(false)}
            onError={setError}
            onGuardado={(texto) => {
              setNueva(false);
              setError(null);
              setAviso(texto);
              cargar();
            }}
          />
        )}

        {ver && <Detalle a={ver} veces={repeticiones(historial.filter((h) => h.fecha < ver.fecha || (h.fecha === ver.fecha && h.created_at < ver.created_at)))} onCerrar={() => setVerId(null)} />}

        {!sinMigracion && <Recurrentes veces={veces} total={historial.length} />}

        {!sinMigracion && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 font-semibold text-slate-900">Historial</h2>
            {historial.length === 0 && <p className="text-sm text-slate-500">Todavía no hay autoinspecciones.</p>}
            <ul className="divide-y divide-slate-100">
              {historial.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="text-slate-900">
                      {fechaCorta(h.fecha)}
                      {h.sector ? ` · ${h.sector}` : ""}
                    </p>
                    <p className="text-xs text-slate-500">
                      {h.realizada_por_nombre} · {h.no_cumple} no cumple
                      {h.cumple_parcial ? `, ${h.cumple_parcial} parcial${h.cumple_parcial === 1 ? "" : "es"}` : ""}
                      {h.criticos_no_cumple > 0 ? ` (${h.criticos_no_cumple} crítico${h.criticos_no_cumple === 1 ? "" : "s"})` : ""}
                      {h.capa_id ? " · CAPA abierta" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {h.semaforo && (
                      <span className={`rounded px-2 py-0.5 text-xs font-semibold ${SEMAFORO_CLASE[h.semaforo]}`}>
                        {h.puntaje}% · {SEMAFORO_LABEL[h.semaforo]}
                      </span>
                    )}
                    <button onClick={() => { setVerId(h.id); setNueva(false); }} className="text-xs font-semibold text-emerald-700 hover:underline">
                      Ver
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

/** Ítems que más se repiten en el historial cargado. */
function Recurrentes({ veces, total }: { veces: Record<string, number>; total: number }) {
  const lista = ITEMS.filter((i) => (veces[i.id] ?? 0) >= 2).sort((a, b) => veces[b.id] - veces[a.id]).slice(0, 8);
  if (lista.length === 0) return null;
  return (
    <section className="rounded-xl border border-violet-200 bg-white p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
        <Repeat className="h-4 w-4 text-violet-600" /> Lo que se repite
      </h2>
      <p className="mb-2 text-xs text-slate-500">Ítems que no cumplieron o cumplieron parcialmente más de una vez en las últimas {total} autoinspecciones.</p>
      <ul className="space-y-1 text-sm">
        {lista.map((i) => (
          <li key={i.id} className="flex justify-between gap-3">
            <span className="text-slate-700">
              <span className="text-slate-500">{i.seccion}:</span> {i.texto}
            </span>
            <span className="whitespace-nowrap font-semibold text-violet-700">{veces[i.id]} veces</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Limites({
  plantId,
  inicial,
  activa,
  onCerrar,
  onError,
  onGuardado,
}: {
  plantId: string;
  inicial: ConfigAutoinspeccion;
  activa: boolean;
  onCerrar: () => void;
  onError: (t: string) => void;
  onGuardado: (c: ConfigAutoinspeccion) => void;
}) {
  const [c, setC] = useState<ConfigAutoinspeccion>(inicial);
  const [guardando, setGuardando] = useState(false);
  const num = (k: "umbralVerde" | "umbralAmarillo" | "valorParcial" | "repeticionesCapa", v: string) => setC((x) => ({ ...x, [k]: Number(v) }));
  const guardar = async () => {
    setGuardando(true);
    const r = await fetch("/api/autoinspeccion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "config", plantId, config: c }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => null) : null;
    setGuardando(false);
    if (!r?.ok) {
      onError(data?.error ?? "No hay conexión. Probá de nuevo.");
      return;
    }
    onGuardado(limpiarConfig(data.config));
  };
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="font-semibold text-slate-900">Límites de aceptación</h2>
        <p className="text-xs text-slate-500">
          Los define el responsable de calidad de la planta. Cada autoinspección guarda los límites con los que se calificó, así
          que cambiarlos no altera el historial.
        </p>
      </div>
      {!activa && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Para guardar límites propios falta aplicar la migración 20261230_mejoras_feedback.sql en Supabase. Mientras tanto se usan
          los de siempre (85 y 70).
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-600">
          Verde desde (%)
          <input className={input} type="number" min={1} max={100} value={c.umbralVerde} onChange={(e) => num("umbralVerde", e.target.value)} />
        </label>
        <label className="text-xs text-slate-600">
          Amarillo desde (%) · debajo es rojo
          <input className={input} type="number" min={0} max={99} value={c.umbralAmarillo} onChange={(e) => num("umbralAmarillo", e.target.value)} />
        </label>
        <label className="text-xs text-slate-600">
          Un &quot;cumple parcialmente&quot; vale (% de un cumple)
          <input className={input} type="number" min={0} max={100} value={c.valorParcial} onChange={(e) => num("valorParcial", e.target.value)} />
        </label>
        <label className="text-xs text-slate-600">
          Sugerir para la CAPA desde la repetición número
          <input className={input} type="number" min={1} max={20} value={c.repeticionesCapa} onChange={(e) => num("repeticionesCapa", e.target.value)} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={c.criticoImpideVerde} onChange={(e) => setC((x) => ({ ...x, criticoImpideVerde: e.target.checked }))} />
        Un ítem crítico que no cumple impide el verde
      </label>
      <details className="rounded-lg border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">Criterio de aceptación de cada ítem (opcional)</summary>
        <p className="mt-1 text-xs text-slate-500">
          Qué tiene que verse para marcar &quot;cumple&quot;. Por ejemplo: &quot;cloro libre entre 0,2 y 2 ppm&quot;. Se muestra debajo del
          ítem durante la recorrida.
        </p>
        {SECCIONES.map((s) => (
          <div key={s.id} className="mt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{s.nombre}</h3>
            {s.items.map((i) => (
              <label key={i.id} className="mt-1 block text-xs text-slate-700">
                {i.texto}
                <input
                  className={`${input} mt-0.5`}
                  value={c.criterios[i.id] ?? ""}
                  maxLength={300}
                  onChange={(e) => setC((x) => ({ ...x, criterios: { ...x.criterios, [i.id]: e.target.value } }))}
                />
              </label>
            ))}
          </div>
        ))}
      </details>
      <div className="flex gap-2">
        <button onClick={guardar} disabled={guardando || !activa} className={`${boton} bg-emerald-600 text-white`}>
          {guardando ? "Guardando…" : "Guardar límites"}
        </button>
        <button onClick={onCerrar} className={`${boton} border border-slate-200 bg-white text-slate-700`}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

function Formulario({
  plantId,
  config,
  veces,
  onCancelar,
  onError,
  onGuardado,
}: {
  plantId: string;
  config: ConfigAutoinspeccion;
  veces: Record<string, number>;
  onCancelar: () => void;
  onError: (t: string) => void;
  onGuardado: (t: string) => void;
}) {
  const [fecha, setFecha] = useState(hoyAR());
  const [sector, setSector] = useState("");
  const [respuestas, setRespuestas] = useState<Respuestas>({});
  const [notasAbiertas, setNotasAbiertas] = useState<Record<string, Set<string>>>({});
  const [observaciones, setObservaciones] = useState("");
  const [oportunidades, setOportunidades] = useState("");
  const [mejoras, setMejoras] = useState("");
  const [abrirCapa, setAbrirCapa] = useState(true);
  // Qué va a la CAPA: undefined = sin tocar (se sugiere); true/false = lo eligió el responsable.
  const [eleccionCapa, setEleccionCapa] = useState<Record<string, boolean>>({});
  const [guardando, setGuardando] = useState(false);
  const res = useMemo(() => evaluar(respuestas, config), [respuestas, config]);

  // Sugerencia: va a la CAPA lo que no cumple, y lo parcial que llega a la repetición definida.
  const sugerido = (id: string, r: Respuesta) => r === "no_cumple" || (veces[id] ?? 0) + 1 >= config.repeticionesCapa;
  const enCapa = res.fallas.filter((f) => eleccionCapa[f.id] ?? sugerido(f.id, f.r));

  const responder = (id: string, r: Respuesta) => setRespuestas((x) => ({ ...x, [id]: { ...x[id], r } }));
  const anotar = (id: string, clave: "obs" | "om" | "mo", t: string) =>
    setRespuestas((x) => ({ ...x, [id]: { ...(x[id] ?? { r: "cumple" }), [clave]: t } as RespuestaItem }));
  const abrirNota = (id: string, clave: string) =>
    setNotasAbiertas((x) => ({ ...x, [id]: new Set([...(x[id] ?? []), clave]) }));
  const todoCumple = (seccionId: string) =>
    setRespuestas((x) => {
      const out = { ...x };
      for (const i of SECCIONES.find((s) => s.id === seccionId)?.items ?? []) if (!out[i.id]?.r) out[i.id] = { ...out[i.id], r: "cumple" };
      return out;
    });
  const soloRepetidos = () =>
    setEleccionCapa(Object.fromEntries(res.fallas.map((f) => [f.id, (veces[f.id] ?? 0) + 1 >= config.repeticionesCapa])));

  const guardar = async () => {
    setGuardando(true);
    const r = await fetch("/api/autoinspeccion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plantId,
        fecha,
        sector,
        respuestas,
        observaciones,
        oportunidadesMejora: oportunidades,
        mejorasObservadas: mejoras,
        abrirCapa: abrirCapa && enCapa.length > 0,
        capaItems: enCapa.map((f) => f.id),
      }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => null) : null;
    setGuardando(false);
    if (!r?.ok) {
      onError(data?.error ?? "No hay conexión. Probá de nuevo.");
      return;
    }
    onGuardado(
      `Autoinspección guardada: ${data.puntaje}%${data.capaId ? `. Se abrió una CAPA con ${enCapa.length} ${enCapa.length === 1 ? "hallazgo" : "hallazgos"}.` : "."}`
    );
  };

  return (
    <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-5">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-600">
          Fecha
          <input className={input} type="date" value={fecha} max={hoyAR()} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className="text-xs text-slate-600">
          Sector (opcional)
          <input className={input} value={sector} onChange={(e) => setSector(e.target.value)} placeholder="Toda la planta" maxLength={120} />
        </label>
      </div>

      {SECCIONES.map((s) => (
        <div key={s.id}>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">{s.nombre}</h3>
            <button type="button" onClick={() => todoCumple(s.id)} className="text-xs font-semibold text-emerald-700 hover:underline">
              Marcar lo que falta como cumple
            </button>
          </div>
          <ul className="space-y-2">
            {s.items.map((i) => {
              const actual = respuestas[i.id];
              const abiertas = notasAbiertas[i.id] ?? new Set<string>();
              return (
                <li key={i.id} className="rounded-lg border border-slate-200 p-2">
                  <p className="text-sm text-slate-800">
                    {i.texto}
                    {i.critico && <span className="ml-1 rounded bg-red-50 px-1 text-[11px] font-semibold text-red-700">Crítico</span>}
                    <Contador n={veces[i.id] ?? 0} />
                  </p>
                  {config.criterios[i.id] && <p className="text-xs text-slate-500">Criterio: {config.criterios[i.id]}</p>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {OPCIONES.map((o) => (
                      <button
                        key={o.r}
                        type="button"
                        onClick={() => responder(i.id, o.r)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${actual?.r === o.r ? o.activo : "border-slate-300 bg-white text-slate-700"}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {NOTAS_ITEM.map(({ clave, label }) =>
                    abiertas.has(clave) || actual?.[clave] || (clave === "obs" && (actual?.r === "no_cumple" || actual?.r === "cumple_parcial")) ? (
                      <input
                        key={clave}
                        className={`${input} mt-1`}
                        value={actual?.[clave] ?? ""}
                        onChange={(e) => anotar(i.id, clave, e.target.value)}
                        placeholder={`${label} (opcional)`}
                        aria-label={label}
                        maxLength={300}
                      />
                    ) : null
                  )}
                  <div className="mt-1 flex flex-wrap gap-3">
                    {NOTAS_ITEM.filter(
                      ({ clave }) =>
                        !abiertas.has(clave) && !actual?.[clave] && !(clave === "obs" && (actual?.r === "no_cumple" || actual?.r === "cumple_parcial"))
                    ).map(({ clave, label }) => (
                      <button key={clave} type="button" onClick={() => abrirNota(i.id, clave)} className="text-[11px] font-semibold text-slate-500 hover:text-emerald-700">
                        + {label}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-slate-600">
          Observaciones generales
          <textarea className={input} rows={3} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} maxLength={2000} />
        </label>
        <label className="block text-xs text-slate-600">
          Oportunidades de mejora
          <textarea className={input} rows={3} value={oportunidades} onChange={(e) => setOportunidades(e.target.value)} maxLength={2000} />
        </label>
        <label className="block text-xs text-slate-600">
          Mejoras observadas desde la última recorrida
          <textarea className={input} rows={3} value={mejoras} onChange={(e) => setMejoras(e.target.value)} maxLength={2000} />
        </label>
      </div>

      {res.fallas.length > 0 && (
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" checked={abrirCapa} onChange={(e) => setAbrirCapa(e.target.checked)} />
              Abrir una CAPA con los hallazgos marcados
            </label>
            {abrirCapa && (
              <div className="flex gap-3 text-xs">
                <button type="button" onClick={soloRepetidos} className="font-semibold text-violet-700 hover:underline">
                  Solo lo que se repite ({config.repeticionesCapa}.ª vez o más)
                </button>
                <button type="button" onClick={() => setEleccionCapa(Object.fromEntries(res.fallas.map((f) => [f.id, true])))} className="font-semibold text-emerald-700 hover:underline">
                  Todo
                </button>
              </div>
            )}
          </div>
          {abrirCapa && (
            <ul className="mt-2 space-y-1">
              {res.fallas.map((f) => (
                <li key={f.id}>
                  <label className="flex items-start gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={eleccionCapa[f.id] ?? sugerido(f.id, f.r)}
                      onChange={(e) => setEleccionCapa((x) => ({ ...x, [f.id]: e.target.checked }))}
                    />
                    <span>
                      <span className={f.r === "no_cumple" ? "font-semibold text-red-700" : "font-semibold text-amber-700"}>{RESPUESTA_LABEL[f.r]}</span>
                      {f.critico && f.r === "no_cumple" ? " · Crítico" : ""} · {f.texto}
                      {(veces[f.id] ?? 0) > 0 && <span className="text-violet-700"> · {(veces[f.id] ?? 0) + 1}.ª vez</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-slate-200 bg-white/95 px-5 py-3">
        <div className="text-sm">
          {res.semaforo ? (
            <span className={`rounded px-2 py-0.5 font-semibold ${SEMAFORO_CLASE[res.semaforo]}`}>
              {res.puntaje}% · {SEMAFORO_LABEL[res.semaforo]}
            </span>
          ) : (
            <span className="text-slate-500">Sin puntaje todavía</span>
          )}
          <span className="ml-2 text-xs text-slate-500">
            {res.sinResponder > 0 ? `Faltan ${res.sinResponder} ítems` : "Todo respondido"} · {res.noCumple} no cumple · {res.parcial} parcial
            {abrirCapa && res.fallas.length > 0 ? ` · ${enCapa.length} a la CAPA` : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={onCancelar} className={`${boton} border border-slate-200 bg-white text-slate-700`}>
            Cancelar
          </button>
          <button onClick={guardar} disabled={guardando || res.sinResponder > 0} className={`${boton} bg-emerald-600 text-white`}>
            {guardando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </section>
  );
}

function Detalle({ a, veces, onCerrar }: { a: Autoinspeccion; veces: Record<string, number>; onCerrar: () => void }) {
  const capa = new Set(a.capa_items ?? []);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">
            Autoinspección del {fechaCorta(a.fecha)}
            {a.sector ? ` · ${a.sector}` : ""}
          </h2>
          <p className="text-xs text-slate-500">
            Hecha por {a.realizada_por_nombre} · {a.cumple} cumple
            {a.cumple_parcial ? `, ${a.cumple_parcial} parcial${a.cumple_parcial === 1 ? "" : "es"}` : ""}, {a.no_cumple} no cumple, {a.no_aplica} no aplica
          </p>
          {a.limites && (
            <p className="text-xs text-slate-500">
              Límites usados: verde desde {a.limites.umbralVerde}, amarillo desde {a.limites.umbralAmarillo}, parcial vale {a.limites.valorParcial}%
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {a.semaforo && (
            <span className={`rounded px-2 py-0.5 text-sm font-semibold ${SEMAFORO_CLASE[a.semaforo]}`}>
              {a.puntaje}% · {SEMAFORO_LABEL[a.semaforo]}
            </span>
          )}
          <button onClick={() => window.print()} className="no-print rounded p-1 text-slate-500 hover:bg-slate-100" title="Imprimir" aria-label="Imprimir">
            <Printer className="h-4 w-4" />
          </button>
          <button onClick={onCerrar} className="no-print text-xs font-semibold text-slate-600 hover:underline">
            Cerrar
          </button>
        </div>
      </div>
      {SECCIONES.map((s) => (
        <div key={s.id} className="mb-2">
          <h3 className="text-sm font-semibold text-slate-800">{s.nombre}</h3>
          <ul className="text-xs">
            {s.items.map((i) => {
              const r = a.respuestas?.[i.id];
              return (
                <li key={i.id} className={`py-0.5 ${r ? COLOR_R[r.r] : "text-slate-700"}`}>
                  <div className="flex justify-between gap-3">
                    <span>
                      {i.texto}
                      {(r?.r === "no_cumple" || r?.r === "cumple_parcial") && <Contador n={veces[i.id] ?? 0} />}
                      {capa.has(i.id) && <span className="ml-1 rounded bg-slate-100 px-1 text-[11px] font-semibold text-slate-700">En la CAPA</span>}
                    </span>
                    <span className="whitespace-nowrap font-semibold">{r ? RESPUESTA_LABEL[r.r] : "—"}</span>
                  </div>
                  {NOTAS_ITEM.map(({ clave, label }) =>
                    r?.[clave] ? (
                      <p key={clave} className="pl-3 text-slate-600">
                        {label}: {r[clave]}
                      </p>
                    ) : null
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {a.observaciones && <p className="mt-2 text-sm text-slate-700">Observaciones: {a.observaciones}</p>}
      {a.oportunidades_mejora && <p className="mt-1 text-sm text-slate-700">Oportunidades de mejora: {a.oportunidades_mejora}</p>}
      {a.mejoras_observadas && <p className="mt-1 text-sm text-slate-700">Mejoras observadas: {a.mejoras_observadas}</p>}
    </section>
  );
}
