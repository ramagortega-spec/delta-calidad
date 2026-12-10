"use client";

import { useEffect, useMemo, useState } from "react";
import { Printer, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase } from "@/lib/supabase";
import { formatDateAR, formatDateTimeAR, momentoControl } from "@/lib/format";
import type { Capa, Checkpoint, PoesLog, TemperatureLog } from "@/lib/types";
import { usePlant } from "@/components/PlantProvider";
import { fetchAmendments, latestAmendments } from "@/lib/amendments";

export default function AuditReportPage() {
  const { plant, displayName } = usePlant();
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [tempLogs, setTempLogs] = useState<TemperatureLog[]>([]);
  const [poesLogs, setPoesLogs] = useState<PoesLog[]>([]);
  const [capas, setCapas] = useState<Capa[]>([]);
  const [tempAmend, setTempAmend] = useState<Map<string, TemperatureLog>>(new Map());
  const [poesAmend, setPoesAmend] = useState<Map<string, PoesLog>>(new Map());
  const [daysBack, setDaysBack] = useState<number>(7);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const currentPlant = plant;
      if (!currentPlant) {
        setLoading(false);
        return;
      }

      const since = new Date();
      since.setDate(since.getDate() - daysBack);
      const sinceIso = since.toISOString();

      const [cpRes, tempRes, poesRes, capaRes] = await Promise.all([
        supabase.from("checkpoints").select("*").eq("plant_id", currentPlant.id),
        supabase
          .from("temperature_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .is("amends_id", null)
          // Período según el momento del control: fecha de la planilla si se cargó por foto.
          .or(`paper_recorded_at.gte.${sinceIso},and(paper_recorded_at.is.null,recorded_at.gte.${sinceIso})`)
          .order("recorded_at", { ascending: false }),
        supabase
          .from("poes_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .is("amends_id", null)
          // Período según el momento del control: fecha de la planilla si se cargó por foto.
          .or(`paper_recorded_at.gte.${sinceIso},and(paper_recorded_at.is.null,recorded_at.gte.${sinceIso})`)
          .order("recorded_at", { ascending: false }),
        supabase
          .from("capas")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .gte("created_at", sinceIso)
          .order("created_at", { ascending: false }),
      ]);

      setCheckpoints((cpRes.data ?? []) as Checkpoint[]);
      const temps = (tempRes.data ?? []) as TemperatureLog[];
      const poes = (poesRes.data ?? []) as PoesLog[];
      const [tempA, poesA] = await Promise.all([
        fetchAmendments<TemperatureLog>(supabase, "temperature_logs", temps.map((t) => t.id)),
        fetchAmendments<PoesLog>(supabase, "poes_logs", poes.map((p) => p.id)),
      ]);
      const porMomento = (a: TemperatureLog | PoesLog, b: TemperatureLog | PoesLog) =>
        Date.parse(momentoControl(b)) - Date.parse(momentoControl(a));
      setTempLogs([...temps].sort(porMomento));
      setPoesLogs([...poes].sort(porMomento));
      setTempAmend(latestAmendments(tempA));
      setPoesAmend(latestAmendments(poesA));
      setCapas((capaRes.data ?? []) as Capa[]);
      setLoading(false);
    };

    load();
  }, [daysBack, plant]);

  const cpMap = useMemo(() => new Map(checkpoints.map((c) => [c.id, c.name])), [checkpoints]);
  const outOfRangeCount = tempLogs.filter((t) => (tempAmend.get(t.id) ?? t).is_out_of_range).length;
  const amendCount = tempAmend.size + poesAmend.size;
  const openCapasCount = capas.filter((c) => c.status !== "cerrada").length;
  const generatedAt = formatDateTimeAR(new Date().toISOString());

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {/* Barra de controles (no se imprime) */}
        <div className="no-print mb-6 flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700">Período del informe:</span>
            <select
              value={daysBack}
              onChange={(e) => setDaysBack(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800"
            >
              <option value={7}>Últimos 7 días</option>
              <option value={15}>Últimos 15 días</option>
              <option value={30}>Últimos 30 días</option>
              <option value={90}>Últimos 90 días</option>
            </select>
          </div>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Printer className="h-4 w-4" />
            Descargar / Imprimir PDF de Auditoría
          </button>
        </div>

        {/* Documento formal imprimible */}
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10 print:border-0 print:p-0 print:shadow-none">
          {/* Encabezado oficial */}
          <header className="border-b-2 border-slate-900 pb-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                  <ShieldCheck className="h-4 w-4" />
                  Paquete de Auditoría BPM / POES / CAPAs
                </div>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">
                  {plant?.name ?? "Establecimiento"}
                </h1>
                <p className="text-sm text-slate-600">
                  {plant?.industry} · {plant?.location}
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                {plant?.rne && <p className="font-semibold text-slate-900">{plant.rne}</p>}
                <p>DT: {plant?.technical_director ?? "—"}</p>
                <p>Período: últimos {daysBack} días</p>
                <p>Emitido: {generatedAt}</p>
                {displayName && <p>Emitido por: {displayName}</p>}
              </div>
            </div>
          </header>

          {loading ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Compilando registros de auditoría...
            </p>
          ) : (
            <div className="mt-6 space-y-8">
              {/* Resumen ejecutivo */}
              <section className="grid grid-cols-4 gap-3 text-center">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Controles Temp.</p>
                  <p className="text-xl font-bold text-slate-900">{tempLogs.length}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Desvíos Temp.</p>
                  <p className="text-xl font-bold text-red-700">{outOfRangeCount}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Controles POES</p>
                  <p className="text-xl font-bold text-slate-900">{poesLogs.length}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">CAPAs abiertas</p>
                  <p className="text-xl font-bold text-amber-700">{openCapasCount}</p>
                </div>
              </section>
              {amendCount > 0 && (
                <p className="text-xs text-slate-600">
                  {amendCount} registro(s) con enmienda: se muestra el valor vigente, el original,
                  quién lo enmendó, cuándo y por qué. Los registros originales no se modifican ni se
                  borran.
                </p>
              )}

              {/* 1. Temperaturas */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  1. Registro de Temperaturas de Cámaras y Equipos
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                      <th className="p-2">Fecha / Hora</th>
                      <th className="p-2">Equipo</th>
                      <th className="p-2">Límite</th>
                      <th className="p-2">Lectura</th>
                      <th className="p-2">Estado</th>
                      <th className="p-2">Operario</th>
                      <th className="p-2">Acción Correctiva / Notas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {tempLogs.map((orig) => {
                      const amend = tempAmend.get(orig.id);
                      const t = amend ?? orig;
                      return (
                      <tr key={orig.id}>
                        <td className="whitespace-nowrap p-2">
                          {formatDateTimeAR(momentoControl(orig))}
                          {orig.origin === "foto" && (<span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800" title={`Planilla en papel transcripta por foto; cargada el ${formatDateTimeAR(orig.recorded_at)}`}>FOTO</span>)}
                        </td>
                        <td className="p-2 font-medium">{cpMap.get(orig.checkpoint_id) ?? "—"}</td>
                        <td className="whitespace-nowrap p-2">
                          {t.min_allowed}–{t.max_allowed} °C
                        </td>
                        <td className="whitespace-nowrap p-2 font-semibold">
                          {t.recorded_temp} °C
                          {amend && (
                            <span className="block font-normal text-slate-500">
                              (orig. {orig.recorded_temp} °C)
                            </span>
                          )}
                        </td>
                        <td className="p-2">
                          {t.is_out_of_range ? (
                            <span className="font-bold text-red-700">FUERA DE RANGO</span>
                          ) : (
                            <span className="font-semibold text-emerald-700">OK</span>
                          )}
                        </td>
                        <td className="p-2">
                          {orig.operator_name}
                          {orig.paper_operator_name ? ` (planilla: ${orig.paper_operator_name})` : ""}
                        </td>
                        <td className="p-2">
                          {t.corrective_action || t.notes || orig.notes || "—"}
                          {amend && (
                            <span className="mt-0.5 block text-amber-800">
                              ENMIENDA {formatDateTimeAR(amend.recorded_at)} ·{" "}
                              {amend.operator_name.replace(/ \(enmienda\)$/, "")}: {amend.amendment_reason}
                            </span>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                    {tempLogs.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-4 text-center text-slate-400">
                          Sin registros en el período seleccionado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>

              {/* 2. POES */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  2. Registros POES (Limpieza y Desinfección)
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                      <th className="p-2">Fecha / Hora</th>
                      <th className="p-2">Sector</th>
                      <th className="p-2">Turno</th>
                      <th className="p-2">Sanitizante</th>
                      <th className="p-2">Resultado</th>
                      <th className="p-2">Operario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {poesLogs.map((orig) => {
                      const amend = poesAmend.get(orig.id);
                      const p = amend ?? orig;
                      const okCount = p.items_checked.filter((i) => i.ok).length;
                      return (
                        <tr key={orig.id}>
                          <td className="whitespace-nowrap p-2">
                            {formatDateTimeAR(momentoControl(orig))}
                            {orig.origin === "foto" && (<span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800" title={`Planilla en papel transcripta por foto; cargada el ${formatDateTimeAR(orig.recorded_at)}`}>FOTO</span>)}
                          </td>
                          <td className="p-2 font-medium">{cpMap.get(orig.checkpoint_id) ?? "—"}</td>
                          <td className="p-2">{p.shift}</td>
                          <td className="p-2">{p.sanitizer_used || "—"}</td>
                          <td className="p-2">
                            <span
                              className={
                                p.all_passed
                                  ? "font-semibold text-emerald-700"
                                  : "font-bold text-red-700"
                              }
                            >
                              {okCount}/{p.items_checked.length} OK
                            </span>
                            {amend && (
                              <span className="mt-0.5 block text-amber-800">
                                ENMIENDA {formatDateTimeAR(amend.recorded_at)} ·{" "}
                                {amend.operator_name.replace(/ \(enmienda\)$/, "")}: {amend.amendment_reason}{" "}
                                (orig. {orig.items_checked.filter((i) => i.ok).length}/
                                {orig.items_checked.length} OK)
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                          {orig.operator_name}
                          {orig.paper_operator_name ? ` (planilla: ${orig.paper_operator_name})` : ""}
                        </td>
                        </tr>
                      );
                    })}
                    {poesLogs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-slate-400">
                          Sin registros POES en el período seleccionado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>

              {/* 3. CAPAs */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  3. Registro de Desvíos y Acciones Correctivas (CAPAs)
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                      <th className="p-2">Fecha</th>
                      <th className="p-2">Severidad</th>
                      <th className="p-2">Desvío / Acción Correctiva</th>
                      <th className="p-2">Responsable</th>
                      <th className="p-2">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {capas.map((c) => (
                      <tr key={c.id}>
                        <td className="whitespace-nowrap p-2">{formatDateAR(c.created_at)}</td>
                        <td className="p-2 font-semibold uppercase">{c.severity}</td>
                        <td className="p-2">
                          <p className="font-semibold text-slate-900">{c.title}</p>
                          <p className="text-slate-600">{c.description}</p>
                          {c.corrective_action && (
                            <p className="mt-0.5 text-slate-800">
                              <strong>AC:</strong> {c.corrective_action}
                            </p>
                          )}
                        </td>
                        <td className="p-2">{c.responsible}</td>
                        <td className="p-2 uppercase">{c.status.replace("_", " ")}</td>
                      </tr>
                    ))}
                    {capas.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-slate-400">
                          Sin desvíos registrados en el período.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>

              {/* Bloque de firmas */}
              <footer className="print-break-inside-avoid mt-12 grid grid-cols-2 gap-10 border-t border-slate-200 pt-10 text-center text-xs text-slate-600">
                <div>
                  <div className="mx-auto mb-2 w-56 border-b border-slate-400" />
                  <p className="font-semibold text-slate-900">
                    {plant?.technical_director ?? "Director Técnico"}
                  </p>
                  <p>Firma y Matrícula — Dirección Técnica</p>
                </div>
                <div>
                  <div className="mx-auto mb-2 w-56 border-b border-slate-400" />
                  <p className="font-semibold text-slate-900">Responsable de Planta</p>
                  <p>Firma y Aclaración — {plant?.name}</p>
                </div>
              </footer>
            </div>
          )}
        </article>
      </main>
    </div>
  );
}
