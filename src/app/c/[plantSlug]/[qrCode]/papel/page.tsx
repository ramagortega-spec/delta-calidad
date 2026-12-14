"use client";

// Archivar la planilla en papel: el operario saca una foto de la planilla ya completada, elige qué
// días cubre y firma con su PIN. No hay IA ni transcripción: la foto queda archivada con su huella
// digital (SHA-256) y entra en la carpeta de inspección. Necesita señal (no usa la cola sin conexión).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, Camera, CheckCircle2, FileImage, Loader2, ShieldCheck } from "lucide-react";
import type { Checkpoint } from "@/lib/types";
import { idDispositivo } from "@/lib/cola-sin-conexion";
import { comprimirFoto } from "@/lib/comprimir-foto";

type Periodo = "hoy" | "semana" | "otro";

function hoyAR() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function lunes(dia: string) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const fechaCorta = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const input = "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none";

export default function ArchivarPapelPage() {
  const params = useParams<{ plantSlug: string; qrCode: string }>();
  const qrToken = useSearchParams().get("t");
  const fileRef = useRef<HTMLInputElement>(null);

  const [plant, setPlant] = useState<{ name: string } | null>(null);
  const [cp, setCp] = useState<Checkpoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hoy = hoyAR();
  const [periodo, setPeriodo] = useState<Periodo>("hoy");
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [pin, setPin] = useState("");
  const [nota, setNota] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<{ sha256: string; desde: string; hasta: string; por: string } | null>(null);

  useEffect(() => {
    (async () => {
      if (!qrToken) {
        setError("Este QR está incompleto o es viejo. Pedí al encargado el cartel nuevo.");
        setLoading(false);
        return;
      }
      const res = await fetch(
        `/api/qr-context?plant=${encodeURIComponent(params.plantSlug)}&qr=${encodeURIComponent(params.qrCode)}&t=${encodeURIComponent(qrToken)}`
      );
      const ctx = (await res.json().catch(() => null)) as
        | { plant?: { name: string }; checkpoint?: Checkpoint; error?: string }
        | null;
      if (!res.ok || !ctx?.plant || !ctx.checkpoint) setError(ctx?.error ?? "No se pudo abrir este punto de control.");
      else {
        setPlant(ctx.plant);
        setCp(ctx.checkpoint);
      }
      setLoading(false);
    })();
  }, [params.plantSlug, params.qrCode, qrToken]);

  useEffect(() => {
    if (periodo === "hoy") {
      setDesde(hoy);
      setHasta(hoy);
    } else if (periodo === "semana") {
      setDesde(lunes(hoy));
      setHasta(hoy);
    }
  }, [periodo, hoy]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const onFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setFoto(file);
    setPreview(URL.createObjectURL(file));
  };

  const archivar = async () => {
    if (!foto) return setError("Sacá una foto de la planilla.");
    if (!/^[0-9]{4,6}$/.test(pin)) return setError("Ingresá tu PIN de 4 a 6 dígitos.");
    if (!desde || !hasta || hasta < desde) return setError("Revisá las fechas que cubre la planilla.");
    if (hasta > hoy) return setError("La planilla no puede cubrir días que todavía no pasaron.");
    setEnviando(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("plantSlug", params.plantSlug);
      fd.append("qrCode", params.qrCode);
      fd.append("token", qrToken ?? "");
      fd.append("pin", pin);
      fd.append("dispositivo", idDispositivo());
      fd.append("desde", desde);
      fd.append("hasta", hasta);
      if (nota.trim()) fd.append("nota", nota.trim());
      fd.append("foto", await comprimirFoto(foto, "documento"), "planilla.jpg");
      const res = await fetch("/api/papel", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        sha256?: string;
        subida_por_nombre?: string;
      };
      if (!res.ok || !data.sha256) throw new Error(data.error || "No se pudo archivar la planilla.");
      setPin("");
      setHecho({ sha256: data.sha256, desde, hasta, por: data.subida_por_nombre ?? "" });
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "No hay señal. La foto de la planilla necesita conexión: probá de nuevo donde tengas señal."
          : err instanceof Error
            ? err.message
            : "No se pudo archivar la planilla."
      );
    } finally {
      setEnviando(false);
    }
  };

  const otra = () => {
    setHecho(null);
    setFoto(null);
    setPreview(null);
    setNota("");
    setPeriodo("hoy");
  };

  const volver = `/c/${params.plantSlug}/${params.qrCode}${qrToken ? `?t=${encodeURIComponent(qrToken)}` : ""}`;

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center p-6 text-sm text-slate-500">Cargando...</div>;
  }

  if (hecho) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-emerald-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Planilla archivada</h1>
          <p className="mt-1 text-sm text-slate-600">
            {cp?.name} · {hecho.desde === hecho.hasta ? fechaCorta(hecho.desde) : `${fechaCorta(hecho.desde)} al ${fechaCorta(hecho.hasta)}`}
            {hecho.por ? ` · firmada por ${hecho.por}` : ""}
          </p>
          <p className="mt-3 rounded-lg bg-slate-50 p-2.5 font-mono text-[11px] text-slate-500">
            Huella {hecho.sha256.slice(0, 16)}…
          </p>
          <p className="mt-3 text-xs text-slate-500">Guardá el papel como siempre: la foto es la copia digital para la carpeta.</p>
          <div className="mt-6 flex flex-col gap-2">
            <button onClick={otra} className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white">
              Archivar otra hoja
            </button>
            <Link href={volver} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700">
              Volver al punto de control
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
            <span className="text-sm font-semibold text-slate-900">Grapalia · Archivar planilla</span>
          </div>
          <Link href={volver} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <ArrowLeft className="h-3.5 w-3.5" /> Volver
          </Link>
        </div>
      </div>

      <main className="mx-auto max-w-md px-4 pt-5">
        {!cp ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{plant?.name}</p>
              <p className="text-base font-semibold text-slate-900">{cp.name}</p>
              <p className="mt-1 text-xs text-slate-500">
                Sacale una foto a la planilla en papel ya completada. Queda archivada tal cual, con fecha, tu firma y una
                huella digital que prueba que no se cambió.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="mb-2 text-sm font-medium text-slate-800">¿Qué días cubre la hoja?</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["hoy", "Hoy"],
                  ["semana", "Esta semana"],
                  ["otro", "Otras fechas"],
                ] as [Periodo, string][]).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setPeriodo(v)}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium ${
                      periodo === v ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {periodo === "otro" ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-500">
                    Desde
                    <input type="date" className={input} value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} />
                  </label>
                  <label className="text-xs text-slate-500">
                    Hasta
                    <input type="date" className={input} value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} />
                  </label>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  {desde === hasta ? fechaCorta(desde) : `Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFoto} />
              {preview ? (
                <div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt="Foto de la planilla" className="max-h-80 w-full rounded-lg object-contain" />
                  <button onClick={() => fileRef.current?.click()} className="mt-2 text-xs font-medium text-emerald-700">
                    Sacar otra foto
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-sm text-slate-600"
                >
                  <Camera className="h-8 w-8 text-slate-400" />
                  Sacar foto de la planilla
                </button>
              )}
              <p className="mt-2 text-[11px] text-slate-400">Que se lea la hoja entera, con buena luz y sin sombras.</p>
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <label className="block text-xs text-slate-500">
                Nota (opcional)
                <input className={input} value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: hoja 2 de 2" />
              </label>
              <label className="block text-xs text-slate-500">
                Tu PIN
                <input
                  className={input}
                  inputMode="numeric"
                  type="password"
                  autoComplete="off"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                />
              </label>
            </div>

            {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

            <button
              onClick={archivar}
              disabled={enviando}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileImage className="h-4 w-4" />}
              {enviando ? "Archivando..." : "Archivar planilla"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
