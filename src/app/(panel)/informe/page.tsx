"use client";

// Informe mensual del Director Técnico (CAA art. 17, Res. Conj. 6/2025): cumplimiento de
// controles, desvíos, recepciones, CAPAs pendientes y bitácora del DT. Se emite firmado con
// un QR de verificación y se imprime a PDF.
import { TIPO_LABEL as TIPO_LABEL_PUNTOS } from "@/lib/puntos";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileSignature, Plus, Printer } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { VerificacionQR } from "@/components/VerificacionQR";
import { supabase } from "@/lib/supabase";
import { FREQUENCY_LABEL, diaAR } from "@/lib/agenda";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import type { Resumen } from "@/lib/documentos";
import type { Capa, DtActivity, DtActivityKind, Frequency, IssuedDocument } from "@/lib/types";

const KIND_LABEL: Record<DtActivityKind, string> = {
  visita: "Visita a planta",
  capacitacion: "Capacitación",
  auditoria_interna: "Auditoría interna",
  revision_registros: "Revisión de registros",
  reunion: "Reunión con el titular",
  tramite: "Trámite ante la autoridad",
  otro: "Otra",
};

const TIPO_LABEL: Record<string, string> = {
  ...TIPO_LABEL_PUNTOS,
  temperature: "Temperatura",
  poes: "POES",
  reception: "Recepción",
};

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function nombreMes(mes: string) {
  const [y, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} de ${y}`;
}

function ultimosMeses(n: number): string[] {
  const hoy = diaAR(new Date());
  let y = Number(hoy.slice(0, 4));
  let m = Number(hoy.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

function pctColor(p: number | null) {
  if (p === null) return "text-slate-500";
  if (p >= 95) return "text-emerald-700";
  if (p >= 80) return "text-amber-700";
  return "text-red-700";
}

export default function InformeDtPage() {
  const { plant, canWrite, displayName } = usePlant();
  const meses = useMemo(() => ultimosMeses(12), []);
  const [mes, setMes] = useState(meses[0]);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [actividades, setActividades] = useState<DtActivity[]>([]);
  const [capasPendientes, setCapasPendientes] = useState<Capa[]>([]);
  const [emitidos, setEmitidos] = useState<IssuedDocument[]>([]);
  const [doc, setDoc] = useState<IssuedDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [emitiendo, setEmitiendo] = useState(false);

  // Formulario de bitácora
  const [actDate, setActDate] = useState(diaAR(new Date()));
  const [actKind, setActKind] = useState<DtActivityKind>("visita");
  const [actDesc, setActDesc] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    if (!plant) return;
    setLoading(true);
    setError(null);
    setDoc(null);
    try {
      const r = await fetch(`/api/informe?plant=${plant.id}&mes=${mes}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "No se pudo armar el informe");
      setResumen(j.resumen);
      setActividades(j.actividades);
      setCapasPendientes(j.capasPendientes);
      const { data } = await supabase
        .from("issued_documents")
        .select("*")
        .eq("plant_id", plant.id)
        .eq("kind", "informe_dt")
        .eq("period_from", new Date(Date.parse(`${mes}-01T00:00:00-03:00`)).toISOString())
        .order("issued_at", { ascending: false });
      setEmitidos((data ?? []) as IssuedDocument[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [plant, mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const agregarActividad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant) return;
    setGuardando(true);
    setError(null);
    const r = await fetch("/api/bitacora", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, date: actDate, kind: actKind, description: actDesc }),
    });
    const j = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo guardar la actividad");
      return;
    }
    setActDesc("");
    if (actDate.slice(0, 7) === mes) {
      setActividades((prev) => [...prev, j as DtActivity].sort((a, b) => (a.activity_date < b.activity_date ? -1 : 1)));
      setDoc(null);
    }
  };

  const emitir = async () => {
    if (!plant) return;
    setEmitiendo(true);
    setError(null);
    const r = await fetch("/api/documentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, kind: "informe_dt", mes }),
    });
    const j = await r.json().catch(() => ({}));
    setEmitiendo(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo emitir el informe");
      return;
    }
    // El documento emitido es la foto del momento: se muestra su resumen, no el de pantalla.
    const emitido = j as IssuedDocument;
    setDoc(emitido);
    setResumen(emitido.summary as unknown as Resumen);
    setEmitidos((prev) => [emitido, ...prev]);
  };

  const r = resumen;
  const mesEnCurso = mes === meses[0];

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="no-print mb-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700">Mes:</span>
            <select
              value={mes}
              onChange={(e) => setMes(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800"
            >
              {meses.map((m) => (
                <option key={m} value={m}>
                  {nombreMes(m)}
                  {m === meses[0] ? " (en curso)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            {canWrite && !doc && (
              <button
                onClick={emitir}
                disabled={emitiendo || loading}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <FileSignature className="h-4 w-4" />
                {emitiendo ? "Emitiendo…" : "Emitir y firmar"}
              </button>
            )}
            <button
              onClick={() => window.print()}
              disabled={!doc}
              title={doc ? "" : "Emití el informe para imprimirlo con su QR de verificación"}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <Printer className="h-4 w-4" />
              Descargar PDF
            </button>
          </div>
        </div>

        {emitidos.length > 0 && !doc && (
          <div className="no-print mb-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            <p className="font-medium text-slate-900">Emitidos para este mes</p>
            <ul className="mt-2 space-y-1">
              {emitidos.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2">
                  <span>
                    {formatDateTimeAR(d.issued_at)} · {d.issued_by_name} · {d.record_count} registros
                  </span>
                  <button
                    onClick={() => {
                      setDoc(d);
                      setResumen(d.summary as unknown as Resumen);
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Ver para imprimir
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <div className="no-print mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
        )}

        <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 print:border-0 print:p-0">
          <header className="border-b-2 border-slate-900 pb-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Informe mensual de Dirección Técnica
                </p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">{plant?.name ?? "Establecimiento"}</h1>
                <p className="text-sm text-slate-600">
                  {plant?.industry} · {plant?.location}
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                {plant?.rne && <p className="font-semibold text-slate-900">{plant.rne}</p>}
                <p>DT: {plant?.technical_director ?? "—"}</p>
                <p className="font-semibold text-slate-900">Período: {nombreMes(mes)}</p>
                {doc ? (
                  <p>Emitido: {formatDateTimeAR(doc.issued_at)}</p>
                ) : (
                  <p className="font-semibold text-amber-700">BORRADOR · sin emitir</p>
                )}
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Elaborado según el art. 17 del Código Alimentario Argentino (Res. Conj. 6/2025): registro de las
              actividades del Director Técnico e información periódica al titular del establecimiento.
              {mesEnCurso && !doc ? " El mes está en curso: el cumplimiento se calcula hasta hoy." : ""}
            </p>
          </header>

          {loading || !r ? (
            <p className="py-10 text-center text-sm text-slate-500">Armando el informe…</p>
          ) : (
            <div className="mt-6 space-y-8">
              <section className="grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
                <Kpi label="Cumplimiento de controles" value={r.cumplimientoGlobal === null ? "—" : `${r.cumplimientoGlobal}%`} className={pctColor(r.cumplimientoGlobal)} />
                <Kpi label="Temperaturas fuera de rango" value={`${r.temperaturas.fueraDeRango} / ${r.temperaturas.total}`} />
                <Kpi label="POES con observaciones" value={`${r.poes.conObservaciones} / ${r.poes.total}`} />
                <Kpi
                  label={r.recepciones.sinCoa ? `Recepciones rechazadas · ${r.recepciones.sinCoa} sin COA` : "Recepciones rechazadas"}
                  value={`${r.recepciones.rechazadas} / ${r.recepciones.total}`}
                />
                <Kpi label="CAPAs abiertas (vencidas)" value={`${r.capas.abiertasHoy} (${r.capas.vencidas})`} />
              </section>
              {r.bpm && r.bpm.total > 0 && (
                <p className="-mt-4 text-center text-xs text-slate-600">
                  Otros registros BPM (plagas, agua, calibración, capacitaciones, alérgenos, carnets): {r.bpm.total}, de los
                  cuales {r.bpm.noConformes} no conformes.
                </p>
              )}

              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  1. Cumplimiento por punto de control
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                      <th className="p-2">Punto de control</th>
                      <th className="p-2">Tipo</th>
                      <th className="p-2">Meta</th>
                      <th className="p-2 text-right">Hechos / esperados</th>
                      <th className="p-2 text-right">Cumplimiento</th>
                      <th className="p-2 text-right">Desvíos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {r.puntos.map((p) => (
                      <tr key={p.checkpointId}>
                        <td className="p-2 font-medium text-slate-900">{p.nombre}</td>
                        <td className="p-2">{TIPO_LABEL[p.tipo] ?? p.tipo}</td>
                        <td className="p-2">
                          {p.tipo === "reception"
                            ? "Según ingresos"
                            : p.meta <= 0
                              ? "Cuando corresponde"
                              : `${p.meta} ${FREQUENCY_LABEL[p.frecuencia as Frequency]}`}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {p.tipo === "reception" || p.meta <= 0 ? p.hechos : `${p.hechos} / ${p.esperados}`}
                        </td>
                        <td className={`p-2 text-right font-semibold tabular-nums ${pctColor(p.porcentaje)}`}>
                          {p.porcentaje === null ? "—" : `${p.porcentaje}%`}
                        </td>
                        <td className="p-2 text-right tabular-nums">{p.desvios}</td>
                      </tr>
                    ))}
                    {r.puntos.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-slate-400">Sin puntos de control activos.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <p className="mt-2 text-[11px] text-slate-500">
                  Los registros de más en un período no compensan los que faltan en otro. Enmiendas en el período:{" "}
                  {r.enmiendas}. CAPAs abiertas en el período: {r.capas.abiertasEnPeriodo}; cerradas en el período:{" "}
                  {r.capas.cerradasEnPeriodo}.
                </p>
              </section>

              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  2. Desvíos y acciones correctivas pendientes
                </h2>
                {capasPendientes.length === 0 ? (
                  <p className="text-xs text-slate-500">No hay CAPAs abiertas.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                        <th className="p-2">Abierta</th>
                        <th className="p-2">Severidad</th>
                        <th className="p-2">Desvío</th>
                        <th className="p-2">Responsable</th>
                        <th className="p-2">Vence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {capasPendientes.map((c) => (
                        <tr key={c.id}>
                          <td className="whitespace-nowrap p-2">{formatDateAR(c.created_at)}</td>
                          <td className="p-2 uppercase">{c.severity}</td>
                          <td className="p-2">{c.title}</td>
                          <td className="p-2">{c.responsible}</td>
                          <td className="whitespace-nowrap p-2">{c.due_date ? formatDateAR(`${c.due_date}T12:00:00-03:00`) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  3. Bitácora del Director Técnico
                </h2>
                {actividades.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin actividades registradas en el mes.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                        <th className="p-2">Fecha</th>
                        <th className="p-2">Actividad</th>
                        <th className="p-2">Detalle</th>
                        <th className="p-2">Registró</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {actividades.map((a) => (
                        <tr key={a.id}>
                          <td className="whitespace-nowrap p-2">{formatDateAR(`${a.activity_date}T12:00:00-03:00`)}</td>
                          <td className="whitespace-nowrap p-2 font-medium">{KIND_LABEL[a.kind]}</td>
                          <td className="p-2">{a.description}</td>
                          <td className="p-2">{a.author_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {canWrite && !doc && (
                  <form onSubmit={agregarActividad} className="no-print mt-4 grid gap-2 rounded-lg border border-dashed border-slate-300 p-3 sm:grid-cols-[auto_auto_1fr_auto]">
                    <input
                      type="date"
                      value={actDate}
                      max={diaAR(new Date())}
                      onChange={(e) => setActDate(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                      required
                    />
                    <select
                      value={actKind}
                      onChange={(e) => setActKind(e.target.value as DtActivityKind)}
                      className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      {Object.entries(KIND_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <input
                      value={actDesc}
                      onChange={(e) => setActDesc(e.target.value)}
                      placeholder="Qué se hizo y qué se encontró"
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      required
                      maxLength={2000}
                    />
                    <button
                      disabled={guardando}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" /> Agregar
                    </button>
                    <p className="text-[11px] text-slate-500 sm:col-span-4">
                      Lo que se agrega a la bitácora queda sellado con fecha y hora y no se puede editar ni borrar.
                    </p>
                  </form>
                )}
              </section>

              <footer className="print-break-inside-avoid grid grid-cols-2 gap-10 border-t border-slate-200 pt-10 text-center text-xs text-slate-600">
                <div>
                  <div className="mx-auto mb-2 w-56 border-b border-slate-400" />
                  <p className="font-semibold text-slate-900">{plant?.technical_director ?? "Director Técnico"}</p>
                  <p>Firma y matrícula · Dirección Técnica</p>
                  {doc && <p className="mt-1">Firmado digitalmente por {doc.issued_by_name}</p>}
                </div>
                <div>
                  <div className="mx-auto mb-2 w-56 border-b border-slate-400" />
                  <p className="font-semibold text-slate-900">Titular del establecimiento</p>
                  <p>Recibí conforme · {plant?.name}</p>
                </div>
              </footer>

              {doc && <VerificacionQR doc={doc} />}
              {!doc && displayName && (
                <p className="no-print text-xs text-slate-500">
                  Al emitir, el informe queda firmado por {displayName} con fecha y hora, y lleva un QR para que el
                  titular o un inspector verifiquen que los registros no cambiaron.
                </p>
              )}
            </div>
          )}
        </article>
      </main>
    </div>
  );
}

function Kpi({ label, value, className = "text-slate-900" }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="text-[11px] leading-tight text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${className}`}>{value}</p>
    </div>
  );
}
