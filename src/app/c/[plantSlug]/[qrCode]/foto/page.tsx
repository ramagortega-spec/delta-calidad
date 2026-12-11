"use client";

// Carga por foto: el operario saca una foto de la planilla en papel, la IA la transcribe y
// el operario revisa/corrige fila por fila antes de confirmar con su PIN.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { CapaSeverity, Checkpoint } from "@/lib/types";
import { idDispositivo } from "@/lib/cola-sin-conexion";

type Confianza = "alta" | "media" | "baja";

// Fila editable (todo como texto para los inputs; se convierte al enviar).
interface FilaUI {
  key: number;
  date: string;
  time: string;
  operator: string;
  confidence: Confianza;
  // temperatura
  temp: string;
  // poes
  shift: string;
  sanitizer: string;
  items: (boolean | null)[];
  // capa
  title: string;
  description: string;
  severity: CapaSeverity;
  responsible: string;
  // comunes
  corrective: string;
  notes: string;
}

interface Extraccion {
  legible: boolean;
  matches_checkpoint: boolean;
  warnings: string[];
  rows: Record<string, unknown>[];
}

const s = (v: unknown) => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
let nextKey = 1;

function hoyAR() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function filaVacia(cp: Checkpoint): FilaUI {
  return {
    key: nextKey++,
    date: hoyAR(),
    time: "",
    operator: "",
    confidence: "alta",
    temp: "",
    shift: "Pre-operacional",
    sanitizer: "",
    items: cp.checklist_items.map(() => true),
    title: "",
    description: "",
    severity: "media",
    responsible: "",
    corrective: "",
    notes: "",
  };
}

function aFilaUI(cp: Checkpoint, r: Record<string, unknown>): FilaUI {
  const base = filaVacia(cp);
  const items = cp.checklist_items.map(() => null as boolean | null);
  if (Array.isArray(r.items)) {
    for (const it of r.items as { index?: unknown; ok?: unknown }[]) {
      const i = Number(it.index);
      if (Number.isInteger(i) && i >= 0 && i < items.length) items[i] = typeof it.ok === "boolean" ? it.ok : null;
    }
  }
  const sev = s(r.severity) as CapaSeverity;
  return {
    ...base,
    date: s(r.date),
    time: s(r.time),
    operator: s(r.operator_name),
    confidence: (["alta", "media", "baja"].includes(s(r.confidence)) ? s(r.confidence) : "media") as Confianza,
    temp: typeof r.temperature === "number" ? String(r.temperature) : "",
    shift: s(r.shift) || base.shift,
    sanitizer: s(r.sanitizer),
    items,
    title: s(r.title),
    description: s(r.description),
    severity: ["baja", "media", "alta", "critica"].includes(sev) ? sev : "media",
    responsible: s(r.responsible),
    corrective: s(r.corrective_action),
    notes: s(r.notes),
  };
}

/** Reduce la foto a máx. 2000 px y la pasa a JPEG: sube rápido con datos móviles y entra en el límite. */
async function comprimir(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

const input = "w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-emerald-500 focus:outline-none";

export default function CargaPorFotoPage() {
  const params = useParams<{ plantSlug: string; qrCode: string }>();
  const qrToken = useSearchParams().get("t");
  const fileRef = useRef<HTMLInputElement>(null);

  const [plant, setPlant] = useState<{ name: string } | null>(null);
  const [cp, setCp] = useState<Checkpoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pin, setPin] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [extrayendo, setExtrayendo] = useState(false);
  const [importId, setImportId] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [filas, setFilas] = useState<FilaUI[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState<{ saved: number; outOfRange: number; capasCreated: number; by: string } | null>(null);

  useEffect(() => {
    (async () => {
      if (!qrToken) {
        setError("Este QR está incompleto o es viejo. Pedí al encargado el cartel nuevo.");
        setLoading(false);
        return;
      }
      // El servidor valida la firma del QR y devuelve solo lo necesario (misma ruta que la carga manual).
      const res = await fetch(
        `/api/qr-context?plant=${encodeURIComponent(params.plantSlug)}&qr=${encodeURIComponent(params.qrCode)}&t=${encodeURIComponent(qrToken)}`
      );
      const ctx = (await res.json().catch(() => null)) as
        | { plant?: { name: string }; checkpoint?: Checkpoint; fotoHabilitada?: boolean; error?: string }
        | null;
      if (!res.ok || !ctx?.plant || !ctx.checkpoint) setError(ctx?.error ?? "No se pudo abrir este punto de control.");
      else if (!ctx.fotoHabilitada)
        setError("La carga por foto no está habilitada en esta planta. Volvé y cargá el registro desde el formulario del QR.");
      else {
        setPlant(ctx.plant);
        setCp(ctx.checkpoint);
      }
      setLoading(false);
    })();
  }, [params.plantSlug, params.qrCode, qrToken]);

  const fueraDeRango = (f: FilaUI) => {
    if (!cp || cp.control_type !== "temperature" || f.temp === "") return false;
    const t = Number(f.temp.replace(",", "."));
    if (Number.isNaN(t)) return false;
    return (cp.min_temp !== null && t < cp.min_temp) || (cp.max_temp !== null && t > cp.max_temp);
  };

  const problemas = useMemo(() => {
    if (!cp) return [] as string[];
    const out: string[] = [];
    filas.forEach((f, i) => {
      const n = `Fila ${i + 1}`;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) out.push(`${n}: falta la fecha.`);
      if (f.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time)) out.push(`${n}: hora inválida.`);
      if (cp.control_type === "temperature") {
        if (f.temp === "" || Number.isNaN(Number(f.temp.replace(",", ".")))) out.push(`${n}: falta la temperatura.`);
        else if (fueraDeRango(f) && !f.corrective.trim()) out.push(`${n}: fuera de rango, falta la acción correctiva.`);
      }
      if (cp.control_type === "poes" && f.items.some((x) => x === null)) out.push(`${n}: hay ítems sin marcar.`);
      if (cp.control_type === "capa" && (!f.title.trim() || !f.description.trim())) out.push(`${n}: falta título o descripción.`);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, cp]);

  const setFila = (key: number, patch: Partial<FilaUI>) =>
    setFilas((prev) => prev.map((f) => (f.key === key ? { ...f, ...patch } : f)));

  const onFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !cp) return;
    if (!/^[0-9]{4,6}$/.test(pin)) {
      setError("Primero ingresá tu PIN de 4 a 6 dígitos.");
      return;
    }
    setError(null);
    setExtrayendo(true);
    setPreview(URL.createObjectURL(file));
    try {
      const fd = new FormData();
      fd.append("plantSlug", params.plantSlug);
      fd.append("qrCode", params.qrCode);
      fd.append("token", qrToken ?? "");
      fd.append("pin", pin);
      fd.append("dispositivo", idDispositivo());
      fd.append("image", await comprimir(file), "planilla.jpg");
      const res = await fetch("/api/planillas/extraer", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string; importId?: string; extraccion?: Extraccion };
      if (!res.ok || !data.importId || !data.extraccion) throw new Error(data.error || "No se pudo leer la foto.");
      const ex = data.extraccion;
      const avisos = [...ex.warnings];
      if (!ex.legible) avisos.unshift("La IA indica que la foto no se lee bien. Revisá con cuidado o sacala de nuevo.");
      if (!ex.matches_checkpoint)
        avisos.unshift(`La planilla no parece ser de "${cp.name}". Verificá que escaneaste el QR correcto.`);
      setImportId(data.importId);
      setWarnings(avisos);
      setFilas(ex.rows.map((r) => aFilaUI(cp, r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo leer la foto.");
      setPreview(null);
    } finally {
      setExtrayendo(false);
    }
  };

  const confirmar = async () => {
    if (!cp || !importId) return;
    if (!/^[0-9]{4,6}$/.test(pin)) {
      setError("Ingresá tu PIN de 4 a 6 dígitos para firmar.");
      return;
    }
    if (problemas.length) {
      setError("Corregí las filas marcadas antes de confirmar.");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const rows = filas.map((f) => ({
        paperDate: f.date,
        paperTime: f.time || null,
        paperOperatorName: f.operator || null,
        notes: f.notes,
        correctiveAction: f.corrective,
        recordedTemp: f.temp === "" ? null : Number(f.temp.replace(",", ".")),
        shift: f.shift,
        sanitizer: f.sanitizer,
        checked: f.items.map((x) => x === true),
        capaTitle: f.title,
        capaDescription: f.description,
        capaSeverity: f.severity,
        capaResponsible: f.responsible,
      }));
      const res = await fetch("/api/planillas/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plantSlug: params.plantSlug, qrCode: params.qrCode, token: qrToken, pin, dispositivo: idDispositivo(), importId, rows }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        saved?: number;
        outOfRange?: number;
        capasCreated?: number;
        operatorName?: string;
      };
      if (!res.ok) throw new Error(data.error || "No se pudo guardar.");
      setPin("");
      setResultado({
        saved: data.saved ?? 0,
        outOfRange: data.outOfRange ?? 0,
        capasCreated: data.capasCreated ?? 0,
        by: data.operatorName ?? "",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const reiniciar = () => {
    setImportId(null);
    setFilas([]);
    setWarnings([]);
    setPreview(null);
    setResultado(null);
    setError(null);
  };

  const volver = `/c/${params.plantSlug}/${params.qrCode}${qrToken ? `?t=${encodeURIComponent(qrToken)}` : ""}`;

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center p-6 text-sm text-slate-500">Cargando...</div>;
  }

  if (resultado) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-emerald-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            {resultado.saved} {resultado.saved === 1 ? "registro guardado" : "registros guardados"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {cp?.name} · desde foto de planilla{resultado.by ? ` · confirmado por ${resultado.by}` : ""}
          </p>
          {resultado.outOfRange > 0 && (
            <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">
              {resultado.outOfRange} fuera de rango / con desvío · {resultado.capasCreated} CAPA(s) abiertas para el DT
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <button onClick={reiniciar} className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white">
              Cargar otra foto
            </button>
            <Link href={volver} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700">
              Volver a carga manual
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-slate-900">Delta · Planilla por foto</span>
          </div>
          <Link href={volver} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <ArrowLeft className="h-3.5 w-3.5" /> Carga manual
          </Link>
        </div>
      </div>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {plant && cp && (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{plant.name}</p>
            <h1 className="mt-0.5 text-lg font-bold text-slate-900">{cp.name}</h1>
            <p className="mt-1 text-xs text-slate-600">
              {cp.control_type === "temperature" && `Planilla de temperaturas · rango ${cp.min_temp} a ${cp.max_temp} °C`}
              {cp.control_type === "poes" && `Planilla POES · ${cp.checklist_items.length} ítems`}
              {cp.control_type === "capa" && "Registro de desvíos / CAPA"}
            </p>
          </div>
        )}

        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {cp && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <label className="block text-sm font-semibold text-slate-800">Tu PIN de operario *</label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                placeholder="4 a 6 dígitos"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ""))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-center text-lg tracking-[0.5em]"
              />
              <p className="mt-1 text-xs text-slate-500">Tu firma: queda registrado quién transcribió y confirmó la planilla.</p>

              {!importId && (
                <>
                  <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFoto} />
                  <button
                    type="button"
                    disabled={extrayendo}
                    onClick={() => fileRef.current?.click()}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white disabled:opacity-60"
                  >
                    {extrayendo ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" /> Leyendo la planilla...
                      </>
                    ) : (
                      <>
                        <Camera className="h-5 w-5" /> Sacar foto de la planilla
                      </>
                    )}
                  </button>
                  <p className="mt-2 text-xs text-slate-500">
                    Foto de frente, con buena luz y la hoja completa. Nada se guarda hasta que revises y confirmes.
                  </p>
                </>
              )}
            </div>

            {preview && (
              <details className="rounded-2xl border border-slate-200 bg-white p-3" open={!importId}>
                <summary className="cursor-pointer text-sm font-semibold text-slate-700">Ver foto</summary>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="Foto de la planilla" className="mt-2 w-full rounded-lg" />
              </details>
            )}

            {importId && (
              <>
                {warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-4 w-4" /> Revisá antes de confirmar
                    </p>
                    <ul className="list-disc space-y-0.5 pl-5">
                      {warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="text-sm text-slate-700">
                  La IA leyó <b>{filas.length}</b> {filas.length === 1 ? "fila" : "filas"}. Compará con la foto, corregí lo
                  que haga falta y borrá lo que no corresponda. Las marcadas en amarillo son dudosas.
                </p>

                {filas.map((f, i) => {
                  const out = fueraDeRango(f);
                  return (
                    <div
                      key={f.key}
                      className={`rounded-2xl border bg-white p-4 ${
                        out ? "border-red-300" : f.confidence === "baja" ? "border-amber-300 bg-amber-50/40" : "border-slate-200"
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-500">
                          Fila {i + 1}
                          {f.confidence !== "alta" && (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">confianza {f.confidence}</span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFilas((p) => p.filter((x) => x.key !== f.key))}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Quitar
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <label className="text-xs text-slate-600">
                          Fecha en planilla
                          <input type="date" value={f.date} onChange={(e) => setFila(f.key, { date: e.target.value })} className={input} />
                        </label>
                        <label className="text-xs text-slate-600">
                          Hora
                          <input type="time" value={f.time} onChange={(e) => setFila(f.key, { time: e.target.value })} className={input} />
                        </label>
                        <label className="col-span-2 text-xs text-slate-600 sm:col-span-1">
                          Firma en planilla
                          <input value={f.operator} onChange={(e) => setFila(f.key, { operator: e.target.value })} className={input} />
                        </label>
                      </div>

                      {cp.control_type === "temperature" && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label className="text-xs text-slate-600">
                            Temperatura (°C)
                            <input
                              inputMode="decimal"
                              value={f.temp}
                              onChange={(e) => setFila(f.key, { temp: e.target.value })}
                              className={`${input} text-lg font-bold ${out ? "border-red-400 text-red-700" : ""}`}
                            />
                          </label>
                          <label className="text-xs text-slate-600">
                            Observaciones
                            <input value={f.notes} onChange={(e) => setFila(f.key, { notes: e.target.value })} className={input} />
                          </label>
                          {out && (
                            <label className="col-span-2 text-xs font-semibold text-red-700">
                              Fuera de rango: acción correctiva *
                              <input
                                value={f.corrective}
                                onChange={(e) => setFila(f.key, { corrective: e.target.value })}
                                placeholder="Qué se hizo en el momento"
                                className={`${input} border-red-300`}
                              />
                            </label>
                          )}
                        </div>
                      )}

                      {cp.control_type === "poes" && (
                        <div className="mt-2 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="text-xs text-slate-600">
                              Turno
                              <input value={f.shift} onChange={(e) => setFila(f.key, { shift: e.target.value })} className={input} />
                            </label>
                            <label className="text-xs text-slate-600">
                              Sanitizante
                              <input value={f.sanitizer} onChange={(e) => setFila(f.key, { sanitizer: e.target.value })} className={input} />
                            </label>
                          </div>
                          {cp.checklist_items.map((item, idx) => {
                            const v = f.items[idx];
                            return (
                              <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-sm">
                                <span className={v === false ? "text-red-700" : "text-slate-800"}>{item}</span>
                                <div className="flex shrink-0 gap-1">
                                  {[
                                    { val: true, label: "OK", on: "bg-emerald-600 text-white" },
                                    { val: false, label: "No", on: "bg-red-600 text-white" },
                                  ].map((b) => (
                                    <button
                                      key={b.label}
                                      type="button"
                                      onClick={() =>
                                        setFila(f.key, { items: f.items.map((x, j) => (j === idx ? b.val : x)) })
                                      }
                                      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                                        v === b.val ? b.on : "border border-slate-300 text-slate-600"
                                      }`}
                                    >
                                      {b.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                          <label className="block text-xs text-slate-600">
                            Observaciones / acción correctiva
                            <input value={f.notes} onChange={(e) => setFila(f.key, { notes: e.target.value })} className={input} />
                          </label>
                        </div>
                      )}

                      {cp.control_type === "capa" && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label className="col-span-2 text-xs text-slate-600">
                            Título *
                            <input value={f.title} onChange={(e) => setFila(f.key, { title: e.target.value })} className={input} />
                          </label>
                          <label className="col-span-2 text-xs text-slate-600">
                            Descripción *
                            <textarea
                              rows={3}
                              value={f.description}
                              onChange={(e) => setFila(f.key, { description: e.target.value })}
                              className={input}
                            />
                          </label>
                          <label className="text-xs text-slate-600">
                            Severidad
                            <select
                              value={f.severity}
                              onChange={(e) => setFila(f.key, { severity: e.target.value as CapaSeverity })}
                              className={`${input} bg-white`}
                            >
                              <option value="baja">Baja</option>
                              <option value="media">Media</option>
                              <option value="alta">Alta</option>
                              <option value="critica">Crítica</option>
                            </select>
                          </label>
                          <label className="text-xs text-slate-600">
                            Responsable
                            <input value={f.responsible} onChange={(e) => setFila(f.key, { responsible: e.target.value })} className={input} />
                          </label>
                          <label className="col-span-2 text-xs text-slate-600">
                            Acción correctiva
                            <input value={f.corrective} onChange={(e) => setFila(f.key, { corrective: e.target.value })} className={input} />
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setFilas((p) => [...p, filaVacia(cp)])}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 py-2.5 text-sm text-slate-600"
                >
                  <Plus className="h-4 w-4" /> Agregar fila que la IA no leyó
                </button>

                {problemas.length > 0 && (
                  <ul className="list-disc rounded-xl border border-red-200 bg-red-50 p-3 pl-7 text-xs text-red-700">
                    {problemas.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={reiniciar}
                    className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm font-medium text-slate-700"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={guardando || filas.length === 0 || problemas.length > 0}
                    onClick={confirmar}
                    className="flex-[2] rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {guardando ? "Guardando..." : `Confirmar ${filas.length} ${filas.length === 1 ? "registro" : "registros"}`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
