"use client";

// Ajustes > IA de la planta (solo DT o dueño). La IA es opcional y la paga la planta: usa su propia
// clave de API de Anthropic. La clave se escribe una vez y no se vuelve a mostrar; queda a la vista
// solo el final, para reconocerla.
import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { formatDateTimeAR } from "@/lib/format";

interface Estado {
  clave: boolean;
  ultimos: string | null;
  coa: boolean;
  foto: boolean;
  actualizadoEn: string | null;
  servidorListo?: boolean;
}

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export function IaPlanta({ plantId }: { plantId: string }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [clave, setClave] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const [coa, setCoa] = useState(false);
  const [foto, setFoto] = useState(false);
  const [aQuitar, setAQuitar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const aplicar = (e: Estado) => {
    setEstado((prev) => ({ servidorListo: prev?.servidorListo, ...e }));
    setCoa(e.coa);
    setFoto(e.foto);
  };

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/configuracion/ia?plantId=${plantId}`, { cache: "no-store" })
      .then((x) => x.json())
      .catch(() => ({ error: "No se pudo leer la configuración de IA" }));
    if (r.error) setError(r.error);
    else aplicar(r as Estado);
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (payload: Record<string, unknown>, ok: string) => {
    setSaving(true);
    setError(null);
    setAviso(null);
    const res = await fetch("/api/configuracion/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId, ...payload }),
    });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(j.error ?? "No se pudo guardar");
      return false;
    }
    aplicar(j as Estado);
    setAviso(ok);
    return true;
  };

  const guardarClave = async (e: React.FormEvent) => {
    e.preventDefault();
    const listo = await enviar({ accion: "guardar", clave, coa, foto }, "Clave guardada y comprobada con Anthropic.");
    setClave("");
    if (listo) setCambiando(false);
  };

  const guardarFunciones = () => enviar({ accion: "funciones", coa, foto }, "Listo, quedó guardado.");

  const quitar = async () => {
    if (await enviar({ accion: "borrar" }, "La clave se quitó. La IA quedó apagada en esta planta.")) setAQuitar(false);
  };

  if (!estado && !error) return null;
  const sinServidor = estado?.servidorListo === false;
  const mostrarForm = !estado?.clave || cambiando;
  const cambios = estado?.clave && (coa !== estado.coa || foto !== estado.foto);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Sparkles className="h-5 w-5 text-slate-500" /> IA de la planta (opcional)
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        La IA puede leer los certificados de análisis (COA) en la recepción y en el portal de proveedores, y pasar a
        Grapalia una planilla en papel a partir de una foto. Siempre propone valores que alguien revisa antes de guardar.
        No está incluida en el abono de Grapalia: usa una clave de API de Anthropic de la planta y Anthropic le cobra el
        uso a esa cuenta. Sin clave, Grapalia funciona igual y todo se carga a mano.
      </p>

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {aviso && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{aviso}</p>}

      {estado?.clave && !cambiando && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <span>
            Clave de Anthropic terminada en <span className="font-mono font-semibold">…{estado.ultimos}</span>
            {estado.actualizadoEn && (
              <span className="block text-xs text-slate-500">Actualizada el {formatDateTimeAR(estado.actualizadoEn)}</span>
            )}
          </span>
          {!aQuitar ? (
            <span className="flex gap-3 text-xs">
              <button type="button" onClick={() => setCambiando(true)} className="underline">
                Cambiar clave
              </button>
              <button type="button" onClick={() => setAQuitar(true)} className="text-red-700 underline">
                Quitar
              </button>
            </span>
          ) : (
            <span className="flex items-center gap-2 text-xs">
              Se apaga la IA en esta planta.
              <button type="button" disabled={saving} onClick={quitar} className="font-semibold text-red-700 underline">
                Quitar clave
              </button>
              <button type="button" onClick={() => setAQuitar(false)} className="underline">
                No
              </button>
            </span>
          )}
        </div>
      )}

      <fieldset className="mt-3 space-y-2 text-sm text-slate-700">
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={coa} onChange={(e) => setCoa(e.target.checked)} className="mt-0.5" />
          <span>Leer los COAs con IA (recepción y portal de proveedores)</span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={foto} onChange={(e) => setFoto(e.target.checked)} className="mt-0.5" />
          <span>Cargar planillas en papel por foto (para cuando no se pudo usar el QR)</span>
        </label>
      </fieldset>
      {cambios && !mostrarForm && (
        <button
          type="button"
          disabled={saving}
          onClick={guardarFunciones}
          className="mt-3 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          Guardar
        </button>
      )}

      {mostrarForm && (
        <form onSubmit={guardarClave} className="mt-3 rounded-lg bg-slate-50 p-3" autoComplete="off">
          {sinServidor ? (
            <p className="text-sm text-slate-600">
              Esta instalación de Grapalia todavía no puede guardar claves de IA. Avisale a Grapalia.
            </p>
          ) : (
            <>
              <label className="text-sm font-medium text-slate-700">Clave de API de Anthropic</label>
              <input
                type="password"
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-ant-…"
                value={clave}
                onChange={(e) => setClave(e.target.value)}
                className={input}
              />
              <p className="mt-1 text-xs text-slate-500">
                Se crea en la consola de Anthropic con la cuenta de la planta. Conviene ponerle ahí un límite de gasto
                mensual. Grapalia la guarda cifrada, la comprueba con Anthropic y no la vuelve a mostrar.
              </p>
              <div className="mt-2 flex gap-2">
                <button disabled={saving} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  {saving ? "Comprobando…" : "Guardar clave"}
                </button>
                {cambiando && (
                  <button type="button" onClick={() => { setCambiando(false); setClave(""); }} className="rounded-lg px-4 py-2 text-sm text-slate-600">
                    Cancelar
                  </button>
                )}
              </div>
            </>
          )}
        </form>
      )}
    </section>
  );
}
