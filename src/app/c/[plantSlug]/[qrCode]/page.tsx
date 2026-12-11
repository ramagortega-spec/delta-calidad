"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ClipboardCheck,
  FileCheck2,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Truck,
} from "lucide-react";
import { limitesTexto } from "@/lib/recepciones";
import { BPM, esBpm } from "@/lib/bpm";
import { FormularioBpm, type ValoresBpm } from "@/components/FormularioBpm";
import { descartar, encolar, esErrorDeRed, leerCola, subirCola, type Pendiente } from "@/lib/cola-sin-conexion";
import type { CapaSeverity, Checkpoint, SpecParameter } from "@/lib/types";

type SpecOpcion = {
  id: string;
  product: string;
  supplier: string | null;
  coa_required: boolean;
  parameters: SpecParameter[];
};

/** Achica fotos del COA a JPEG de hasta 2000 px; los PDF pasan tal cual. */
async function comprimirCoa(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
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


export default function OperatorQrPage() {
  const params = useParams<{ plantSlug: string; qrCode: string }>();
  const searchParams = useSearchParams();
  const qrToken = searchParams.get("t");
  const [plant, setPlant] = useState<{ name: string } | null>(null);
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Campos Temperatura
  const [tempValue, setTempValue] = useState("");
  const [pin, setPin] = useState("");
  const [savedBy, setSavedBy] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [correctiveAction, setCorrectiveAction] = useState("");
  const [autoCreateCapa, setAutoCreateCapa] = useState(true);

  // Campos POES
  const [shift, setShift] = useState("Pre-operacional");
  const [sanitizer, setSanitizer] = useState("Amonio cuaternario 200 ppm");
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>({});

  // Campos CAPA directa
  const [capaTitle, setCapaTitle] = useState("");
  const [capaDesc, setCapaDesc] = useState("");
  const [capaSeverity, setCapaSeverity] = useState<CapaSeverity>("media");
  const [capaResponsible, setCapaResponsible] = useState("Encargado de Calidad");
  const [fotoHabilitada, setFotoHabilitada] = useState(false);

  // Recepción de materias primas
  const [supplier, setSupplier] = useState("");
  const [product, setProduct] = useState("");
  const [lot, setLot] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [quantity, setQuantity] = useState("");
  const [transportOk, setTransportOk] = useState<boolean | null>(null);
  const [packagingOk, setPackagingOk] = useState<boolean | null>(null);
  const [labelOk, setLabelOk] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState<boolean | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  // COA del proveedor
  const [specs, setSpecs] = useState<SpecOpcion[]>([]);
  const [specId, setSpecId] = useState("");
  const [coaFile, setCoaFile] = useState<File | null>(null);
  const [coaSinArchivo, setCoaSinArchivo] = useState<"falta" | "no_aplica" | null>(null);
  const [coaValues, setCoaValues] = useState<string[]>([]);
  // Registros BPM (plagas, agua, calibración, capacitación, alérgenos, carnets)
  const [bpmVals, setBpmVals] = useState<ValoresBpm>({});
  const [asistentesPins, setAsistentesPins] = useState<string[]>([""]);
  const [asistentesSinPin, setAsistentesSinPin] = useState("");
  // Foto de evidencia del POES (opcional)
  const [evidenciaFile, setEvidenciaFile] = useState<File | null>(null);
  // Carga sin conexión
  const [cola, setCola] = useState<Pendiente[]>([]);
  const [guardadoSinSenal, setGuardadoSinSenal] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const subir = () => subirCola().finally(() => setCola(leerCola()));
    setCola(leerCola());
    subir();
    window.addEventListener("online", subir);
    return () => window.removeEventListener("online", subir);
  }, []);

  useEffect(() => {
    const loadCheckpoint = async () => {
      setLoading(true);
      setError(null);
      if (!qrToken) {
        setError("Este QR está incompleto o es viejo. Pedí al encargado el cartel nuevo.");
        setLoading(false);
        return;
      }
      // La clave pública ya no lee tablas: el servidor valida la firma y devuelve lo mínimo.
      const res = await fetch(
        `/api/qr-context?plant=${encodeURIComponent(params.plantSlug)}&qr=${encodeURIComponent(
          params.qrCode
        )}&t=${encodeURIComponent(qrToken)}`
      );
      const ctx = (await res.json().catch(() => null)) as
        | {
            plant?: { name: string };
            checkpoint?: Checkpoint;
            specs?: SpecOpcion[];
            fotoHabilitada?: boolean;
            error?: string;
          }
        | null;
      if (!res.ok || !ctx?.plant || !ctx.checkpoint) {
        setError(ctx?.error ?? "No se pudo abrir este punto de control.");
        setLoading(false);
        return;
      }
      setPlant(ctx.plant);
      setFotoHabilitada(ctx.fotoHabilitada === true);
      setSpecs(Array.isArray(ctx.specs) ? ctx.specs : []);
      const cpData = ctx.checkpoint;

      const cp = cpData as Checkpoint;
      setCheckpoint(cp);

      if (cp.control_type === "poes") {
        const init: Record<number, boolean> = {};
        cp.checklist_items.forEach((_, idx) => {
          init[idx] = true;
        });
        setCheckedMap(init);
      }

      setLoading(false);
    };

    loadCheckpoint();
  }, [params.plantSlug, params.qrCode, qrToken]);

  const parsedTemp = tempValue !== "" ? Number(tempValue.replace(",", ".")) : null;
  const isTempOutOfRange =
    (checkpoint?.control_type === "temperature" || checkpoint?.control_type === "reception") &&
    parsedTemp !== null &&
    !Number.isNaN(parsedTemp) &&
    ((checkpoint.min_temp !== null && parsedTemp < checkpoint.min_temp) ||
      (checkpoint.max_temp !== null && parsedTemp > checkpoint.max_temp));

  const spec = specs.find((s) => s.id === specId) ?? null;
  const coaChecks = (spec?.parameters ?? []).map((p, i) => {
    const raw = coaValues[i] ?? "";
    if (raw.trim() === "") return null;
    const n = Number(raw.replace(",", "."));
    if (!Number.isFinite(n)) return false;
    return (p.min === null || n >= p.min) && (p.max === null || n <= p.max);
  });
  const hoyAR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const vencido = expiryDate !== "" && expiryDate < hoyAR;
  const coaFueraEspec = coaFile !== null && coaChecks.includes(false);

  const elegirSpec = (id: string) => {
    setSpecId(id);
    const s = specs.find((x) => x.id === id);
    setCoaValues((s?.parameters ?? []).map(() => ""));
    if (s?.supplier && !supplier.trim()) setSupplier(s.supplier);
    if (s?.coa_required && coaSinArchivo === "no_aplica") setCoaSinArchivo(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant || !checkpoint) return;
    if (!/^[0-9]{4,6}$/.test(pin)) {
      setError("Ingresá tu PIN de 4 a 6 dígitos.");
      return;
    }
    if (checkpoint.control_type === "reception") {
      if ([transportOk, packagingOk, labelOk, accepted].some((v) => v === null)) {
        setError("Respondé todas las verificaciones y si la mercadería se acepta o se rechaza.");
        return;
      }
      if (accepted === false && !rejectionReason.trim()) {
        setError("Indicá el motivo del rechazo.");
        return;
      }
      if (!specId && !product.trim()) {
        setError("Elegí el producto o escribilo.");
        return;
      }
      if (!coaFile && coaSinArchivo === null) {
        setError("Adjuntá el COA del proveedor o indicá que no lo entregó.");
        return;
      }
      if (coaFile && coaChecks.some((c) => c === null)) {
        setError("Copiá del certificado todos los valores que pide la especificación.");
        return;
      }
    } else if (isTempOutOfRange && !correctiveAction.trim()) {
      setError("La temperatura está fuera de rango: indicá la acción correctiva inmediata.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      // Toda la validación real (firma del QR, PIN, rango) ocurre en el servidor.
      const payload = {
        plantSlug: params.plantSlug,
        qrCode: params.qrCode,
        token: qrToken,
        pin,
        recordedTemp: parsedTemp,
        shift,
        checked: checkpoint.checklist_items.map((_, idx) => Boolean(checkedMap[idx])),
        sanitizer,
        capaTitle,
        capaDescription: capaDesc,
        capaSeverity,
        capaResponsible,
        notes,
        correctiveAction,
        autoCreateCapa,
        supplier,
        product,
        lot,
        expiryDate,
        quantity,
        transportOk,
        packagingOk,
        labelOk,
        accepted,
        rejectionReason,
        specId: specId || null,
        coaStatus: coaFile ? null : coaSinArchivo,
        coaValues: coaFile ? coaValues : [],
        bpm: esBpm(checkpoint.control_type) ? bpmVals : undefined,
        asistentesPins: asistentesPins.filter((p) => p.trim()),
        asistentesSinPin,
        envioId: crypto.randomUUID(),
      };
      let body: BodyInit;
      const headers: Record<string, string> = {};
      const conArchivo = (checkpoint.control_type === "reception" && coaFile) || (checkpoint.control_type === "poes" && evidenciaFile);
      const guardarEnTelefono = () => {
        if (conArchivo) {
          throw new Error("Sin señal no se puede adjuntar la foto o el COA. Probá de nuevo cuando haya señal.");
        }
        const { envioId, ...resto } = payload;
        encolar({ envioId, horaTelefono: new Date().toISOString(), etiqueta: checkpoint.name, payload: resto });
        setCola(leerCola());
        setPin("");
        setSavedBy(null);
        setGuardadoSinSenal(true);
        setSubmittedAt(
          new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }).format(new Date())
        );
      };
      if (typeof navigator !== "undefined" && navigator.onLine === false && !conArchivo) {
        guardarEnTelefono();
        return;
      }
      if (checkpoint.control_type === "poes" && evidenciaFile) {
        const fd = new FormData();
        fd.append("data", JSON.stringify(payload));
        const blob = await comprimirCoa(evidenciaFile);
        if (blob.size > 4 * 1024 * 1024) throw new Error("La foto es muy pesada (máx. 4 MB).");
        fd.append("evidencia", blob, "evidencia.jpg");
        body = fd;
      } else if (checkpoint.control_type === "reception" && coaFile) {
        // Con COA adjunto va como multipart: los datos en "data" y el archivo en "coa".
        const fd = new FormData();
        fd.append("data", JSON.stringify(payload));
        const blob = await comprimirCoa(coaFile);
        if (blob.size > 4 * 1024 * 1024) throw new Error("El COA es muy pesado (máx. 4 MB). Probá con una foto.");
        const nombre = blob.type === "application/pdf" ? "coa.pdf" : "coa.jpg";
        fd.append("coa", blob, nombre);
        body = fd;
      } else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(payload);
      }
      let res: Response;
      try {
        res = await fetch("/api/registros", { method: "POST", headers, body });
      } catch (e) {
        if (esErrorDeRed(e)) {
          guardarEnTelefono();
          return;
        }
        throw e;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        operatorName?: string;
        recordedAt?: string;
      };
      if (!res.ok) throw new Error(data.error || "Error al guardar registro");

      setPin("");
      setEvidenciaFile(null);
      setGuardadoSinSenal(false);
      setSavedBy(data.operatorName ?? null);
      setSubmittedAt(
        new Intl.DateTimeFormat("es-AR", {
          hour: "2-digit",
          minute: "2-digit",
          day: "2-digit",
          month: "2-digit",
        }).format(data.recordedAt ? new Date(data.recordedAt) : new Date())
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar registro");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-slate-500">
        Cargando punto de control...
      </div>
    );
  }

  if (submittedAt) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-emerald-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            {guardadoSinSenal ? "Guardado en el teléfono" : "Registro guardado"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {checkpoint?.name} · {submittedAt}
            {savedBy ? ` · ${savedBy}` : ""}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {guardadoSinSenal
              ? "No hay señal. Se sube solo cuando vuelva; no cierres el navegador hasta que se suba. Tu PIN se verifica al subir."
              : "Ya figura en el tablero del Director Técnico y en el paquete de auditoría PDF."}
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <button
              onClick={() => {
                setSubmittedAt(null);
                setTempValue("");
                setNotes("");
                setCorrectiveAction("");
                setCapaTitle("");
                setCapaDesc("");
                setSupplier("");
                setProduct("");
                setLot("");
                setExpiryDate("");
                setQuantity("");
                setTransportOk(null);
                setPackagingOk(null);
                setLabelOk(null);
                setAccepted(null);
                setRejectionReason("");
                setBpmVals({});
                setAsistentesPins([""]);
                setAsistentesSinPin("");
                setEvidenciaFile(null);
                setGuardadoSinSenal(false);
              }}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Cargar otro registro
            </button>
            <Link
              href="/"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Ver tablero de planta
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-slate-900">Delta · Carga QR</span>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Tablero
          </Link>
        </div>
      </div>

      <main className="mx-auto max-w-md px-4 pt-5">
        {plant && checkpoint && (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{plant.name}</p>
            <h1 className="mt-0.5 text-lg font-bold text-slate-900">{checkpoint.name}</h1>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              {checkpoint.control_type === "temperature" && (
                <>
                  <Thermometer className="h-3.5 w-3.5 text-emerald-600" />
                  Rango permitido: {checkpoint.min_temp} °C a {checkpoint.max_temp} °C
                </>
              )}
              {checkpoint.control_type === "poes" && (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Checklist POES ({checkpoint.checklist_items.length} puntos)
                </>
              )}
              {checkpoint.control_type === "capa" && (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Reporte rápido de desvío
                </>
              )}
              {esBpm(checkpoint.control_type) && (
                <>
                  <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600" />
                  {BPM[checkpoint.control_type].nombre}
                </>
              )}
              {checkpoint.control_type === "reception" && (
                <>
                  <Truck className="h-3.5 w-3.5 text-emerald-600" />
                  Recepción de materias primas
                  {checkpoint.min_temp !== null || checkpoint.max_temp !== null
                    ? ` · ${checkpoint.min_temp ?? "—"} a ${checkpoint.max_temp ?? "—"} °C`
                    : ""}
                </>
              )}
            </div>
          </div>
        )}

        {checkpoint && qrToken && fotoHabilitada && checkpoint.control_type !== "reception" && !esBpm(checkpoint.control_type) && (
          <Link
            href={`/c/${params.plantSlug}/${params.qrCode}/foto?t=${encodeURIComponent(qrToken)}`}
            className="mb-4 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 hover:bg-emerald-100"
          >
            <Camera className="h-5 w-5 shrink-0 text-emerald-700" />
            <span>
              <b>¿Tenés la planilla en papel?</b> Sacale una foto y la IA la pasa a registros para que la revises.
            </span>
          </Link>
        )}

        {cola.length > 0 && (
          <div className="mb-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {cola.some((p) => !p.error) && (
              <div className="flex items-center justify-between gap-2">
                <span>
                  {cola.filter((p) => !p.error).length} registro(s) guardados en el teléfono, esperando señal.
                </span>
                <button
                  type="button"
                  onClick={() => subirCola().finally(() => setCola(leerCola()))}
                  className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Subir ahora
                </button>
              </div>
            )}
            {cola
              .filter((p) => p.error)
              .map((p) => (
                <div key={p.envioId} className="flex items-start justify-between gap-2 border-t border-amber-200 pt-2">
                  <span>
                    No se subió {p.etiqueta} ({new Date(p.horaTelefono).toLocaleString("es-AR")}): {p.error} Cargalo de nuevo.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      descartar(p.envioId);
                      setCola(leerCola());
                    }}
                    className="shrink-0 rounded-lg border border-amber-300 px-2 py-1 text-xs"
                  >
                    Quitar
                  </button>
                </div>
              ))}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {checkpoint && (
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            {checkpoint.control_type === "temperature" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Temperatura registrada (°C)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    required
                    placeholder="Ej. 2.8"
                    value={tempValue}
                    onChange={(e) => setTempValue(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3.5 text-2xl font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                  {isTempOutOfRange && (
                    <div className="mt-2 flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Fuera de rango ({checkpoint.min_temp} a {checkpoint.max_temp} °C). Indicá
                      acción correctiva inmediata.
                    </div>
                  )}
                </div>

                {isTempOutOfRange && (
                  <>
                    <div>
                      <label className="block text-sm font-semibold text-red-800">
                        Acción correctiva inmediata *
                      </label>
                      <textarea
                        rows={2}
                        required
                        placeholder="Ej. Se cerró puerta, se verificó burlete y se recontrola en 30 min"
                        value={correctiveAction}
                        onChange={(e) => setCorrectiveAction(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-red-300 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={autoCreateCapa}
                        onChange={(e) => setAutoCreateCapa(e.target.checked)}
                        className="h-4 w-4 rounded accent-emerald-600"
                      />
                      Abrir automáticamente una CAPA de alerta para el DT
                    </label>
                  </>
                )}
              </>
            )}

            {checkpoint.control_type === "poes" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">Turno</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {["Pre-operacional", "Post-operacional", "Mañana", "Tarde"].map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        onClick={() => setShift(opt)}
                        className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                          shift === opt
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 text-slate-600"
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Sanitizante utilizado
                  </label>
                  <input
                    type="text"
                    value={sanitizer}
                    onChange={(e) => setSanitizer(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-800">
                    Verificación de puntos (destildá si hay desvío)
                  </label>
                  <div className="space-y-2">
                    {checkpoint.checklist_items.map((item, idx) => (
                      <label
                        key={idx}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${
                          checkedMap[idx]
                            ? "border-emerald-200 bg-emerald-50/50 text-slate-800"
                            : "border-red-200 bg-red-50 text-red-900"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(checkedMap[idx])}
                          onChange={(e) =>
                            setCheckedMap((prev) => ({ ...prev, [idx]: e.target.checked }))
                          }
                          className="mt-0.5 h-5 w-5 rounded accent-emerald-600"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-800">Foto (opcional)</label>
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-600 hover:bg-slate-50">
                    <Camera className="h-4 w-4 shrink-0" />
                    {evidenciaFile ? `Foto: ${evidenciaFile.name}` : "Sacar una foto del sector limpio o del desvío"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => setEvidenciaFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </>
            )}

            {checkpoint.control_type === "capa" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Título del desvío *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Condensación en techo de cámara"
                    value={capaTitle}
                    onChange={(e) => setCapaTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">Severidad</label>
                  <select
                    value={capaSeverity}
                    onChange={(e) => setCapaSeverity(e.target.value as CapaSeverity)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="baja">Baja</option>
                    <option value="media">Media</option>
                    <option value="alta">Alta</option>
                    <option value="critica">Crítica</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Descripción *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Qué ocurrió, dónde y si afectó producto"
                    value={capaDesc}
                    onChange={(e) => setCapaDesc(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Acción correctiva propuesta
                  </label>
                  <input
                    type="text"
                    value={correctiveAction}
                    onChange={(e) => setCorrectiveAction(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Responsable asignado
                  </label>
                  <input
                    type="text"
                    value={capaResponsible}
                    onChange={(e) => setCapaResponsible(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
              </>
            )}

            {esBpm(checkpoint.control_type) && (
              <FormularioBpm
                tipo={checkpoint.control_type}
                limites={checkpoint}
                valores={bpmVals}
                onChange={setBpmVals}
                pins={asistentesPins}
                onPins={setAsistentesPins}
                sinPin={asistentesSinPin}
                onSinPin={setAsistentesSinPin}
                correctiveAction={correctiveAction}
                onCorrectiveAction={setCorrectiveAction}
              />
            )}

            {checkpoint.control_type === "reception" && (
              <>
                <div className="grid grid-cols-1 gap-3">
                  {specs.length > 0 && (
                    <div>
                      <label className="block text-sm font-semibold text-slate-800">Producto *</label>
                      <select
                        value={specId}
                        onChange={(e) => elegirSpec(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="">Otro (escribirlo)</option>
                        {specs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.product}
                            {s.supplier ? ` · ${s.supplier}` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <Campo label="Proveedor *" value={supplier} onChange={setSupplier} placeholder="Ej. Molino San José" required />
                  {!specId && (
                    <Campo
                      label={specs.length > 0 ? "¿Qué producto?" : "Producto *"}
                      value={product}
                      onChange={setProduct}
                      placeholder="Ej. Harina 000 x 25 kg"
                      required
                    />
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <Campo label="Lote" value={lot} onChange={setLot} placeholder="Ej. L2411" />
                    <Campo label="Cantidad" value={quantity} onChange={setQuantity} placeholder="Ej. 40 bolsas" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-semibold text-slate-800">Vencimiento</label>
                      <input
                        type="date"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800">
                        Temp. (°C){checkpoint.min_temp !== null || checkpoint.max_temp !== null ? " *" : ""}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        required={checkpoint.min_temp !== null || checkpoint.max_temp !== null}
                        placeholder="Ej. 4"
                        value={tempValue}
                        onChange={(e) => setTempValue(e.target.value)}
                        className={`mt-1 w-full rounded-xl border px-3 py-2.5 text-sm ${
                          isTempOutOfRange ? "border-red-400 bg-red-50" : "border-slate-300"
                        }`}
                      />
                    </div>
                  </div>
                </div>
                {vencido && (
                    <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      El producto llega vencido: quedará registrado y se abrirá un desvío.
                    </p>
                  )}

                <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="h-4 w-4 text-slate-600" />
                    <p className="text-sm font-semibold text-slate-800">
                      Certificado de análisis (COA){spec?.coa_required ? " *" : ""}
                    </p>
                  </div>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-700">
                    <Camera className="h-4 w-4" />
                    {coaFile ? `Adjunto: ${coaFile.name}` : "Sacar foto o subir PDF"}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        setCoaFile(f);
                        if (f) setCoaSinArchivo(null);
                      }}
                    />
                  </label>
                  {coaFile && (
                    <button type="button" onClick={() => setCoaFile(null)} className="text-xs text-slate-500 underline">
                      Quitar archivo
                    </button>
                  )}
                  {!coaFile && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCoaSinArchivo("falta")}
                        className={`rounded-xl border px-2 py-2 text-xs font-semibold ${
                          coaSinArchivo === "falta" ? "border-amber-600 bg-amber-600 text-white" : "border-slate-300 text-slate-700"
                        }`}
                      >
                        El proveedor no lo entregó
                      </button>
                      {!spec?.coa_required && (
                        <button
                          type="button"
                          onClick={() => setCoaSinArchivo("no_aplica")}
                          className={`rounded-xl border px-2 py-2 text-xs font-semibold ${
                            coaSinArchivo === "no_aplica" ? "border-slate-700 bg-slate-700 text-white" : "border-slate-300 text-slate-700"
                          }`}
                        >
                          No corresponde
                        </button>
                      )}
                    </div>
                  )}
                  {!coaFile && coaSinArchivo === "falta" && spec?.coa_required && (
                    <p className="text-xs text-amber-800">Este producto exige COA: se abrirá un desvío para que el DT lo revise.</p>
                  )}
                  {coaFile && spec && spec.parameters.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-slate-500">Copiá los valores del certificado:</p>
                      {spec.parameters.map((p, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <div className="flex-1">
                            <p className="text-sm text-slate-800">{p.name}</p>
                            <p className="text-xs text-slate-500">Especificación: {limitesTexto(p)}</p>
                          </div>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={coaValues[i] ?? ""}
                            onChange={(e) => {
                              const v = [...coaValues];
                              v[i] = e.target.value;
                              setCoaValues(v);
                            }}
                            className={`w-24 rounded-xl border px-2 py-2 text-right text-sm ${
                              coaChecks[i] === false ? "border-red-400 bg-red-50" : "border-slate-300"
                            }`}
                          />
                        </div>
                      ))}
                      {coaFueraEspec && (
                        <p className="text-xs font-semibold text-red-700">
                          Hay valores fuera de especificación: se abrirá un desvío.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <SiNo label="Transporte limpio y a temperatura" value={transportOk} onChange={setTransportOk} />
                  <SiNo label="Envases íntegros, sin roturas ni humedad" value={packagingOk} onChange={setPackagingOk} />
                  <SiNo label="Rótulo completo (RNE/RNPA, lote, vencimiento)" value={labelOk} onChange={setLabelOk} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">Decisión *</p>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAccepted(true)}
                      className={`rounded-xl border px-3 py-3 text-sm font-semibold ${
                        accepted === true ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 text-slate-700"
                      }`}
                    >
                      Se acepta
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccepted(false)}
                      className={`rounded-xl border px-3 py-3 text-sm font-semibold ${
                        accepted === false ? "border-red-600 bg-red-600 text-white" : "border-slate-300 text-slate-700"
                      }`}
                    >
                      Se rechaza
                    </button>
                  </div>
                  {accepted === false && (
                    <input
                      type="text"
                      required
                      placeholder="Motivo del rechazo"
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      className="mt-2 w-full rounded-xl border border-red-300 px-3 py-2.5 text-sm"
                    />
                  )}
                  {(isTempOutOfRange || [transportOk, packagingOk, labelOk].includes(false) || vencido || coaFueraEspec) &&
                    accepted !== false && (
                    <p className="mt-2 text-xs text-amber-800">
                      Hay verificaciones no conformes: se abrirá un desvío para que el DT lo revise.
                    </p>
                  )}
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-800">
                Tu PIN de operario *
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{4,6}"
                maxLength={6}
                required
                placeholder="4 a 6 dígitos"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ""))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-center text-lg tracking-[0.5em]"
              />
              <p className="mt-1 text-xs text-slate-500">
                Tu firma en el registro. Si no tenés PIN, pedíselo al encargado de calidad.
              </p>
            </div>

            {checkpoint.control_type !== "capa" && (
              <div>
                <label className="block text-sm font-semibold text-slate-800">
                  Observaciones (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej. Todo normal / lote de prueba"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Guardando..." : "Confirmar registro"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}

function Campo({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-800">{label}</label>
      <input
        type="text"
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
      />
    </div>
  );
}

function SiNo({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | null;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2">
      <span className="text-sm text-slate-800">{label}</span>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
            value === true ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
          }`}
        >
          Sí
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
            value === false ? "bg-red-600 text-white" : "bg-slate-100 text-slate-700"
          }`}
        >
          No
        </button>
      </div>
    </div>
  );
}
