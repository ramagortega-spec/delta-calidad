"use client";

import { useEffect, useMemo, useState } from "react";
import { FileDown, FileSignature, Printer, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase } from "@/lib/supabase";
import { formatDateAR, formatDateTimeAR, momentoControl } from "@/lib/format";
import CoaCelda from "@/components/CoaCelda";
import { coaEstadoTexto, coaFueraTexto, fallasRecepcion } from "@/lib/recepciones";
import type { BpmLog, Capa, Checkpoint, DtActivity, IssuedDocument, PoesLog, ReceptionLog, TemperatureLog } from "@/lib/types";
import { BPM } from "@/lib/bpm";
import { TablaBpm } from "@/components/TablaBpm";
import { ListaCorrecciones } from "@/components/CorreccionForm";
import {
  cambiosTexto,
  estaAnulado,
  porRegistro,
  recepcionVigente,
  traerCorrecciones,
  type Correccion,
} from "@/lib/correcciones";
import { LinksInspeccion } from "@/components/LinksInspeccion";
import { VerificacionQR } from "@/components/VerificacionQR";
import { descargarCsv } from "@/lib/csv";
import { diaAR } from "@/lib/agenda";
import { usePlant } from "@/components/PlantProvider";
import { fetchAmendments, latestAmendments } from "@/lib/amendments";
import { textoPeriodo, type PlanillaPapel } from "@/lib/papel";
import { listaMaestra, POE_COLUMNAS, type PoeDocumento } from "@/lib/poe";

export default function AuditReportPage() {
  const { plant, displayName } = usePlant();
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [tempLogs, setTempLogs] = useState<TemperatureLog[]>([]);
  const [poesLogs, setPoesLogs] = useState<PoesLog[]>([]);
  const [capas, setCapas] = useState<Capa[]>([]);
  const [tempAmend, setTempAmend] = useState<Map<string, TemperatureLog>>(new Map());
  const [poesAmend, setPoesAmend] = useState<Map<string, PoesLog>>(new Map());
  const [recepciones, setRecepciones] = useState<ReceptionLog[]>([]);
  const [actividades, setActividades] = useState<DtActivity[]>([]);
  const [bpmLogs, setBpmLogs] = useState<BpmLog[]>([]);
  const [papel, setPapel] = useState<PlanillaPapel[]>([]);
  const [poeDocs, setPoeDocs] = useState<PoeDocumento[]>([]);
  const [correcciones, setCorrecciones] = useState<Map<string, Correccion[]>>(new Map());
  const [rango, setRango] = useState<{ desde: string; hasta: string } | null>(null);
  const [doc, setDoc] = useState<IssuedDocument | null>(null);
  const [emitiendo, setEmitiendo] = useState(false);
  const [emitError, setEmitError] = useState<string | null>(null);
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

      const hasta = new Date();
      const since = new Date(hasta);
      since.setDate(since.getDate() - daysBack);
      const sinceIso = since.toISOString();
      const hastaIso = hasta.toISOString();
      setDoc(null);
      setEmitError(null);

      const [cpRes, tempRes, poesRes, capaRes, recRes, actRes, bpmRes, papelRes, poeRes] = await Promise.all([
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
        supabase
          .from("reception_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .gte("recorded_at", sinceIso)
          .order("recorded_at", { ascending: false }),
        supabase
          .from("dt_activities")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .gte("activity_date", diaAR(sinceIso))
          .order("activity_date", { ascending: false }),
        supabase
          .from("bpm_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .gte("recorded_at", sinceIso)
          .order("recorded_at", { ascending: false }),
        // Planillas en papel archivadas que cubren algún día del período (si falta la migración, vacío).
        supabase
          .from("planillas_papel")
          .select(
            "id, plant_id, checkpoint_id, periodo_desde, periodo_hasta, sha256, media_type, bytes, nota, origen, operator_name, subida_por_nombre, created_at, anulado_at, anulado_motivo, anulado_por_nombre"
          )
          .eq("plant_id", currentPlant.id)
          .gte("periodo_hasta", diaAR(sinceIso))
          .lte("periodo_desde", diaAR(hastaIso))
          .order("periodo_desde", { ascending: true })
          .order("created_at", { ascending: true }),
        // POE: todas las versiones; la lista maestra se arma con la vigencia al final del período.
        supabase.from("poe_documentos").select(POE_COLUMNAS).eq("plant_id", currentPlant.id).lte("created_at", hastaIso),
      ]);
      setPoeDocs(poeRes.error ? [] : ((poeRes.data ?? []) as unknown as PoeDocumento[]));
      setPapel(papelRes.error ? [] : ((papelRes.data ?? []) as PlanillaPapel[]));
      setRango({ desde: sinceIso, hasta: hastaIso });
      setRecepciones(recRes.error ? [] : ((recRes.data ?? []) as ReceptionLog[]));
      setActividades(actRes.error ? [] : ((actRes.data ?? []) as DtActivity[]));
      const bpms = bpmRes.error ? [] : ((bpmRes.data ?? []) as BpmLog[]);
      setBpmLogs(bpms);
      try {
        const recs = recRes.error ? [] : ((recRes.data ?? []) as ReceptionLog[]);
        const [cr, cb] = await Promise.all([
          traerCorrecciones(supabase, "reception_logs", recs.map((x) => x.id)),
          traerCorrecciones(supabase, "bpm_logs", bpms.map((x) => x.id)),
        ]);
        setCorrecciones(porRegistro([...cr, ...cb]));
      } catch {
        setCorrecciones(new Map());
      }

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
  const cpPorId = useMemo(() => new Map(checkpoints.map((c) => [c.id, c])), [checkpoints]);
  const enRango = (iso: string) =>
    !!rango && Date.parse(iso) >= Date.parse(rango.desde) && Date.parse(iso) <= Date.parse(rango.hasta);
  const poesVigentes = useMemo(() => (rango ? listaMaestra(poeDocs, rango.hasta) : []), [poeDocs, rango]);
  // Versiones que se publicaron o dejaron de regir dentro del período.
  const poesCambios = useMemo(
    () =>
      rango
        ? [...poeDocs]
            .filter((d) => enRango(d.created_at) || (d.reemplazado_at !== null && enRango(d.reemplazado_at)))
            .sort((a, b) => (a.codigo === b.codigo ? a.version - b.version : a.codigo.localeCompare(b.codigo, "es")))
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [poeDocs, rango]
  );
  const secPoe = papel.length > 0 ? 8 : 7;
  const outOfRangeCount = tempLogs.filter((t) => (tempAmend.get(t.id) ?? t).is_out_of_range).length;
  const amendCount = tempAmend.size + poesAmend.size + correcciones.size;
  const correccionesCsv = (id: string) =>
    (correcciones.get(id) ?? [])
      .map((c) => `${formatDateTimeAR(c.created_at)} ${c.anula ? "ANULADO" : cambiosTexto(c)}: ${c.reason} (${c.created_by_name})`)
      .join(" | ");
  const openCapasCount = capas.filter((c) => c.status !== "cerrada").length;
  const generatedAt = formatDateTimeAR(doc?.issued_at ?? new Date().toISOString());
  const rechazadas = recepciones.filter(
    (r) => !recepcionVigente(r, correcciones.get(r.id)).accepted && !estaAnulado(correcciones.get(r.id))
  ).length;

  const emitir = async () => {
    if (!plant || !rango) return;
    setEmitiendo(true);
    setEmitError(null);
    const r = await fetch("/api/documentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, kind: "carpeta", desde: rango.desde, hasta: rango.hasta }),
    });
    const j = await r.json().catch(() => ({}));
    setEmitiendo(false);
    if (!r.ok) {
      setEmitError(j.error ?? "No se pudo emitir la carpeta");
      return;
    }
    setDoc(j as IssuedDocument);
  };

  const exportarCsv = () => {
    if (!plant) return;
    const filas: (string | number | null)[][] = [
      ["Tipo", "Fecha y hora", "Punto de control", "Valor", "Resultado", "Detalle", "Operario", "Enmienda"],
    ];
    for (const orig of tempLogs) {
      const a = tempAmend.get(orig.id);
      const t = a ?? orig;
      filas.push([
        "Temperatura",
        formatDateTimeAR(momentoControl(orig)),
        cpMap.get(orig.checkpoint_id) ?? "",
        `${t.recorded_temp} °C (${t.min_allowed} a ${t.max_allowed})`,
        t.is_out_of_range ? "Fuera de rango" : "OK",
        t.corrective_action || t.notes || "",
        orig.operator_name,
        a ? `${formatDateTimeAR(a.recorded_at)} ${a.amendment_reason ?? ""} (orig. ${orig.recorded_temp} °C)` : "",
      ]);
    }
    for (const orig of poesLogs) {
      const a = poesAmend.get(orig.id);
      const p = a ?? orig;
      const fallas = p.items_checked.filter((i) => !i.ok).map((i) => i.item).join("; ");
      filas.push([
        "POES",
        formatDateTimeAR(momentoControl(orig)),
        cpMap.get(orig.checkpoint_id) ?? "",
        `${p.items_checked.filter((i) => i.ok).length}/${p.items_checked.length} ítems`,
        p.all_passed ? "OK" : "Con observaciones",
        [p.shift, p.sanitizer_used, fallas && `No conforme: ${fallas}`, p.notes].filter(Boolean).join(" · "),
        orig.operator_name,
        a ? `${formatDateTimeAR(a.recorded_at)} ${a.amendment_reason ?? ""}` : "",
      ]);
    }
    for (const orig of recepciones) {
      const r = recepcionVigente(orig, correcciones.get(orig.id));
      filas.push([
        "Recepción",
        formatDateTimeAR(r.recorded_at),
        cpMap.get(r.checkpoint_id) ?? "",
        `${r.product} · ${r.supplier} · lote ${r.lot ?? "-"} · vence ${r.expiry_date ?? "-"}${r.recorded_temp !== null ? ` · ${r.recorded_temp} °C` : ""}`,
        estaAnulado(correcciones.get(orig.id)) ? "Anulada" : r.accepted ? "Aceptada" : "Rechazada",
        [
          `COA: ${coaEstadoTexto(r)}${r.coa_sha256 ? ` (SHA-256 ${r.coa_sha256})` : ""}`,
          coaFueraTexto(r) && `Fuera de especificación: ${coaFueraTexto(r)}`,
          ...fallasRecepcion(r)
            .filter((f) => !f.startsWith("COA"))
            .map((f) => (f === "llegó vencido" ? f : `${f} no conforme`)),
          r.rejection_reason,
          r.notes,
        ].filter(Boolean).join(" · "),
        r.operator_name,
        correccionesCsv(orig.id),
      ]);
    }
    for (const c of capas) {
      filas.push([
        "Desvío / CAPA",
        formatDateTimeAR(c.created_at),
        c.checkpoint_id ? cpMap.get(c.checkpoint_id) ?? "" : "",
        c.severity,
        c.status.replace("_", " "),
        [c.title, c.description, c.root_cause && `Causa raíz: ${c.root_cause}`, c.corrective_action && `AC: ${c.corrective_action}`, c.closed_at && `Cerrada: ${formatDateAR(c.closed_at)}`].filter(Boolean).join(" · "),
        c.reported_by,
        "",
      ]);
    }
    for (const b of bpmLogs) {
      filas.push([
        BPM[b.control_type]?.nombre ?? b.control_type,
        formatDateTimeAR(b.recorded_at),
        cpMap.get(b.checkpoint_id) ?? "",
        b.resumen,
        estaAnulado(correcciones.get(b.id)) ? "Anulado" : b.conforme ? "Conforme" : "No conforme",
        [
          b.fallas.length ? `No conforme: ${b.fallas.join("; ")}` : "",
          b.firmas?.length ? `Asistentes: ${b.firmas.map((f) => f.name).join(", ")}` : "",
          b.notes,
        ].filter(Boolean).join(" · "),
        b.operator_name,
        correccionesCsv(b.id),
      ]);
    }
    for (const a of actividades) {
      filas.push(["Bitácora DT", a.activity_date, "", a.kind, "", a.description, a.author_name, ""]);
    }
    descargarCsv(`delta-${plant.slug}-${diaAR(new Date())}.csv`, filas);
  };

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
          <div className="flex flex-wrap gap-2">
            <button
              onClick={exportarCsv}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileDown className="h-4 w-4" />
              Excel (CSV)
            </button>
            {!doc && (
              <button
                onClick={emitir}
                disabled={loading || emitiendo}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <FileSignature className="h-4 w-4" />
                {emitiendo ? "Emitiendo…" : "Emitir carpeta verificable"}
              </button>
            )}
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Printer className="h-4 w-4" />
              Descargar PDF
            </button>
          </div>
        </div>

        {plant && <LinksInspeccion plantId={plant.id} />}

        {emitError && (
          <div className="no-print mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{emitError}</div>
        )}

        {/* Documento formal imprimible */}
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10 print:border-0 print:p-0 print:shadow-none">
          {/* Encabezado oficial */}
          <header className="border-b-2 border-slate-900 pb-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                  <ShieldCheck className="h-4 w-4" />
                  Carpeta de inspección · BPM / POES / CAPAs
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
                <p>
                  Período: {rango ? `${formatDateAR(rango.desde)} al ${formatDateAR(rango.hasta)}` : `últimos ${daysBack} días`}
                </p>
                <p>{doc ? "Emitido" : "Generado"}: {generatedAt}</p>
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
              <section className="grid grid-cols-5 gap-3 text-center">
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
                  <p className="text-xs text-slate-500">Recepciones (rechazadas)</p>
                  <p className="text-xl font-bold text-slate-900">
                    {recepciones.length}
                    {rechazadas > 0 && <span className="text-red-700"> ({rechazadas})</span>}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">CAPAs abiertas</p>
                  <p className="text-xl font-bold text-amber-700">{openCapasCount}</p>
                </div>
              </section>
              {/* Índice por requisito */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Contenido</h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 text-slate-600">
                      <th className="py-1.5 pr-2">Sección</th>
                      <th className="py-1.5 pr-2">Requisito</th>
                      <th className="py-1.5 text-right">Registros</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ["1. Temperaturas de cámaras y equipos", "CAA art. 18 quater; Res. GMC 80/96 4.1.4.2.3", tempLogs.length],
                      ["2. POES de limpieza y desinfección", "CAA art. 18 bis; Res. SENASA 233/98 cap. XXXI", poesLogs.length],
                      ["3. Recepción de materias primas", "CAA arts. 16 inc. 4 y 18 tris (trazabilidad)", recepciones.length],
                      ["4. Desvíos y acciones correctivas", "CAA art. 18 bis IV.c (HACCP)", capas.length],
                      ["5. Actividades del Director Técnico", "CAA art. 17 (Res. Conj. 6/2025)", actividades.length],
                      ["6. Otros registros BPM (plagas, agua, calibración, capacitaciones, alérgenos, carnets)", "Res. GMC 80/96 (BPM)", bpmLogs.length],
                      ...(papel.length
                        ? [["7. Planillas en papel archivadas (fotos)", "Res. GMC 80/96 (documentación y registros)", papel.length]]
                        : []),
                      ...(poesVigentes.length
                        ? [[`${secPoe}. Procedimientos (POE) vigentes`, "CAA art. 18 bis; Res. SENASA 233/98 cap. XXXI", poesVigentes.length]]
                        : []),
                    ].map(([sec, req, n]) => (
                      <tr key={String(sec)}>
                        <td className="py-1.5 pr-2 font-medium text-slate-900">{sec}</td>
                        <td className="py-1.5 pr-2 text-slate-600">{req}</td>
                        <td className="py-1.5 text-right tabular-nums">{n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-[11px] text-slate-500">
                  Cada registro tiene la hora del servidor y la firma con PIN de quien lo cargó. Ningún registro se
                  puede editar ni borrar; las correcciones figuran como enmiendas, junto al valor original.
                </p>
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
                  1. Temperaturas de cámaras y equipos
                  <span className="ml-2 text-xs font-normal text-slate-500">CAA art. 18 quater</span>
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
                          {orig.origin === "sensor" && (<span className="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800" title="Lectura enviada por un sensor conectado">SENSOR</span>)}
                            {orig.hora_telefono && (<span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800" title={`Cargado sin señal a las ${formatDateTimeAR(orig.hora_telefono)} (hora del teléfono); llegó al servidor el ${formatDateTimeAR(orig.recorded_at)}`}>SIN SEÑAL</span>)}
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
                  2. POES de limpieza y desinfección
                  <span className="ml-2 text-xs font-normal text-slate-500">CAA art. 18 bis · Res. SENASA 233/98</span>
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
                            {orig.hora_telefono && (<span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800" title={`Cargado sin señal a las ${formatDateTimeAR(orig.hora_telefono)} (hora del teléfono); llegó al servidor el ${formatDateTimeAR(orig.recorded_at)}`}>SIN SEÑAL</span>)}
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
                            {orig.evidencia_path && (
                              <a
                                href={`/api/evidencia/poes/${orig.id}`}
                                target="_blank"
                                rel="noreferrer"
                                title={`SHA-256 ${orig.evidencia_sha256}`}
                                className="ml-1 text-xs text-sky-700 underline"
                              >
                                foto
                              </a>
                            )}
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

              {/* 3. Recepción */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  3. Recepción de materias primas
                  <span className="ml-2 text-xs font-normal text-slate-500">CAA arts. 16 inc. 4 y 18 tris</span>
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                      <th className="p-2">Fecha / Hora</th>
                      <th className="p-2">Producto · Proveedor</th>
                      <th className="p-2">Lote · Vence</th>
                      <th className="p-2">Temp.</th>
                      <th className="p-2">COA</th>
                      <th className="p-2">Verificaciones</th>
                      <th className="p-2">Decisión</th>
                      <th className="p-2">Operario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {recepciones.map((orig) => {
                      const cs = correcciones.get(orig.id);
                      const anulado = estaAnulado(cs);
                      const r = recepcionVigente(orig, cs);
                      const fallas = fallasRecepcion(r);
                      return (
                        <tr key={orig.id} className={anulado ? "bg-slate-50 text-slate-500" : ""}>
                          <td className="whitespace-nowrap p-2">{formatDateTimeAR(r.recorded_at)}</td>
                          <td className="p-2">
                            <span className="font-medium">{r.product}</span> · {r.supplier}
                            {r.quantity ? ` · ${r.quantity}` : ""}
                          </td>
                          <td className="whitespace-nowrap p-2">
                            {r.lot ?? "—"} · {r.expiry_date ? r.expiry_date.split("-").reverse().join("/") : "—"}
                          </td>
                          <td className={`whitespace-nowrap p-2 ${r.temp_out_of_range ? "font-bold text-red-700" : ""}`}>
                            {r.recorded_temp !== null ? `${r.recorded_temp} °C` : "—"}
                          </td>
                          <td className="p-2">
                            <CoaCelda r={r} />
                          </td>
                          <td className="p-2">{fallas.length ? <span className="font-semibold text-red-700">No conforme: {fallas.join(", ")}</span> : "Conforme"}</td>
                          <td className="p-2">
                            {anulado ? (
                              <span className="font-semibold text-slate-600">ANULADA</span>
                            ) : r.accepted ? (
                              <span className="font-semibold text-emerald-700">ACEPTADA</span>
                            ) : (
                              <span className="font-bold text-red-700">RECHAZADA{r.rejection_reason ? `: ${r.rejection_reason}` : ""}</span>
                            )}
                          </td>
                          <td className="p-2">
                            {r.operator_name}
                            <ListaCorrecciones lista={cs} />
                          </td>
                        </tr>
                      );
                    })}
                    {recepciones.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-4 text-center text-slate-400">Sin recepciones en el período.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {rechazadas > 0 && (
                  <p className="mt-1 text-[11px] text-slate-600">{rechazadas} recepción(es) rechazada(s) en el período.</p>
                )}
              </section>

              {/* 4. CAPAs */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  4. Desvíos y acciones correctivas (CAPAs)
                  <span className="ml-2 text-xs font-normal text-slate-500">CAA art. 18 bis IV.c</span>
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
                          {c.root_cause && (
                            <p className="mt-0.5 text-slate-800">
                              <strong>Causa raíz:</strong> {c.root_cause}
                            </p>
                          )}
                          {c.corrective_action && (
                            <p className="mt-0.5 text-slate-800">
                              <strong>AC:</strong> {c.corrective_action}
                            </p>
                          )}
                        </td>
                        <td className="p-2">{c.responsible}</td>
                        <td className="p-2 uppercase">
                          {c.status.replace("_", " ")}
                          {c.closed_at && <span className="block normal-case text-slate-500">{formatDateAR(c.closed_at)}</span>}
                        </td>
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

              {/* 5. Bitácora del DT */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  5. Actividades del Director Técnico
                  <span className="ml-2 text-xs font-normal text-slate-500">CAA art. 17</span>
                </h2>
                {actividades.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin actividades registradas en el período.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <tbody className="divide-y divide-slate-200">
                      {actividades.map((a) => (
                        <tr key={a.id}>
                          <td className="whitespace-nowrap p-2">{a.activity_date.split("-").reverse().join("/")}</td>
                          <td className="p-2">{a.description}</td>
                          <td className="p-2">{a.author_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {/* 6. Otros registros BPM */}
              <section className="print-break-inside-avoid">
                <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                  6. Otros registros BPM
                  <span className="ml-2 text-xs font-normal text-slate-500">Res. GMC 80/96</span>
                </h2>
                <TablaBpm logs={bpmLogs} puntos={cpPorId} detalle correcciones={correcciones} />
              </section>

              {/* 7. Planillas en papel archivadas */}
              {papel.length > 0 && (
                <section className="print-break-inside-avoid">
                  <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                    7. Planillas en papel archivadas
                    <span className="ml-2 text-xs font-normal text-slate-500">Fotos de las planillas completadas a mano</span>
                  </h2>
                  <p className="mb-2 text-xs text-slate-600">
                    Cada foto se archivó tal cual, con la firma de quien la subió y su huella SHA-256. El papel original queda
                    en planta.
                  </p>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 text-slate-600">
                        <th className="py-1.5 pr-2">Período</th>
                        <th className="py-1.5 pr-2">Punto de control</th>
                        <th className="py-1.5 pr-2">Archivada</th>
                        <th className="py-1.5 pr-2">Huella</th>
                        <th className="no-print py-1.5">Foto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {papel.map((h) => (
                        <tr key={h.id} className={h.anulado_at ? "text-slate-400" : ""}>
                          <td className="py-1.5 pr-2">{textoPeriodo(h.periodo_desde, h.periodo_hasta)}</td>
                          <td className="py-1.5 pr-2">
                            {cpMap.get(h.checkpoint_id) ?? "—"}
                            {h.nota && <span className="block text-slate-500">{h.nota}</span>}
                          </td>
                          <td className="py-1.5 pr-2">
                            {formatDateTimeAR(h.created_at)} · {h.subida_por_nombre}
                            {h.anulado_at && (
                              <span className="block text-red-700">
                                Anulada por {h.anulado_por_nombre}: {h.anulado_motivo}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 pr-2 font-mono text-[10px]">{h.sha256.slice(0, 16)}…</td>
                          <td className="no-print py-1.5">
                            <a href={`/api/papel/${h.id}/foto`} target="_blank" rel="noreferrer" className="text-emerald-700 underline">
                              Ver
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {/* Lista maestra de POE */}
              {poesVigentes.length > 0 && (
                <section className="print-break-inside-avoid">
                  <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">
                    {secPoe}. Procedimientos (POE) vigentes
                    <span className="ml-2 text-xs font-normal text-slate-500">Lista maestra al final del período</span>
                  </h2>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 text-slate-600">
                        <th className="py-1.5 pr-2">Código</th>
                        <th className="py-1.5 pr-2">Título</th>
                        <th className="py-1.5 pr-2">Versión</th>
                        <th className="py-1.5 pr-2">Rige desde</th>
                        <th className="py-1.5 pr-2">Huella</th>
                        <th className="no-print py-1.5">Archivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {poesVigentes.map((d) => (
                        <tr key={d.id}>
                          <td className="py-1.5 pr-2 font-medium">{d.codigo}</td>
                          <td className="py-1.5 pr-2">{d.titulo}</td>
                          <td className="py-1.5 pr-2">{d.version}</td>
                          <td className="py-1.5 pr-2">{d.vigente_desde.split("-").reverse().join("/")}</td>
                          <td className="py-1.5 pr-2 font-mono text-[10px]">{d.sha256.slice(0, 16)}…</td>
                          <td className="no-print py-1.5">
                            <a href={`/api/poe/${d.id}/archivo`} target="_blank" rel="noreferrer" className="text-emerald-700 underline">
                              Ver
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {poesCambios.length > 0 && (
                    <div className="mt-3 text-xs text-slate-600">
                      <p className="font-semibold text-slate-800">Cambios en el período</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5">
                        {poesCambios.map((d) => (
                          <li key={d.id}>
                            {d.codigo} v{d.version}:{" "}
                            {enRango(d.created_at) ? `publicada el ${formatDateAR(d.created_at)}` : "ya regía"}
                            {d.motivo ? ` (${d.motivo})` : ""}
                            {d.reemplazado_at && enRango(d.reemplazado_at)
                              ? d.reemplazado_por
                                ? `; reemplazada el ${formatDateAR(d.reemplazado_at)}`
                                : `; dada de baja el ${formatDateAR(d.reemplazado_at)} (${d.baja_motivo})`
                              : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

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

              {doc ? (
                <VerificacionQR doc={doc} />
              ) : (
                <p className="no-print text-xs text-slate-500">
                  Emití la carpeta para sumarle un QR con el que un inspector o auditor verifica que los registros no
                  fueron alterados.
                </p>
              )}
            </div>
          )}
        </article>
      </main>
    </div>
  );
}
