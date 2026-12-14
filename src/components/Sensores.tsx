"use client";

// Ajustes > Sensores: termómetros o registradores que mandan la temperatura solos a un punto de control.
// El token se muestra una sola vez al crearlo (va en el equipo); después solo se puede revocar.
import { useCallback, useEffect, useState } from "react";
import { Copy, Plus, Radio } from "lucide-react";
import { formatDateTimeAR } from "@/lib/format";
import type { Checkpoint } from "@/lib/types";

interface Sensor {
  id: string;
  checkpoint_id: string;
  nombre: string;
  created_by_name: string | null;
  created_at: string;
  revoked_at: string | null;
  ultima: { recorded_temp: number; recorded_at: string; is_out_of_range: boolean } | null;
}

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export function Sensores({ plantId, canWrite, puntos }: { plantId: string; canWrite: boolean; puntos: Checkpoint[] }) {
  const [habilitado, setHabilitado] = useState(false);
  const [lista, setLista] = useState<Sensor[]>([]);
  const [form, setForm] = useState<{ checkpointId: string; nombre: string } | null>(null);
  const [nuevo, setNuevo] = useState<{ nombre: string; token: string; url: string } | null>(null);
  const [aRevocar, setARevocar] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const temperatura = puntos.filter((p) => p.control_type === "temperature" && p.active);
  const nombrePunto = (id: string) => puntos.find((p) => p.id === id)?.name ?? "—";

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/sensores?plantId=${plantId}`, { cache: "no-store" })
      .then((x) => x.json())
      .catch(() => ({ error: "No se pudieron leer los sensores" }));
    setHabilitado(r.habilitado === true);
    setLista(Array.isArray(r.sensores) ? r.sensores : []);
    if (r.error) setError(r.error);
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (payload: Record<string, unknown>) => {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/sensores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId, ...payload }),
    });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(j.error ?? "No se pudo guardar");
      return null;
    }
    return j;
  };

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const j = await enviar({ accion: "crear", ...form });
    if (j?.token) {
      setNuevo({ nombre: form.nombre, token: j.token, url: j.url });
      setForm(null);
      cargar();
    }
  };

  const revocar = async (id: string) => {
    if (await enviar({ accion: "revocar", id })) {
      setARevocar(null);
      cargar();
    }
  };

  const ejemplo = (n: { token: string; url: string }) =>
    `curl -X POST ${n.url} \\\n  -H "Authorization: Bearer ${n.token}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"temperatura": 3.8}'`;

  // Los Shelly H&T solo saben llamar a una URL: el token va en ella.
  const urlShelly = (n: { token: string; url: string }) =>
    `${n.url.replace(/\/lecturas$/, "/shelly")}?t=${n.token}`;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <Radio className="h-5 w-5 text-slate-500" /> Sensores de temperatura
        </h2>
        {canWrite && habilitado && !form && temperatura.length > 0 && (
          <button
            onClick={() => setForm({ checkpointId: temperatura[0].id, nombre: "" })}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" /> Conectar sensor
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Un termómetro con Wi-Fi o un registrador manda la temperatura solo, sin que nadie escanee el QR. Si se sale del rango,
        se abre un desvío y se avisa igual que con una carga a mano.
      </p>
      {!habilitado && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          La conexión de sensores todavía no está habilitada en esta instalación.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {nuevo && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="font-semibold">Clave del sensor {nuevo.nombre}</p>
          <p className="mt-1">Cargala en el equipo ahora: por seguridad no se vuelve a mostrar. Así se manda una lectura:</p>
          <pre className="mt-2 overflow-x-auto rounded bg-white p-2 text-xs">{ejemplo(nuevo)}</pre>
          <div className="mt-3 rounded bg-white p-2 text-xs text-slate-700">
            <p className="font-semibold text-emerald-900">Si es un Shelly H&amp;T</p>
            <p className="mt-1">
              Dejá el equipo en °C. En la app de Shelly o en su página (la IP del equipo), según el modelo:
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>
                <span className="font-semibold">Shelly H&amp;T (1.ª generación):</span> Acciones &gt; &quot;Report sensor
                values&quot;, activalo y pegá:
                <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-1">{urlShelly(nuevo)}</pre>
              </li>
              <li>
                <span className="font-semibold">H&amp;T Gen3 o Plus H&amp;T:</span> Acciones (Webhooks) &gt; nueva, evento
                &quot;Temperatura cambió&quot;, y en la URL pegá:
                <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-1">{`${urlShelly(nuevo)}&temp=\${ev.tC}`}</pre>
              </li>
            </ul>
            <p className="mt-1 text-slate-500">
              Mandan una lectura cuando cambia la temperatura o cada tantas horas (para ahorrar pila). Si ves que tarda,
              bajá el umbral de cambio a 0,5 °C en la configuración del equipo.
            </p>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(urlShelly(nuevo))}
              className="mt-1 inline-flex items-center gap-1 font-semibold underline"
            >
              <Copy className="h-3.5 w-3.5" /> Copiar dirección para Shelly
            </button>
          </div>
          <div className="mt-2 flex gap-3">
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(nuevo.token)}
              className="inline-flex items-center gap-1 text-xs font-semibold underline"
            >
              <Copy className="h-3.5 w-3.5" /> Copiar clave
            </button>
            <button type="button" onClick={() => setNuevo(null)} className="text-xs underline">
              Listo
            </button>
          </div>
        </div>
      )}

      {form && (
        <form onSubmit={crear} className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <div>
            <label className="text-sm font-medium text-slate-700">Punto de control</label>
            <select value={form.checkpointId} onChange={(e) => setForm({ ...form, checkpointId: e.target.value })} className={input}>
              {temperatura.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Nombre del equipo</label>
            <input
              required
              maxLength={80}
              placeholder="Ej.: Sonda cámara 1"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              className={input}
            />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={saving} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              Crear clave
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-lg px-4 py-2 text-sm text-slate-600">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {lista.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {lista.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium text-slate-900">{s.nombre}</span> · {nombrePunto(s.checkpoint_id)}
                <span className="block text-xs text-slate-500">
                  {s.revoked_at
                    ? `Revocado el ${formatDateTimeAR(s.revoked_at)}`
                    : s.ultima
                      ? `Última lectura: ${s.ultima.recorded_temp} °C el ${formatDateTimeAR(s.ultima.recorded_at)}${s.ultima.is_out_of_range ? " (fuera de rango)" : ""}`
                      : "Todavía no mandó lecturas"}
                </span>
              </span>
              {canWrite && !s.revoked_at && aRevocar !== s.id && (
                <button onClick={() => setARevocar(s.id)} className="text-xs text-red-700 underline">
                  Revocar
                </button>
              )}
              {aRevocar === s.id && (
                <span className="flex items-center gap-2 text-xs">
                  El equipo ya no podrá mandar lecturas.
                  <button disabled={saving} onClick={() => revocar(s.id)} className="font-semibold text-red-700 underline">
                    Revocar
                  </button>
                  <button onClick={() => setARevocar(null)} className="underline">
                    No
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
