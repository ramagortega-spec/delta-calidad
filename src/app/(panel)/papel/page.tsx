"use client";

// Planillas en papel archivadas por foto, sin IA. El operario las sube desde el QR del punto con su
// PIN, o el DT desde acá. Muestra qué días de cada punto tienen la hoja archivada en el mes, el
// listado con su huella (SHA-256) y permite anular una foto equivocada con motivo (no se borra).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, FileImage, Loader2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { formatDateTimeAR, ordenPuntos } from "@/lib/format";
import { diasDel, textoPeriodo, type PlanillaPapel } from "@/lib/papel";
import { comprimirFoto } from "@/lib/comprimir-foto";

interface Punto {
  id: string;
  name: string;
  control_type: string;
  active: boolean;
}

function hoyAR() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function finDeMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none";

export default function PapelPage() {
  const { plant, canWrite } = usePlant();
  const hoy = hoyAR();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [puntos, setPuntos] = useState<Punto[]>([]);
  const [hojas, setHojas] = useState<PlanillaPapel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [subiendo, setSubiendo] = useState(false);
  const [form, setForm] = useState({ checkpointId: "", desde: hoy, hasta: hoy, nota: "" });
  const [foto, setFoto] = useState<File | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const desdeMes = `${mes}-01`;
  const hastaMes = finDeMes(mes);

  const cargar = useCallback(async () => {
    if (!plant) return;
    setLoading(true);
    const [cps, pp] = await Promise.all([
      supabase.from("checkpoints").select("id, name, control_type, active").eq("plant_id", plant.id),
      supabase
        .from("planillas_papel")
        .select(
          "id, plant_id, checkpoint_id, periodo_desde, periodo_hasta, sha256, media_type, bytes, nota, origen, operator_name, subida_por_nombre, created_at, anulado_at, anulado_motivo, anulado_por_nombre"
        )
        .eq("plant_id", plant.id)
        .lte("periodo_desde", hastaMes)
        .gte("periodo_hasta", desdeMes)
        .order("periodo_desde", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);
    const lista = ((cps.data ?? []) as Punto[]).filter((c) => c.control_type !== "capa").sort(ordenPuntos);
    setPuntos(lista);
    setHojas((pp.data ?? []) as PlanillaPapel[]);
    setError(
      pp.error
        ? "No se pudieron leer las planillas en papel. ¿Se aplicó la migración 20261224_planillas_papel?"
        : null
    );
    setForm((f) => (f.checkpointId || !lista.length ? f : { ...f, checkpointId: (lista.find((c) => c.active) ?? lista[0]).id }));
    setLoading(false);
  }, [plant, desdeMes, hastaMes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const dias = useMemo(() => diasDel(desdeMes, hastaMes), [desdeMes, hastaMes]);

  // Días cubiertos por al menos una hoja vigente, por punto.
  const cubiertos = useMemo(() => {
    const out = new Map<string, Set<string>>();
    for (const h of hojas) {
      if (h.anulado_at) continue;
      const set = out.get(h.checkpoint_id) ?? new Set<string>();
      for (const d of diasDel(h.periodo_desde, h.periodo_hasta)) set.add(d);
      out.set(h.checkpoint_id, set);
    }
    return out;
  }, [hojas]);

  const nombrePunto = (id: string) => puntos.find((p) => p.id === id)?.name ?? "Punto dado de baja";
  const puntosVisibles = puntos.filter((p) => p.active || cubiertos.has(p.id));

  const subir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant) return;
    if (!foto) return setAviso("Elegí la foto de la planilla.");
    if (!form.checkpointId) return setAviso("Elegí el punto de control.");
    setSubiendo(true);
    setAviso(null);
    try {
      const fd = new FormData();
      fd.append("plantId", plant.id);
      fd.append("checkpointId", form.checkpointId);
      fd.append("desde", form.desde);
      fd.append("hasta", form.hasta);
      if (form.nota.trim()) fd.append("nota", form.nota.trim());
      fd.append("foto", await comprimirFoto(foto, "documento"), "planilla.jpg");
      const res = await fetch("/api/papel", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo archivar la planilla.");
      setFoto(null);
      setForm((f) => ({ ...f, nota: "" }));
      setAviso("Planilla archivada.");
      await cargar();
    } catch (err) {
      setAviso(err instanceof Error ? err.message : "No se pudo archivar la planilla.");
    } finally {
      setSubiendo(false);
    }
  };

  const anular = async (h: PlanillaPapel) => {
    const motivo = window.prompt(
      `Anular la foto de "${nombrePunto(h.checkpoint_id)}" (${textoPeriodo(h.periodo_desde, h.periodo_hasta)}).\nNo se borra: queda en el historial como anulada.\n\nMotivo:`
    );
    if (!motivo?.trim()) return;
    const res = await fetch(`/api/papel/${h.id}/anular`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) window.alert(data.error || "No se pudo anular.");
    await cargar();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Planillas en papel</h1>
            <p className="max-w-2xl text-sm text-slate-600">
              Fotos de las planillas que se completan en papel, archivadas tal cual, sin transcribir. El operario las sube
              desde el QR del punto con su PIN; cada foto queda con su huella digital y entra en la carpeta de inspección.
            </p>
          </div>
          <label className="text-xs text-slate-500">
            Mes
            <input type="month" className={input} value={mes} max={hoy.slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} />
          </label>
        </div>

        {error && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</div>}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
          </div>
        ) : (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">Días con la hoja archivada</h2>
              <p className="mb-3 text-xs text-slate-500">Verde: hay foto de la planilla que cubre ese día. Gris: no hay.</p>
              {puntosVisibles.length === 0 ? (
                <p className="text-sm text-slate-500">No hay puntos de control.</p>
              ) : (
                <div className="space-y-2 overflow-x-auto">
                  {puntosVisibles.map((p) => {
                    const set = cubiertos.get(p.id);
                    const pasados = dias.filter((d) => d <= hoy);
                    const n = pasados.filter((d) => set?.has(d)).length;
                    return (
                      <div key={p.id} className="flex items-center gap-3">
                        <div className="w-44 shrink-0 truncate text-xs text-slate-700" title={p.name}>
                          {p.name}
                        </div>
                        <div className="flex gap-0.5">
                          {dias.map((d) => (
                            <span
                              key={d}
                              title={`${d.slice(8, 10)}/${d.slice(5, 7)}`}
                              className={`h-4 w-3 rounded-sm ${
                                d > hoy ? "bg-slate-50" : set?.has(d) ? "bg-emerald-500" : "bg-slate-200"
                              }`}
                            />
                          ))}
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {n}/{pasados.length}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {canWrite && (
              <form onSubmit={subir} className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Camera className="h-4 w-4 text-slate-500" /> Archivar una planilla desde acá
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-slate-500">
                    Punto de control
                    <select
                      className={input}
                      value={form.checkpointId}
                      onChange={(e) => setForm({ ...form, checkpointId: e.target.value })}
                    >
                      {puntos
                        .filter((p) => p.active)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs text-slate-500">
                    Foto
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className={input}
                      onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <label className="text-xs text-slate-500">
                    Desde
                    <input type="date" className={input} value={form.desde} max={hoy} onChange={(e) => setForm({ ...form, desde: e.target.value })} />
                  </label>
                  <label className="text-xs text-slate-500">
                    Hasta
                    <input type="date" className={input} value={form.hasta} max={hoy} onChange={(e) => setForm({ ...form, hasta: e.target.value })} />
                  </label>
                  <label className="text-xs text-slate-500 sm:col-span-2">
                    Nota (opcional)
                    <input className={input} maxLength={300} value={form.nota} onChange={(e) => setForm({ ...form, nota: e.target.value })} />
                  </label>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={subiendo}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileImage className="h-4 w-4" />}
                    Archivar
                  </button>
                  {aviso && <span className="text-sm text-slate-600">{aviso}</span>}
                </div>
              </form>
            )}

            <section className="rounded-2xl border border-slate-200 bg-white">
              <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">
                Fotos del mes ({hojas.length})
              </h2>
              {hojas.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500">Todavía no hay planillas en papel archivadas en este mes.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {hojas.map((h) => (
                    <li key={h.id} className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3 ${h.anulado_at ? "opacity-60" : ""}`}>
                      <div className="min-w-0 text-sm">
                        <p className="font-medium text-slate-900">
                          {nombrePunto(h.checkpoint_id)} · {textoPeriodo(h.periodo_desde, h.periodo_hasta)}
                          {h.anulado_at && <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-700">Anulada</span>}
                        </p>
                        <p className="text-xs text-slate-500">
                          {h.origen === "qr" ? "Desde el QR" : "Desde el panel"} · {h.subida_por_nombre} · {formatDateTimeAR(h.created_at)}
                          {h.nota ? ` · ${h.nota}` : ""}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400">SHA-256 {h.sha256.slice(0, 16)}…</p>
                        {h.anulado_at && (
                          <p className="text-xs text-red-700">
                            Anulada por {h.anulado_por_nombre}: {h.anulado_motivo}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <a
                          href={`/api/papel/${h.id}/foto`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Ver foto
                        </a>
                        {canWrite && !h.anulado_at && (
                          <button
                            onClick={() => anular(h)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            Anular
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
