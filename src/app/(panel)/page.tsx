"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  PencilLine,
  FileText,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Thermometer,
  Truck,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase } from "@/lib/supabase";
import { usePlant } from "@/components/PlantProvider";
import { AmendmentForm } from "@/components/AmendmentForm";
import { CorreccionForm, ListaCorrecciones } from "@/components/CorreccionForm";
import { ColasTelefonos } from "@/components/ColasTelefonos";
import {
  estaAnulado,
  porRegistro,
  recepcionVigente,
  traerCorrecciones,
  type Correccion,
} from "@/lib/correcciones";
import { fetchAmendments, latestAmendments } from "@/lib/amendments";
import { formatDateTimeAR, isToday, momentoControl, ordenPuntos } from "@/lib/format";
import { PERIOD_LABEL, estadoPunto } from "@/lib/agenda";
import { desdePeriodos, momentosPorPunto } from "@/lib/pendientes";
import CoaCelda from "@/components/CoaCelda";
import { CapaCard } from "@/components/CapaCard";
import { fallasRecepcion } from "@/lib/recepciones";
import { BPM, esBpm, limitesBpmTexto } from "@/lib/bpm";
import { TablaBpm } from "@/components/TablaBpm";
import { PrimerosPasos } from "@/components/PrimerosPasos";
import type {
  BpmLog,
  Capa,
  Checkpoint,
  PoesLog,
  ReceptionLog,
  TemperatureLog,
} from "@/lib/types";

export default function DashboardPage() {
  const { plant, canWrite, loading: plantLoading, error: plantError } = usePlant();
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [tempLogs, setTempLogs] = useState<TemperatureLog[]>([]);
  const [poesLogs, setPoesLogs] = useState<PoesLog[]>([]);
  const [capas, setCapas] = useState<Capa[]>([]);
  const [recepciones, setRecepciones] = useState<ReceptionLog[]>([]);
  const [bpmLogs, setBpmLogs] = useState<BpmLog[]>([]);
  const [momentos, setMomentos] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"temps" | "poes" | "recepciones" | "bpm" | "capas">("temps");
  const [tempAmend, setTempAmend] = useState<Map<string, TemperatureLog>>(new Map());
  const [poesAmend, setPoesAmend] = useState<Map<string, PoesLog>>(new Map());
  const [amending, setAmending] = useState<string | null>(null);
  const [correcciones, setCorrecciones] = useState<Map<string, Correccion[]>>(new Map());
  const [corrigiendo, setCorrigiendo] = useState<string | null>(null);
  const [qrTokens, setQrTokens] = useState<Record<string, string>>({});
  const [qrTokenError, setQrTokenError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!plant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const currentPlant = plant;
      // Solo registros originales; las enmiendas se traen aparte y se muestran junto al original.
      const [cpRes, tempRes, poesRes, capaRes, recRes, momentosRes, bpmRes] = await Promise.all([
        supabase
          .from("checkpoints")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .eq("active", true)
          .order("control_type", { ascending: true }),
        supabase
          .from("temperature_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .is("amends_id", null)
          .order("recorded_at", { ascending: false })
          .limit(30),
        supabase
          .from("poes_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .is("amends_id", null)
          .order("recorded_at", { ascending: false })
          .limit(30),
        supabase
          .from("capas")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("reception_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .order("recorded_at", { ascending: false })
          .limit(30),
        momentosPorPunto(supabase, [currentPlant.id], desdePeriodos()),
        supabase
          .from("bpm_logs")
          .select("*")
          .eq("plant_id", currentPlant.id)
          .order("recorded_at", { ascending: false })
          .limit(30),
      ]);

      if (cpRes.error) throw cpRes.error;
      if (tempRes.error) throw tempRes.error;
      if (poesRes.error) throw poesRes.error;
      if (capaRes.error) throw capaRes.error;
      // Si la migración de fase A todavía no se aplicó, la tabla no existe: se muestra vacía.
      setRecepciones(recRes.error ? [] : ((recRes.data ?? []) as ReceptionLog[]));
      setMomentos(momentosRes);
      // Igual con los registros BPM si la migración de la fase 1 no se aplicó.
      const bpms = bpmRes.error ? [] : ((bpmRes.data ?? []) as BpmLog[]);
      setBpmLogs(bpms);
      // Correcciones de recepciones y BPM (sin la migración 20261220 la lista queda vacía).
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

      const temps = (tempRes.data ?? []) as TemperatureLog[];
      const poes = (poesRes.data ?? []) as PoesLog[];
      const [tempA, poesA] = await Promise.all([
        fetchAmendments<TemperatureLog>(supabase, "temperature_logs", temps.map((t) => t.id)),
        fetchAmendments<PoesLog>(supabase, "poes_logs", poes.map((p) => p.id)),
      ]);

      setCheckpoints(((cpRes.data ?? []) as Checkpoint[]).sort(ordenPuntos));
      setTempLogs(temps);
      setPoesLogs(poes);
      setTempAmend(latestAmendments(tempA));
      setPoesAmend(latestAmendments(poesA));
      setCapas((capaRes.data ?? []) as Capa[]);

      // Tokens firmados para el atajo "Cargar registro" (simula escanear el cartel).
      // Si falla, no rompe el tablero: los botones quedan en "Sin token" con el motivo.
      try {
        const tokRes = await fetch(`/api/qr-tokens?plant=${encodeURIComponent(currentPlant.slug)}`);
        const tok = (await tokRes.json().catch(() => ({}))) as { tokens?: Record<string, string>; error?: string };
        setQrTokens(tok.tokens ?? {});
        setQrTokenError(tokRes.ok ? null : tok.error ?? `Error ${tokRes.status} al pedir tokens QR`);
      } catch {
        setQrTokens({});
        setQrTokenError("No se pudieron pedir los tokens QR");
      }
    } catch (err) {
      console.error("tablero:", err);
      setError("No se pudieron cargar los datos del tablero. Revisá la conexión y tocá Actualizar.");
    } finally {
      setLoading(false);
    }
  }, [plant]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const checkpointById = new Map(checkpoints.map((cp) => [cp.id, cp]));
  // Valor vigente de cada registro: la última enmienda si existe, si no el original.
  const effTemp = (t: TemperatureLog) => tempAmend.get(t.id) ?? t;
  const effPoes = (p: PoesLog) => poesAmend.get(p.id) ?? p;
  const tempsToday = tempLogs.filter((t) => isToday(momentoControl(t)));
  const poesToday = poesLogs.filter((p) => isToday(momentoControl(p)));
  const recsToday = recepciones.filter((r) => isToday(r.recorded_at) && !estaAnulado(correcciones.get(r.id))).length;
  const sumarCorreccion = (c: Correccion) => {
    setCorrecciones((prev) => new Map(prev).set(c.record_id, [...(prev.get(c.record_id) ?? []), c]));
    setCorrigiendo(null);
  };
  const botonCorregir = (id: string) =>
    canWrite && corrigiendo !== id && !estaAnulado(correcciones.get(id)) ? (
      <button
        onClick={() => setCorrigiendo(id)}
        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
      >
        <PencilLine className="h-3 w-3" /> Corregir
      </button>
    ) : null;
  const alertsCount = tempLogs.filter((t) => effTemp(t).is_out_of_range).length;
  const openCapas = capas.filter((c) => c.status !== "cerrada");

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Encabezado de planta */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                Planta activa
              </span>
              {plant?.rne && (
                <span className="text-xs font-medium text-slate-500">{plant.rne}</span>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {plant?.name ?? (plantLoading ? "Cargando planta..." : "Sin planta")}
            </h1>
            {plant && (
              <p className="text-sm text-slate-600">
                {plant.industry} · {plant.location} · DT: {plant.technical_director}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Actualizar
            </button>
            <Link
              href="/qr"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="h-4 w-4" />
              Carteles QR
            </Link>
            <Link
              href="/auditoria"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <FileText className="h-4 w-4" />
              Carpeta de inspección
            </Link>
          </div>
        </div>

        {(error || plantError) && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {plantError ?? error}
          </div>
        )}

        {plant && canWrite && !loading && !error && (
          <PrimerosPasos
            plantId={plant.id}
            hayPuntos={checkpoints.length > 0}
            hayRegistros={tempLogs.length + poesLogs.length + recepciones.length + bpmLogs.length > 0}
          />
        )}

        {plant && !loading && !error && <ColasTelefonos plantId={plant.id} />}

        {/* KPIs rápidos */}
        <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Controles hoy</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {tempsToday.length + poesToday.length + recsToday}
            </p>
            <p className="text-xs text-slate-500">
              {tempsToday.length} temp. · {poesToday.length} POES · {recsToday} recep.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Temp. fuera de rango</span>
              <Thermometer className="h-4 w-4 text-red-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{alertsCount}</p>
            <p className="text-xs text-slate-500">En los últimos registros</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>CAPAs abiertas</span>
              <ShieldAlert className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{openCapas.length}</p>
            <p className="text-xs text-slate-500">{capas.length} registradas en total</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Puntos QR activos</span>
              <QrCode className="h-4 w-4 text-slate-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{checkpoints.length}</p>
            <p className="text-xs text-slate-500">Listos para escanear en planta</p>
          </div>
        </section>

        {/* Semáforo diario por punto de control */}
        <section className="mb-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Semáforo diario por equipo / sector
            </h2>
            <span className="hidden text-xs text-slate-500 sm:inline">
              &ldquo;Cargar registro&rdquo; abre el mismo formulario que el QR del sector
            </span>
          </div>

          {plant && !loading && checkpoints.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <QrCode className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="mt-3 font-semibold text-slate-900">Todavía no hay puntos de control</p>
              <p className="mt-1 text-sm text-slate-600">
                Cada equipo o sector que se controla (una cámara, la sala de elaboración, la recepción) es un punto con su cartel QR.
              </p>
              {canWrite && (
                <Link
                  href="/configuracion"
                  className="mt-4 inline-flex rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Crear el primer punto
                </Link>
              )}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {checkpoints.map((cp) => {
              // Pendientes del período en curso según la frecuencia del punto (día, semana o mes).
              const estado = estadoPunto(cp, momentos.get(cp.id) ?? []);
              const faltaLabel = `Faltan ${estado.faltan} ${PERIOD_LABEL[estado.freq]}`;
              const lastRec = recepciones.find((r) => r.checkpoint_id === cp.id);
              const recsHoy = recepciones.filter((r) => r.checkpoint_id === cp.id && isToday(r.recorded_at)).length;

              const lastTempOrig = tempLogs.find((t) => t.checkpoint_id === cp.id);
              const lastPoesOrig = poesLogs.find((p) => p.checkpoint_id === cp.id);
              const lastTemp = lastTempOrig && effTemp(lastTempOrig);
              const lastPoes = lastPoesOrig && effPoes(lastPoesOrig);

              let statusColor = "bg-emerald-500";
              let statusLabel = "Al día";

              if (cp.control_type === "temperature") {
                if (lastTemp?.is_out_of_range) {
                  statusColor = "bg-red-500";
                  statusLabel = `Alerta (${lastTemp.recorded_temp} °C)`;
                } else if (estado.faltan > 0) {
                  statusColor = "bg-amber-400";
                  statusLabel = faltaLabel;
                }
              } else if (cp.control_type === "poes") {
                if (lastPoes && !lastPoes.all_passed) {
                  statusColor = "bg-red-500";
                  statusLabel = "Con observaciones";
                } else if (estado.faltan > 0) {
                  statusColor = "bg-amber-400";
                  statusLabel = faltaLabel;
                }
              } else if (cp.control_type === "reception") {
                const obs =
                  lastRec &&
                  (!lastRec.accepted || !lastRec.transport_ok || !lastRec.packaging_ok || !lastRec.label_ok || lastRec.temp_out_of_range);
                statusColor = obs ? "bg-red-500" : "bg-emerald-500";
                statusLabel = obs
                  ? lastRec!.accepted
                    ? "Última con observaciones"
                    : "Última rechazada"
                  : `${recsHoy} hoy`;
              } else if (esBpm(cp.control_type)) {
                const ultimo = bpmLogs.find((l) => l.checkpoint_id === cp.id);
                if (ultimo && !ultimo.conforme) {
                  statusColor = "bg-red-500";
                  statusLabel = "Último no conforme";
                } else if (cp.daily_target > 0 && estado.faltan > 0) {
                  statusColor = "bg-amber-400";
                  statusLabel = faltaLabel;
                } else if (!ultimo) {
                  statusColor = "bg-slate-300";
                  statusLabel = "Sin registros";
                }
              } else {
                statusColor = openCapas.length > 0 ? "bg-amber-400" : "bg-emerald-500";
                statusLabel =
                  openCapas.length > 0 ? `${openCapas.length} abiertas` : "Sin pendientes";
              }

              return (
                <div
                  key={cp.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${statusColor}`} />
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {cp.control_type === "temperature"
                            ? `Temperatura (${cp.min_temp} a ${cp.max_temp} °C)`
                            : cp.control_type === "poes"
                            ? "POES Limpieza"
                            : cp.control_type === "reception"
                            ? "Recepción de materias primas"
                            : esBpm(cp.control_type)
                            ? `${BPM[cp.control_type].nombre}${
                                BPM[cp.control_type].limites
                                  ? ` (${limitesBpmTexto(cp.control_type, cp.min_temp, cp.max_temp)})`
                                  : ""
                              }`
                            : "Desvíos / CAPAs"}
                        </span>
                      </div>
                      <h3 className="mt-1 font-semibold text-slate-900">{cp.name}</h3>
                    </div>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                      {statusLabel}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="text-xs text-slate-500">
                      {cp.control_type === "temperature" && lastTemp && (
                        <>
                          Último: <strong>{lastTemp.recorded_temp} °C</strong> ·{" "}
                          {formatDateTimeAR(momentoControl(lastTempOrig!))}
                          {lastTempOrig!.origin === "foto" && (<span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800" title={`Planilla en papel transcripta por foto; cargada el ${formatDateTimeAR(lastTempOrig!.recorded_at)}`}>FOTO</span>)}
                        </>
                      )}
                      {cp.control_type === "poes" && lastPoes && (
                        <>
                          Último: <strong>{lastPoes.shift}</strong> ·{" "}
                          {formatDateTimeAR(momentoControl(lastPoesOrig!))}
                          {lastPoesOrig!.origin === "foto" && (<span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800" title={`Planilla en papel transcripta por foto; cargada el ${formatDateTimeAR(lastPoesOrig!.recorded_at)}`}>FOTO</span>)}
                        </>
                      )}
                      {cp.control_type === "capa" && (
                        <>Reporte directo de desvíos desde planta</>
                      )}
                      {cp.control_type === "reception" && lastRec && (
                        <>
                          Última: <strong>{lastRec.product}</strong> · {formatDateTimeAR(lastRec.recorded_at)}
                        </>
                      )}
                      {esBpm(cp.control_type) &&
                        (() => {
                          const ultimo = bpmLogs.find((l) => l.checkpoint_id === cp.id);
                          return ultimo ? (
                            <>
                              Último: <strong>{ultimo.resumen}</strong> · {formatDateTimeAR(ultimo.recorded_at)}
                            </>
                          ) : null;
                        })()}
                    </div>

                    {plant && qrTokens[cp.qr_code] ? (
                      <Link
                        href={`/c/${plant.slug}/${cp.qr_code}?t=${qrTokens[cp.qr_code]}`}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Cargar registro →
                      </Link>
                    ) : plant ? (
                      <span
                        className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500"
                        title={qrTokenError ? "No se pudo preparar el acceso a este punto. Tocá Actualizar." : "Este punto todavía no tiene QR."}
                      >
                        QR no disponible
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Pestañas de historial */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex border-b border-slate-200 px-4">
            {[
              { id: "temps" as const, label: `Temperaturas (${tempLogs.length})`, icon: Thermometer },
              { id: "poes" as const, label: `POES Limpieza (${poesLogs.length})`, icon: Sparkles },
              { id: "recepciones" as const, label: `Recepciones (${recepciones.length})`, icon: Truck },
              { id: "bpm" as const, label: `Otros BPM (${bpmLogs.length})`, icon: ClipboardCheck },
              { id: "capas" as const, label: `Desvíos / CAPAs (${capas.length})`, icon: AlertTriangle },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-medium transition ${
                  activeTab === id
                    ? "border-emerald-600 text-emerald-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          <div className="p-4">
            {activeTab === "temps" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 pr-4">Fecha / Hora</th>
                      <th className="py-2 pr-4">Equipo</th>
                      <th className="py-2 pr-4">Lectura</th>
                      <th className="py-2 pr-4">Estado</th>
                      <th className="py-2 pr-4">Operario</th>
                      <th className="py-2">Observación / Acción correctiva</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tempLogs.map((orig) => {
                      const amend = tempAmend.get(orig.id);
                      const log = amend ?? orig;
                      return (
                        <Fragment key={orig.id}>
                          <tr>
                            <td className="whitespace-nowrap py-2.5 pr-4 text-slate-600">
                              {formatDateTimeAR(momentoControl(orig))}
                              {orig.origin === "foto" && (<span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800" title={`Planilla en papel transcripta por foto; cargada el ${formatDateTimeAR(orig.recorded_at)}`}>FOTO</span>)}
                            </td>
                            <td className="py-2.5 pr-4 font-medium text-slate-900">
                              {checkpointById.get(orig.checkpoint_id)?.name ?? "Equipo"}
                            </td>
                            <td className="whitespace-nowrap py-2.5 pr-4 font-semibold">
                              {log.recorded_temp} °C
                              {amend && (
                                <span className="ml-1 text-xs font-normal text-slate-400 line-through">
                                  {orig.recorded_temp} °C
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-4">
                              {log.is_out_of_range ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                                  <AlertTriangle className="h-3 w-3" /> Fuera de rango
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" /> OK
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-4 text-slate-700">
                              {orig.operator_name}
                              {orig.paper_operator_name ? ` (planilla: ${orig.paper_operator_name})` : ""}
                            </td>
                            <td className="py-2.5 text-xs text-slate-600">
                              {log.corrective_action ? (
                                <span className="font-medium text-red-700">
                                  AC: {log.corrective_action}
                                </span>
                              ) : (
                                log.notes || orig.notes || "—"
                              )}
                              {amend && (
                                <p className="mt-1 text-amber-800">
                                  Enmendado por {amend.operator_name.replace(/ \(enmienda\)$/, "")} el{" "}
                                  {formatDateTimeAR(amend.recorded_at)}: {amend.amendment_reason}
                                </p>
                              )}
                              {canWrite && amending !== orig.id && (
                                <button
                                  onClick={() => setAmending(orig.id)}
                                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                                >
                                  <PencilLine className="h-3 w-3" /> Enmendar
                                </button>
                              )}
                            </td>
                          </tr>
                          {amending === orig.id && (
                            <tr>
                              <td colSpan={6} className="pb-3">
                                <AmendmentForm
                                  kind="temperature"
                                  original={orig}
                                  current={log}
                                  onCancel={() => setAmending(null)}
                                  onDone={(a) => {
                                    setTempAmend((prev) => new Map(prev).set(orig.id, a));
                                    setAmending(null);
                                  }}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === "poes" && (
              <div className="space-y-3">
                {poesLogs.map((orig) => {
                  const amend = poesAmend.get(orig.id);
                  const log = amend ?? orig;
                  const passedCount = log.items_checked.filter((i) => i.ok).length;
                  return (
                    <div
                      key={orig.id}
                      className="rounded-lg border border-slate-200 p-3.5 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900">
                            {checkpointById.get(orig.checkpoint_id)?.name ?? "Sector"}
                          </span>
                          <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            {orig.shift}
                          </span>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            log.all_passed
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {passedCount}/{log.items_checked.length} ítems OK
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> {formatDateTimeAR(momentoControl(orig))}
                          {orig.origin === "foto" && (<span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800" title={`Planilla en papel transcripta por foto; cargada el ${formatDateTimeAR(orig.recorded_at)}`}>FOTO</span>)}
                        </span>
                        <span>
                          Operario: {orig.operator_name}
                          {orig.paper_operator_name ? ` (planilla: ${orig.paper_operator_name})` : ""}
                        </span>
                        {log.sanitizer_used && <span>Sanitizante: {log.sanitizer_used}</span>}
                      </div>
                      {(log.notes || orig.notes) && (
                        <p className="mt-2 text-xs text-slate-700">Notas: {log.notes || orig.notes}</p>
                      )}
                      {amend && (
                        <p className="mt-2 text-xs text-amber-800">
                          Enmendado por {amend.operator_name.replace(/ \(enmienda\)$/, "")} el{" "}
                          {formatDateTimeAR(amend.recorded_at)}: {amend.amendment_reason} (original:{" "}
                          {orig.items_checked.filter((i) => i.ok).length}/{orig.items_checked.length} OK)
                        </p>
                      )}
                      {canWrite && amending !== orig.id && (
                        <button
                          onClick={() => setAmending(orig.id)}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          <PencilLine className="h-3 w-3" /> Enmendar
                        </button>
                      )}
                      {amending === orig.id && (
                        <div className="mt-3">
                          <AmendmentForm
                            kind="poes"
                            original={orig}
                            current={log}
                            onCancel={() => setAmending(null)}
                            onDone={(a) => {
                              setPoesAmend((prev) => new Map(prev).set(orig.id, a));
                              setAmending(null);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === "recepciones" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 pr-4">Fecha / Hora</th>
                      <th className="py-2 pr-4">Proveedor / Producto</th>
                      <th className="py-2 pr-4">Lote · Vence</th>
                      <th className="py-2 pr-4">Temp.</th>
                      <th className="py-2 pr-4">COA</th>
                      <th className="py-2 pr-4">Verificaciones</th>
                      <th className="py-2 pr-4">Decisión</th>
                      <th className="py-2">Operario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recepciones.map((orig) => {
                      const cs = correcciones.get(orig.id);
                      const anulado = estaAnulado(cs);
                      const r = recepcionVigente(orig, cs);
                      const fallas = fallasRecepcion(r);
                      return (
                        <Fragment key={orig.id}>
                        <tr className={anulado ? "bg-slate-50 text-slate-500" : ""}>
                          <td className="whitespace-nowrap py-2.5 pr-4 text-slate-600">{formatDateTimeAR(r.recorded_at)}</td>
                          <td className="py-2.5 pr-4">
                            <span className="font-medium text-slate-900">{r.product}</span>
                            <span className="block text-xs text-slate-500">{r.supplier}{r.quantity ? ` · ${r.quantity}` : ""}</span>
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-slate-600">
                            {r.lot ?? "—"} · {r.expiry_date ? r.expiry_date.split("-").reverse().join("/") : "—"}
                          </td>
                          <td className={`whitespace-nowrap py-2.5 pr-4 ${r.temp_out_of_range ? "font-semibold text-red-700" : ""}`}>
                            {r.recorded_temp !== null ? `${r.recorded_temp} °C` : "—"}
                          </td>
                          <td className="py-2.5 pr-4">
                            <CoaCelda r={r} />
                          </td>
                          <td className="py-2.5 pr-4 text-xs">
                            {fallas.length === 0 ? (
                              <span className="text-emerald-700">Todo conforme</span>
                            ) : (
                              <span className="font-medium text-red-700">No conforme: {fallas.join(", ")}</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-4">
                            {anulado ? (
                              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">Anulada</span>
                            ) : r.accepted ? (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Aceptada</span>
                            ) : (
                              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700" title={r.rejection_reason ?? ""}>
                                Rechazada
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 text-slate-700">
                            {r.operator_name}
                            <span className="block">{botonCorregir(orig.id)}</span>
                          </td>
                        </tr>
                        {(Boolean(cs?.length) || corrigiendo === orig.id) && (
                          <tr>
                            <td colSpan={8} className="pb-2.5">
                              <ListaCorrecciones lista={cs} />
                              {corrigiendo === orig.id && (
                                <div className="mt-2">
                                  <CorreccionForm
                                    tipo="recepcion"
                                    vigente={r}
                                    onCancel={() => setCorrigiendo(null)}
                                    onDone={sumarCorreccion}
                                  />
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      );
                    })}
                    {recepciones.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-sm text-slate-400">
                          Sin recepciones registradas. Creá un punto de control de recepción y pegá su QR en el sector de ingreso.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === "bpm" && (
              <TablaBpm
                logs={bpmLogs}
                puntos={checkpointById}
                correcciones={correcciones}
                accion={(l) => (
                  <>
                    {botonCorregir(l.id)}
                    {corrigiendo === l.id && (
                      <div className="mt-2">
                        <CorreccionForm
                          tipo="bpm"
                          vigente={l}
                          onCancel={() => setCorrigiendo(null)}
                          onDone={sumarCorreccion}
                        />
                      </div>
                    )}
                  </>
                )}
                vacio="Sin registros. Agregá en Ajustes un punto de control de plagas, agua, calibración, capacitación, alérgenos o carnets."
              />
            )}

            {activeTab === "capas" && (
              <div className="space-y-3">
                {[...capas]
                  .sort((a, b) => Number(a.status === "cerrada") - Number(b.status === "cerrada") || (a.created_at < b.created_at ? 1 : -1))
                  .map((capa) => (
                    <CapaCard
                      key={capa.id}
                      capa={capa}
                      canWrite={canWrite}
                      onSaved={(c) => setCapas((prev) => prev.map((x) => (x.id === c.id ? c : x)))}
                    />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
