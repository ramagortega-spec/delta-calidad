"use client";

// Especificaciones de materias primas: qué COA exige cada producto y con qué límites.
// El operario elige el producto al recibir, adjunta el COA y copia los valores; Delta los
// compara contra estos límites y abre un desvío si algo no cumple.
import { useCallback, useEffect, useState } from "react";
import { FileText, FlaskConical, Paperclip, Plus, Trash2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { PortalProveedores } from "@/components/PortalProveedores";
import { CoasRecibidos } from "@/components/CoasRecibidos";
import { comprimirCoa } from "@/lib/comprimir-coa";
import { supabase } from "@/lib/supabase";
import { formatDateAR } from "@/lib/format";
import { limitesTexto } from "@/lib/recepciones";
import type { MaterialSpec } from "@/lib/types";

interface ParamForm {
  name: string;
  unit: string;
  min: string;
  max: string;
}

interface Form {
  id?: string;
  product: string;
  supplier: string;
  coaRequired: boolean;
  active: boolean;
  parameters: ParamForm[];
}

const VACIO: Form = { product: "", supplier: "", coaRequired: true, active: true, parameters: [] };


export default function EspecificacionesPage() {
  const { plant, canWrite } = usePlant();
  const [specs, setSpecs] = useState<MaterialSpec[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);

  // Adjunta (o reemplaza) la ficha técnica de una especificación.
  const adjuntar = async (specId: string, archivo: File | undefined) => {
    if (!plant || !archivo) return;
    setSubiendo(specId);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("plantId", plant.id);
      fd.append("specId", specId);
      const blob = archivo.type === "application/pdf" ? archivo : await comprimirCoa(archivo);
      fd.append("archivo", blob, archivo.name);
      const r = await fetch("/api/especificaciones/archivo", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "No se pudo adjuntar el archivo");
      cargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : "No se pudo adjuntar el archivo");
    } finally {
      setSubiendo(null);
    }
  };

  const cargar = useCallback(async () => {
    if (!plant) return;
    setLoading(true);
    const { data, error: e } = await supabase
      .from("material_specs")
      .select("*")
      .eq("plant_id", plant.id)
      .order("active", { ascending: false })
      .order("product");
    setSpecs((data ?? []) as MaterialSpec[]);
    setError(e ? "No se pudieron leer las especificaciones. ¿Se aplicó la migración de COAs?" : null);
    setLoading(false);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const editar = (s: MaterialSpec) =>
    setForm({
      id: s.id,
      product: s.product,
      supplier: s.supplier ?? "",
      coaRequired: s.coa_required,
      active: s.active,
      parameters: s.parameters.map((p) => ({
        name: p.name,
        unit: p.unit ?? "",
        min: p.min === null ? "" : String(p.min),
        max: p.max === null ? "" : String(p.max),
      })),
    });

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant || !form) return;
    setSaving(true);
    setError(null);
    const r = await fetch("/api/especificaciones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, ...form }),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo guardar");
      return;
    }
    setForm(null);
    cargar();
  };

  const setParam = (i: number, campo: keyof ParamForm, v: string) =>
    setForm((f) => f && { ...f, parameters: f.parameters.map((p, j) => (j === i ? { ...p, [campo]: v } : p)) });

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Especificaciones y COAs</h1>
            <p className="max-w-2xl text-sm text-slate-600">
              Qué certificado de análisis exige cada materia prima y con qué límites, con su ficha técnica adjunta. Los
              COAs que llegan por mail se suben abajo; al recibir, el operario elige el COA (o le saca foto) y copia sus
              valores. Si falta o algo no cumple, se abre un desvío.
            </p>
          </div>
          {canWrite && !form && (
            <button
              onClick={() => setForm({ ...VACIO, parameters: [{ name: "", unit: "", min: "", max: "" }] })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" /> Nueva especificación
            </button>
          )}
        </div>

        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {form && (
          <form onSubmit={guardar} className="mb-6 space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="font-semibold text-slate-800">Producto *</span>
                <input
                  required
                  value={form.product}
                  onChange={(e) => setForm({ ...form, product: e.target.value })}
                  placeholder="Ej. Harina 000 x 25 kg"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <span className="font-semibold text-slate-800">Proveedor habitual</span>
                <input
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                  placeholder="Opcional"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-5 text-sm text-slate-800">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.coaRequired} onChange={(e) => setForm({ ...form, coaRequired: e.target.checked })} />
                Exige COA en cada entrega
              </label>
              {form.id && (
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Activa
                </label>
              )}
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">Parámetros del COA</p>
              <p className="text-xs text-slate-500">Dejá vacío el mínimo o el máximo si no aplica.</p>
              <div className="mt-2 space-y-2">
                {form.parameters.map((p, i) => (
                  <div key={i} className="grid grid-cols-[1fr_5rem_5rem_5rem_auto] gap-2">
                    <input value={p.name} onChange={(e) => setParam(i, "name", e.target.value)} placeholder="Ej. Humedad" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                    <input value={p.unit} onChange={(e) => setParam(i, "unit", e.target.value)} placeholder="Unidad" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                    <input value={p.min} onChange={(e) => setParam(i, "min", e.target.value)} placeholder="Mín." inputMode="decimal" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                    <input value={p.max} onChange={(e) => setParam(i, "max", e.target.value)} placeholder="Máx." inputMode="decimal" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, parameters: form.parameters.filter((_, j) => j !== i) })}
                      className="rounded-lg px-2 text-slate-400 hover:text-red-600"
                      aria-label="Quitar parámetro"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setForm({ ...form, parameters: [...form.parameters, { name: "", unit: "", min: "", max: "" }] })}
                className="mt-2 text-xs font-semibold text-emerald-700 hover:underline"
              >
                + Agregar parámetro
              </button>
            </div>
            <div className="flex gap-2">
              <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? "Guardando…" : "Guardar"}
              </button>
              <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">
                Cancelar
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Cambiar una especificación no modifica las recepciones anteriores: cada una guarda los límites que se
              usaron al recibir.
            </p>
          </form>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="px-4 py-2">Producto</th>
                <th className="px-4 py-2">Proveedor</th>
                <th className="px-4 py-2">COA</th>
                <th className="px-4 py-2">Parámetros</th>
                <th className="px-4 py-2">Ficha</th>
                <th className="px-4 py-2">Actualizada</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {specs.map((s) => (
                <tr key={s.id} className={s.active ? "" : "text-slate-400"}>
                  <td className="px-4 py-2.5 font-medium">
                    {s.product}
                    {!s.active && <span className="ml-2 text-xs">(inactiva)</span>}
                  </td>
                  <td className="px-4 py-2.5">{s.supplier ?? "—"}</td>
                  <td className="px-4 py-2.5">{s.coa_required ? "Obligatorio" : "Opcional"}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {s.parameters.length === 0
                      ? "Solo el archivo"
                      : s.parameters.map((p) => `${p.name}: ${limitesTexto(p)}`).join(" · ")}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs">
                    {s.archivo_path && (
                      <a
                        href={`/api/especificaciones/archivo?id=${s.id}`}
                        target="_blank"
                        rel="noreferrer"
                        title={s.archivo_sha256 ? `SHA-256 ${s.archivo_sha256}` : undefined}
                        className="mr-2 inline-flex items-center gap-1 font-semibold text-emerald-700 underline"
                      >
                        <FileText className="h-3.5 w-3.5" /> Ver
                      </a>
                    )}
                    {canWrite && (
                      <label className="inline-flex cursor-pointer items-center gap-1 text-slate-500 hover:text-emerald-700">
                        <Paperclip className="h-3.5 w-3.5" />
                        {subiendo === s.id ? "Subiendo…" : s.archivo_path ? "Cambiar" : "Adjuntar"}
                        <input
                          type="file"
                          className="sr-only"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          disabled={subiendo !== null}
                          onChange={(e) => adjuntar(s.id, e.target.files?.[0])}
                        />
                      </label>
                    )}
                    {!s.archivo_path && !canWrite && <span className="text-slate-400">—</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">
                    {formatDateAR(s.updated_at)}
                    {s.updated_by_name ? ` · ${s.updated_by_name}` : ""}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {canWrite && (
                      <button onClick={() => editar(s)} className="text-xs font-semibold text-emerald-700 hover:underline">
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && specs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    <FlaskConical className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    Todavía no hay especificaciones. Empezá por las materias primas críticas (lácteos, huevo, harinas)
                    y los análisis que el proveedor tiene que mandar con cada lote.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {plant && (
          <div className="mt-8">
            <CoasRecibidos plantId={plant.id} canWrite={canWrite} specs={specs} />
          </div>
        )}

        {plant && (
          <div className="mt-8">
            <PortalProveedores plantId={plant.id} canWrite={canWrite} />
          </div>
        )}
      </main>
    </div>
  );
}
