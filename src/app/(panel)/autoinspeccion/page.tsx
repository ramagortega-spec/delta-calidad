"use client";

// Autoinspección BPM: recorrida con una lista fija por sección (cumple, no cumple, no aplica),
// puntaje en vivo, semáforo y, si hace falta, una CAPA con lo que no cumple. Abajo, el historial.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ListChecks, Printer } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { formatDateAR } from "@/lib/format";
import { hoyAR } from "@/lib/saldos";
import {
  evaluar,
  ITEMS,
  SECCIONES,
  SEMAFORO_CLASE,
  SEMAFORO_LABEL,
  UMBRAL_AMARILLO,
  UMBRAL_VERDE,
  type Autoinspeccion,
  type Respuesta,
  type Respuestas,
} from "@/lib/autoinspeccion";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const boton = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60";
const fechaCorta = (iso: string) => formatDateAR(`${iso}T12:00:00Z`);

const OPCIONES: { r: Respuesta; label: string; activo: string }[] = [
  { r: "cumple", label: "Cumple", activo: "border-emerald-600 bg-emerald-600 text-white" },
  { r: "no_cumple", label: "No cumple", activo: "border-red-600 bg-red-600 text-white" },
  { r: "no_aplica", label: "No aplica", activo: "border-slate-500 bg-slate-500 text-white" },
];

export default function AutoinspeccionPage() {
  const { plant, canWrite } = usePlant();
  const [historial, setHistorial] = useState<Autoinspeccion[]>([]);
  const [sinMigracion, setSinMigracion] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const [verId, setVerId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!plant) return;
    const { data, error: e } = await supabase
      .from("autoinspecciones")
      .select("*")
      .eq("plant_id", plant.id)
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50);
    setSinMigracion(!!e);
    setHistorial((data ?? []) as Autoinspeccion[]);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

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
              Una recorrida por la planta con {ITEMS.length} ítems. El puntaje es el porcentaje que cumple sobre lo que aplica:
              verde desde {UMBRAL_VERDE}, amarillo desde {UMBRAL_AMARILLO}, rojo debajo. Un ítem crítico que no cumple impide el verde.
            </p>
          </div>
          {canWrite && !sinMigracion && !nueva && (
            <button onClick={() => { setNueva(true); setVerId(null); setAviso(null); }} className={`${boton} no-print bg-emerald-600 text-white`}>
              Nueva autoinspección
            </button>
          )}
        </div>

        {sinMigracion && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Esta sección todavía no está activa: falta aplicar la migración 20261228_autoinspeccion_bpm.sql en Supabase.
          </p>
        )}
        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {aviso && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}

        {nueva && (
          <Formulario
            plantId={plant.id}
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

        {ver && <Detalle a={ver} onCerrar={() => setVerId(null)} />}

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
                      {h.realizada_por_nombre} · {h.no_cumple} no cumple{h.criticos_no_cumple > 0 ? ` (${h.criticos_no_cumple} crítico${h.criticos_no_cumple === 1 ? "" : "s"})` : ""}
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

function Formulario({
  plantId,
  onCancelar,
  onError,
  onGuardado,
}: {
  plantId: string;
  onCancelar: () => void;
  onError: (t: string) => void;
  onGuardado: (t: string) => void;
}) {
  const [fecha, setFecha] = useState(hoyAR());
  const [sector, setSector] = useState("");
  const [respuestas, setRespuestas] = useState<Respuestas>({});
  const [observaciones, setObservaciones] = useState("");
  const [abrirCapa, setAbrirCapa] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const res = useMemo(() => evaluar(respuestas), [respuestas]);

  const responder = (id: string, r: Respuesta) => setRespuestas((x) => ({ ...x, [id]: { ...x[id], r } }));
  const observar = (id: string, obs: string) => setRespuestas((x) => ({ ...x, [id]: { ...x[id], obs } }));
  const todoCumple = (seccionId: string) =>
    setRespuestas((x) => {
      const out = { ...x };
      for (const i of SECCIONES.find((s) => s.id === seccionId)?.items ?? []) if (!out[i.id]) out[i.id] = { r: "cumple" };
      return out;
    });

  const guardar = async () => {
    setGuardando(true);
    const r = await fetch("/api/autoinspeccion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId, fecha, sector, respuestas, observaciones, abrirCapa }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => null) : null;
    setGuardando(false);
    if (!r?.ok) {
      onError(data?.error ?? "No hay conexión. Probá de nuevo.");
      return;
    }
    onGuardado(`Autoinspección guardada: ${data.puntaje}%${data.capaId ? ". Se abrió una CAPA con los ítems que no cumplen." : "."}`);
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
              const actual = respuestas[i.id]?.r;
              return (
                <li key={i.id} className="rounded-lg border border-slate-200 p-2">
                  <p className="text-sm text-slate-800">
                    {i.texto}
                    {i.critico && <span className="ml-1 rounded bg-red-50 px-1 text-[11px] font-semibold text-red-700">Crítico</span>}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {OPCIONES.map((o) => (
                      <button
                        key={o.r}
                        type="button"
                        onClick={() => responder(i.id, o.r)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${actual === o.r ? o.activo : "border-slate-300 bg-white text-slate-700"}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {actual === "no_cumple" && (
                    <input
                      className={`${input} mt-1`}
                      value={respuestas[i.id]?.obs ?? ""}
                      onChange={(e) => observar(i.id, e.target.value)}
                      placeholder="Qué se vio (opcional)"
                      maxLength={300}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <label className="block text-xs text-slate-600">
        Observaciones generales (opcional)
        <textarea className={input} rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} maxLength={2000} />
      </label>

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
            {res.sinResponder > 0 ? `Faltan ${res.sinResponder} ítems` : "Todo respondido"} · {res.noCumple} no cumple
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {res.noCumple > 0 && (
            <label className="flex items-center gap-1 text-xs text-slate-700">
              <input type="checkbox" checked={abrirCapa} onChange={(e) => setAbrirCapa(e.target.checked)} />
              Abrir una CAPA con lo que no cumple
            </label>
          )}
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

function Detalle({ a, onCerrar }: { a: Autoinspeccion; onCerrar: () => void }) {
  const textoR: Record<Respuesta, string> = { cumple: "Cumple", no_cumple: "No cumple", no_aplica: "No aplica" };
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">
            Autoinspección del {fechaCorta(a.fecha)}
            {a.sector ? ` · ${a.sector}` : ""}
          </h2>
          <p className="text-xs text-slate-500">
            Hecha por {a.realizada_por_nombre} · {a.cumple} cumple, {a.no_cumple} no cumple, {a.no_aplica} no aplica
          </p>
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
                <li key={i.id} className={`flex justify-between gap-3 py-0.5 ${r?.r === "no_cumple" ? "text-red-700" : "text-slate-700"}`}>
                  <span>
                    {i.texto}
                    {r?.obs ? ` (${r.obs})` : ""}
                  </span>
                  <span className="whitespace-nowrap font-semibold">{r ? textoR[r.r] : "—"}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {a.observaciones && <p className="mt-2 text-sm text-slate-700">Observaciones: {a.observaciones}</p>}
    </section>
  );
}
