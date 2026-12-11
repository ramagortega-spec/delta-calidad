"use client";

// Ajustes > Avisos por WhatsApp: quién recibe los avisos de desvíos y el recordatorio diario de
// lo que falta cargar. Los números se guardan en formato internacional, solo dígitos.
import { useCallback, useEffect, useState } from "react";
import { BellRing, Plus } from "lucide-react";
import { formatDateTimeAR } from "@/lib/format";
import type { CapaSeverity } from "@/lib/types";

interface Destinatario {
  id: string;
  name: string;
  phone: string;
  desvios: boolean;
  severidad_minima: CapaSeverity;
  recordatorio: boolean;
  active: boolean;
  created_at: string;
}

interface AvisoReciente {
  id: string;
  destinatario_id: string;
  kind: "desvio" | "recordatorio";
  status: "pendiente" | "enviado" | "error" | "omitido";
  error: string | null;
  created_at: string;
}

interface Form {
  id?: string;
  name: string;
  phone: string;
  desvios: boolean;
  severidadMinima: CapaSeverity;
  recordatorio: boolean;
}

const SEV_LABEL: Record<CapaSeverity, string> = {
  baja: "Todos los desvíos",
  media: "Media o más",
  alta: "Alta o crítica",
  critica: "Solo críticos",
};

const ESTADO_LABEL: Record<AvisoReciente["status"], string> = {
  pendiente: "Pendiente",
  enviado: "Enviado",
  error: "Error",
  omitido: "Omitido",
};

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export function AvisosWhatsApp({ plantId, canWrite }: { plantId: string; canWrite: boolean }) {
  const [habilitados, setHabilitados] = useState(false);
  const [lista, setLista] = useState<Destinatario[]>([]);
  const [ultimos, setUltimos] = useState<AvisoReciente[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    const r = await fetch(`/api/configuracion/avisos?plantId=${plantId}`, { cache: "no-store" })
      .then((x) => x.json())
      .catch(() => ({ error: "No se pudieron leer los avisos" }));
    setHabilitados(Boolean(r.habilitados));
    setLista(Array.isArray(r.destinatarios) ? r.destinatarios : []);
    setUltimos(Array.isArray(r.ultimos) ? r.ultimos : []);
    setError(r.error ?? null);
    setLoading(false);
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (payload: Record<string, unknown>) => {
    setSaving(true);
    setError(null);
    setAviso(null);
    const res = await fetch("/api/configuracion/avisos", {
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
    return true;
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (await enviar({ accion: "guardar", ...form })) {
      setForm(null);
      setAviso("Destinatario guardado.");
      cargar();
    }
  };

  const desactivar = async (d: Destinatario) => {
    if (await enviar({ accion: "desactivar", id: d.id })) {
      setAviso(`${d.name} ya no recibe avisos.`);
      cargar();
    }
  };

  const probar = async (d: Destinatario) => {
    if (await enviar({ accion: "probar", id: d.id })) {
      setAviso(`Mensaje de prueba enviado a ${d.name}. Si no llega en unos minutos, revisá el número.`);
    }
  };

  const nombre = (id: string) => lista.find((d) => d.id === id)?.name ?? "—";

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <BellRing className="h-5 w-5 text-slate-500" /> Avisos por WhatsApp
        </h2>
        {canWrite && !form && (
          <button
            onClick={() => {
              setAviso(null);
              setForm({ name: "", phone: "", desvios: true, severidadMinima: "baja", recordatorio: true });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" /> Agregar número
          </button>
        )}
      </div>

      {!loading && !habilitados && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Los avisos todavía no están conectados a WhatsApp en el servidor. Podés cargar los números igual: empiezan a
          llegar cuando se configure la cuenta.
        </p>
      )}
      {error && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {aviso && <p className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{aviso}</p>}

      {form && (
        <form onSubmit={guardar} className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
          <label className="text-sm">
            <span className="font-semibold text-slate-800">Nombre *</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Lic. Ana Gómez" className={input} />
          </label>
          <label className="text-sm">
            <span className="font-semibold text-slate-800">WhatsApp *</span>
            <input
              required
              inputMode="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="5491123456789"
              className={input}
            />
            <span className="mt-1 block text-xs text-slate-500">
              Código de país + 9 + código de área sin 0 + número sin 15. Ejemplo: 54 9 11 2345 6789.
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.desvios} onChange={(e) => setForm({ ...form, desvios: e.target.checked })} />
            Avisar cada desvío nuevo
          </label>
          <label className="text-sm">
            <span className="font-semibold text-slate-800">Qué desvíos</span>
            <select
              disabled={!form.desvios}
              value={form.severidadMinima}
              onChange={(e) => setForm({ ...form, severidadMinima: e.target.value as CapaSeverity })}
              className={`${input} bg-white`}
            >
              {(Object.keys(SEV_LABEL) as CapaSeverity[]).map((s) => (
                <option key={s} value={s}>
                  {SEV_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={form.recordatorio} onChange={(e) => setForm({ ...form, recordatorio: e.target.checked })} />
            Recordatorio a las 16 h de lo que falta cargar (solo si falta algo)
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              {saving ? "Guardando…" : "Guardar"}
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <th className="px-4 py-2">Nombre</th>
              <th className="px-4 py-2">WhatsApp</th>
              <th className="px-4 py-2">Recibe</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lista
              .filter((d) => d.active)
              .map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2.5 font-medium">{d.name}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">+{d.phone}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {[d.desvios && `Desvíos (${SEV_LABEL[d.severidad_minima].toLowerCase()})`, d.recordatorio && "Recordatorio diario"]
                      .filter(Boolean)
                      .join(" · ") || "Nada"}
                  </td>
                  <td className="space-x-3 px-4 py-2.5 text-right text-xs">
                    {canWrite && (
                      <>
                        {habilitados && (
                          <button disabled={saving} onClick={() => probar(d)} className="font-semibold text-slate-600 hover:underline">
                            Probar
                          </button>
                        )}
                        <button
                          onClick={() =>
                            setForm({
                              id: d.id,
                              name: d.name,
                              phone: d.phone,
                              desvios: d.desvios,
                              severidadMinima: d.severidad_minima,
                              recordatorio: d.recordatorio,
                            })
                          }
                          className="font-semibold text-slate-600 hover:underline"
                        >
                          Editar
                        </button>
                        <button disabled={saving} onClick={() => desactivar(d)} className="font-semibold text-slate-600 hover:text-red-700 hover:underline">
                          Quitar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            {!loading && lista.filter((d) => d.active).length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">
                  Nadie recibe avisos todavía. Sumá al DT o al dueño para que se enteren de un desvío sin abrir el tablero.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {ultimos.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-600">Últimos avisos</summary>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {ultimos.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-xs">
                <span>
                  {formatDateTimeAR(a.created_at)} · {a.kind === "desvio" ? "Desvío" : "Recordatorio"} a {nombre(a.destinatario_id)}
                </span>
                <span className={a.status === "error" ? "text-red-700" : a.status === "enviado" ? "text-emerald-700" : "text-slate-500"}>
                  {ESTADO_LABEL[a.status]}
                  {a.error ? `: ${a.error}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Llega un solo aviso por desvío y por persona, con un máximo de 20 avisos de desvío por hora por planta.
      </p>
    </section>
  );
}
