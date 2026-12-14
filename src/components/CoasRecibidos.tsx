"use client";

// Especificaciones > COAs recibidos: la planta sube los certificados que le llegan por mail (o en
// papel escaneado) y ve también los que mandaron los proveedores por su enlace. En la recepción, el
// operario elige el COA de la lista y no tiene que sacarle foto.
import { useCallback, useEffect, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import { comprimirCoa } from "@/lib/comprimir-coa";
import type { MaterialSpec } from "@/lib/types";

interface CoaRecibido {
  id: string;
  proveedor: string;
  producto: string;
  lote: string | null;
  vencimiento: string | null;
  fecha_entrega: string | null;
  notas: string | null;
  link_id: string | null;
  cargado_por_nombre?: string | null;
  created_at: string;
  recibidoEn: string | null;
}

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const VACIO = { proveedor: "", producto: "", lote: "", vencimiento: "", fechaEntrega: "", notas: "" };

export function CoasRecibidos({ plantId, canWrite, specs }: { plantId: string; canWrite: boolean; specs: MaterialSpec[] }) {
  const [coas, setCoas] = useState<CoaRecibido[]>([]);
  const [migrado, setMigrado] = useState(true);
  const [form, setForm] = useState<typeof VACIO | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/coas-recibidos?plantId=${plantId}`, { cache: "no-store" })
      .then((x) => x.json())
      .catch(() => ({ error: "No se pudieron leer los COAs recibidos" }));
    setCoas(Array.isArray(r.coas) ? r.coas : []);
    setMigrado(r.migrado !== false);
    if (r.error) setError(r.error);
  }, [plantId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const productos = [...new Set(specs.filter((s) => s.active).map((s) => s.product))];
  const proveedores = [...new Set(specs.map((s) => s.supplier).filter((s): s is string => !!s))];

  // Al elegir un producto con proveedor habitual, se completa el proveedor.
  const elegirProducto = (producto: string) =>
    setForm((f) => {
      if (!f) return f;
      const spec = specs.find((s) => s.product === producto);
      return { ...f, producto, proveedor: f.proveedor || spec?.supplier || "" };
    });

  const subir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !archivo) return;
    setSaving(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("plantId", plantId);
      for (const [k, v] of Object.entries(form)) fd.append(k, v);
      const blob = archivo.type === "application/pdf" ? archivo : await comprimirCoa(archivo);
      fd.append("archivo", blob, archivo.name);
      const r = await fetch("/api/coas-recibidos", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "No se pudo subir el COA");
      setForm(null);
      setArchivo(null);
      setAviso(`COA de ${form.producto} guardado. El operario lo va a ver en la lista al registrar la recepción.`);
      cargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : "No se pudo subir el COA");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <FileText className="h-5 w-5 text-slate-500" /> COAs recibidos
        </h2>
        {canWrite && !form && (
          <button
            onClick={() => { setForm({ ...VACIO }); setAviso(null); }}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Upload className="h-4 w-4" /> Subir COA
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Subí acá los certificados que te mandan por mail (PDF o foto). En la recepción, el operario los elige de la lista junto con
        los que mandan los proveedores por su enlace, y no tiene que sacarle foto al papel.
      </p>
      {!migrado && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Para subir COAs desde acá falta aplicar la migración 20261229_mejoras_feedback.sql en Supabase.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {aviso && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{aviso}</p>}

      {form && (
        <form onSubmit={subir} className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="text-sm font-medium text-slate-700">Archivo (PDF o foto, máx. 4 MB) *</label>
            <input
              required
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Producto *</label>
            <input required list="coa-productos" maxLength={160} value={form.producto} onChange={(e) => elegirProducto(e.target.value)} className={input} />
            <datalist id="coa-productos">
              {productos.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Proveedor *</label>
            <input required list="coa-proveedores" maxLength={160} value={form.proveedor} onChange={(e) => setForm({ ...form, proveedor: e.target.value })} className={input} />
            <datalist id="coa-proveedores">
              {proveedores.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Lote</label>
            <input maxLength={100} value={form.lote} onChange={(e) => setForm({ ...form, lote: e.target.value })} className={input} />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Vencimiento</label>
            <input type="date" value={form.vencimiento} onChange={(e) => setForm({ ...form, vencimiento: e.target.value })} className={input} />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Entrega prevista</label>
            <input type="date" value={form.fechaEntrega} onChange={(e) => setForm({ ...form, fechaEntrega: e.target.value })} className={input} />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Notas</label>
            <input maxLength={500} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} placeholder="Ej. llegó por mail el 12/12" className={input} />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={saving || !archivo} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {saving ? "Subiendo…" : "Guardar COA"}
            </button>
            <button type="button" onClick={() => { setForm(null); setArchivo(null); }} className="rounded-lg px-4 py-2 text-sm text-slate-600">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {coas.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No hay COAs recibidos en los últimos 60 días.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {coas.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {c.producto} · {c.proveedor}
                {c.lote ? ` · lote ${c.lote}` : ""}
                {c.vencimiento ? ` · vence ${formatDateAR(c.vencimiento)}` : ""}
                <span className="block text-xs text-slate-500">
                  {c.link_id ? "Lo mandó el proveedor" : `Lo subió ${c.cargado_por_nombre ?? "la planta"}`} el {formatDateTimeAR(c.created_at)}
                  {c.fecha_entrega ? ` · entrega prevista ${formatDateAR(c.fecha_entrega)}` : ""}
                  {c.recibidoEn ? ` · usado en la recepción del ${formatDateTimeAR(c.recibidoEn)}` : " · sin recepción todavía"}
                  {c.notas ? ` · ${c.notas}` : ""}
                </span>
              </span>
              <a href={`/api/coa-previo/${c.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-slate-700 underline">
                <FileText className="h-3.5 w-3.5" /> Ver certificado
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
