"use client";

// Especificaciones > Portal de proveedores: enlaces para que cada proveedor suba el COA antes de la
// entrega, y lista de COAs recibidos (si ya se usaron en una recepción). El enlace se muestra una sola
// vez al crearlo; después solo se puede revocar.
import { useCallback, useEffect, useState } from "react";
import { Copy, FileText, Link2, Plus } from "lucide-react";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import { DIAS_LINK_PROVEEDOR, DIAS_LINK_PROVEEDOR_DEFECTO } from "@/lib/proveedores-comun";

interface LinkProv {
  id: string;
  proveedor: string;
  contacto: string | null;
  created_by_name: string | null;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

interface CoaRecibido {
  id: string;
  proveedor: string;
  producto: string;
  lote: string | null;
  vencimiento: string | null;
  fecha_entrega: string | null;
  created_at: string;
  recibidoEn: string | null;
}

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export function PortalProveedores({ plantId, canWrite }: { plantId: string; canWrite: boolean }) {
  const [habilitado, setHabilitado] = useState(false);
  const [links, setLinks] = useState<LinkProv[]>([]);
  const [coas, setCoas] = useState<CoaRecibido[]>([]);
  const [form, setForm] = useState<{ proveedor: string; contacto: string; dias: number } | null>(null);
  const [nuevo, setNuevo] = useState<{ proveedor: string; url: string; vence: string } | null>(null);
  const [aRevocar, setARevocar] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/proveedores/links?plantId=${plantId}`, { cache: "no-store" })
      .then((x) => x.json())
      .catch(() => ({ error: "No se pudo leer el portal de proveedores" }));
    setHabilitado(r.habilitado === true);
    setLinks(Array.isArray(r.links) ? r.links : []);
    setCoas(Array.isArray(r.coas) ? r.coas : []);
    if (r.error) setError(r.error);
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (payload: Record<string, unknown>) => {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/proveedores/links", {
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
    if (j?.url) {
      setNuevo({ proveedor: form.proveedor, url: j.url, vence: j.expiresAt });
      setForm(null);
      setCopiado(false);
      cargar();
    }
  };

  const revocar = async (id: string) => {
    if (await enviar({ accion: "revocar", id })) {
      setARevocar(null);
      cargar();
    }
  };

  const vigente = (l: LinkProv) => !l.revoked_at && new Date(l.expires_at) > new Date();

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <Link2 className="h-5 w-5 text-slate-500" /> Portal de proveedores
        </h2>
        {canWrite && habilitado && !form && (
          <button
            onClick={() => setForm({ proveedor: "", contacto: "", dias: DIAS_LINK_PROVEEDOR_DEFECTO })}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" /> Nuevo enlace
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Cada proveedor sube el certificado de análisis (COA) antes de la entrega con su propio enlace, sin crear cuenta. En la
        recepción, el operario lo elige de la lista y no tiene que sacarle foto.
      </p>
      {!habilitado && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          El portal todavía no está habilitado en esta instalación.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {nuevo && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="font-semibold">Enlace para {nuevo.proveedor} (vence el {formatDateAR(nuevo.vence)})</p>
          <p className="mt-1">Copialo ahora y mandáselo al proveedor: por seguridad no se vuelve a mostrar.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 break-all rounded bg-white px-2 py-1 text-xs">{nuevo.url}</code>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(nuevo.url).then(() => setCopiado(true))}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 px-2 py-1 text-xs font-semibold"
            >
              <Copy className="h-3.5 w-3.5" /> {copiado ? "Copiado" : "Copiar"}
            </button>
          </div>
          <button type="button" onClick={() => setNuevo(null)} className="mt-2 text-xs underline">
            Listo
          </button>
        </div>
      )}

      {form && (
        <form onSubmit={crear} className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
          <div>
            <label className="text-sm font-medium text-slate-700">Proveedor</label>
            <input
              required
              maxLength={160}
              value={form.proveedor}
              onChange={(e) => setForm({ ...form, proveedor: e.target.value })}
              className={input}
            />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Contacto (opcional)</label>
            <input
              maxLength={160}
              value={form.contacto}
              onChange={(e) => setForm({ ...form, contacto: e.target.value })}
              className={input}
            />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Vence en</label>
            <select value={form.dias} onChange={(e) => setForm({ ...form, dias: Number(e.target.value) })} className={input}>
              {DIAS_LINK_PROVEEDOR.map((d) => (
                <option key={d} value={d}>
                  {d} días
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2 sm:col-span-3">
            <button disabled={saving} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              Crear enlace
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-lg px-4 py-2 text-sm text-slate-600">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {links.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium text-slate-900">{l.proveedor}</span>
                {l.contacto ? ` · ${l.contacto}` : ""}
                <span className="block text-xs text-slate-500">
                  {l.revoked_at
                    ? `Revocado el ${formatDateAR(l.revoked_at)}`
                    : vigente(l)
                      ? `Vence el ${formatDateAR(l.expires_at)}`
                      : `Venció el ${formatDateAR(l.expires_at)}`}
                  {l.created_by_name ? ` · creado por ${l.created_by_name}` : ""}
                </span>
              </span>
              {canWrite && vigente(l) && aRevocar !== l.id && (
                <button onClick={() => setARevocar(l.id)} className="text-xs text-red-700 underline">
                  Revocar
                </button>
              )}
              {aRevocar === l.id && (
                <span className="flex items-center gap-2 text-xs">
                  El proveedor ya no podrá enviar con este enlace.
                  <button disabled={saving} onClick={() => revocar(l.id)} className="font-semibold text-red-700 underline">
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

      {coas.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-slate-800">COAs recibidos (últimos 60 días)</h3>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {coas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {c.proveedor} · {c.producto}
                  {c.lote ? ` · lote ${c.lote}` : ""}
                  <span className="block text-xs text-slate-500">
                    Enviado {formatDateTimeAR(c.created_at)}
                    {c.fecha_entrega ? ` · entrega prevista ${formatDateAR(c.fecha_entrega)}` : ""}
                    {c.recibidoEn ? ` · usado en la recepción del ${formatDateTimeAR(c.recibidoEn)}` : " · sin recepción todavía"}
                  </span>
                </span>
                <a
                  href={`/api/coa-previo/${c.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-slate-700 underline"
                >
                  <FileText className="h-3.5 w-3.5" /> Ver certificado
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
