"use client";

// Ajustes > Planillas en vivo (solo DT o dueño): un enlace privado por planta que Google Sheets o
// Excel leen solos para tener los registros al día sin bajar el CSV a mano. El enlace completo se
// muestra una sola vez, al generarlo o renovarlo; Delta guarda solo su huella.
import { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { formatDateTimeAR } from "@/lib/format";

interface Estado {
  activo: boolean;
  creadoPor: string | null;
  creadoEn: string | null;
  ultimoUso: string | null;
  baseLista: boolean;
  url?: string;
}

const boton = "rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";

export function EnlacePlanillas({ plantId }: { plantId: string }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<"renovar" | "desactivar" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/configuracion/planilla?plantId=${plantId}`, { cache: "no-store" })
      .then((x) => x.json())
      .catch(() => ({ error: "No se pudo leer el enlace para planillas" }));
    if (r.error) setError(r.error);
    else setEstado(r as Estado);
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (accion: "generar" | "desactivar") => {
    setSaving(true);
    setError(null);
    setCopiado(null);
    const res = await fetch("/api/configuracion/planilla", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId, accion }),
    });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    setConfirmar(null);
    if (!res.ok) {
      setError(j.error ?? "No se pudo guardar");
      return;
    }
    setEstado(j as Estado);
    setUrl(accion === "generar" ? (j.url as string) : null);
  };

  const copiar = async (texto: string, que: string) => {
    await navigator.clipboard?.writeText(texto).catch(() => undefined);
    setCopiado(que);
  };

  if (!estado && !error) return null;
  const formula = url ? `=IMPORTDATA("${url}")` : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <FileSpreadsheet className="h-5 w-5 text-slate-500" /> Planillas en vivo (Google Sheets o Excel)
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Un enlace privado que Google Sheets o Excel leen solos para tener los registros de la planta al día, sin bajar
        el archivo a mano. Trae lo mismo que el CSV de Auditoría: controles, POES, recepciones, otros registros BPM,
        desvíos y CAPAs y la bitácora del DT de los últimos 90 días.
      </p>
      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Cualquiera que tenga el enlace ve esos datos sin iniciar sesión. Compartilo solo con quien corresponda y, si se
        filtra, renovalo: el anterior deja de andar al instante.
      </p>

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {estado && !estado.baseLista && (
        <p className="mt-3 text-sm text-slate-600">
          Esta instalación de Grapalia todavía no tiene preparado el enlace para planillas. Avisale a Grapalia.
        </p>
      )}

      {estado?.baseLista && !estado.activo && (
        <button type="button" disabled={saving} onClick={() => enviar("generar")} className={`mt-3 ${boton}`}>
          {saving ? "Generando…" : "Generar enlace"}
        </button>
      )}

      {estado?.baseLista && estado.activo && (
        <div className="mt-3 space-y-3">
          {url && formula ? (
            <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950">
              <p className="font-semibold">Copiá el enlace ahora: por seguridad, Grapalia no lo vuelve a mostrar.</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input readOnly value={url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-xs" />
                <button type="button" onClick={() => copiar(url, "enlace")} className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
                  {copiado === "enlace" ? "Copiado" : "Copiar enlace"}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input readOnly value={formula} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-xs" />
                <button type="button" onClick={() => copiar(formula, "formula")} className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
                  {copiado === "formula" ? "Copiada" : "Copiar fórmula para Sheets"}
                </button>
              </div>
            </div>
          ) : (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Hay un enlace activo
              {estado.creadoEn && <> desde el {formatDateTimeAR(estado.creadoEn)}</>}
              {estado.creadoPor && <>, generado por {estado.creadoPor}</>}.
              {estado.ultimoUso ? <> Última lectura: {formatDateTimeAR(estado.ultimoUso)}.</> : <> Todavía no se leyó.</>}
              <span className="block text-xs text-slate-500">
                Si no lo tenés guardado, renovalo para ver uno nuevo (el anterior deja de andar).
              </span>
            </p>
          )}

          {confirmar ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                {confirmar === "renovar"
                  ? "Las planillas que usan el enlace actual van a dejar de actualizarse hasta que pongas el nuevo."
                  : "Las planillas que usan el enlace van a dejar de actualizarse."}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => enviar(confirmar === "renovar" ? "generar" : "desactivar")}
                className="font-semibold text-red-700 underline"
              >
                {confirmar === "renovar" ? "Renovar" : "Desactivar"}
              </button>
              <button type="button" onClick={() => setConfirmar(null)} className="underline">
                No
              </button>
            </div>
          ) : (
            <div className="flex gap-3 text-sm">
              <button type="button" onClick={() => setConfirmar("renovar")} className="underline">
                Renovar enlace
              </button>
              <button type="button" onClick={() => setConfirmar("desactivar")} className="text-red-700 underline">
                Desactivar
              </button>
            </div>
          )}
        </div>
      )}

      {estado?.baseLista && (
        <div className="mt-4 space-y-2 text-sm text-slate-700">
          <p>
            <span className="font-semibold">Google Sheets:</span> en una celda vacía (por ejemplo A1 de una hoja nueva)
            pegá la fórmula <span className="font-mono text-xs">=IMPORTDATA(&quot;enlace&quot;)</span>. Google vuelve a
            leer los datos cada una hora aproximadamente.
          </p>
          <p>
            <span className="font-semibold">Excel (escritorio):</span> Datos &gt; Desde la web, pegá el enlace y elegí
            Cargar. Si los acentos se ven mal, en Origen del archivo elegí &quot;65001: Unicode (UTF-8)&quot;. Para que se actualice solo: Datos &gt; Consultas y conexiones, clic derecho en la
            consulta &gt; Propiedades y marcá &quot;Actualizar cada&quot; con los minutos que quieras (por ejemplo 5) y
            &quot;Actualizar al abrir el archivo&quot;.
          </p>
          <p className="text-xs text-slate-500">
            Para otro período, agregá <span className="font-mono">?dias=30</span> al final del enlace (máximo 365). Cada
            planta puede leer el enlace hasta 120 veces por hora.
          </p>
        </div>
      )}
    </section>
  );
}
