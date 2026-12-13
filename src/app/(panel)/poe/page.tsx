"use client";

// Procedimientos operativos (POE) con versión. El DT publica cada versión (PDF o foto); la
// anterior deja de regir sola. Cada versión tiene una carátula imprimible con un QR que dice si esa
// copia sigue vigente. La lista maestra (qué versión rige de cada POE) entra en la carpeta.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Loader2, Plus } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import { CODIGO_POE, normalizarCodigo, POE_COLUMNAS, type PoeDocumento } from "@/lib/poe";

interface Form {
  codigo: string;
  titulo: string;
  vigenteDesde: string;
  motivo: string;
  nuevo: boolean;
}

function hoyAR() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

const fecha = (dia: string) => dia.split("-").reverse().join("/");
const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none";

export default function PoePage() {
  const { plant, canWrite } = usePlant();
  const [docs, setDocs] = useState<PoeDocumento[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [verBajas, setVerBajas] = useState(false);

  const cargar = useCallback(async () => {
    if (!plant) return;
    setLoading(true);
    const { data, error: e } = await supabase
      .from("poe_documentos")
      .select(POE_COLUMNAS)
      .eq("plant_id", plant.id)
      .order("codigo")
      .order("version", { ascending: false });
    setDocs((data ?? []) as unknown as PoeDocumento[]);
    setError(e ? "No se pudieron leer los POE. ¿Se aplicó la migración 20261225_poe_versiones?" : null);
    setLoading(false);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Por código: la versión más nueva primero.
  const porCodigo = useMemo(() => {
    const m = new Map<string, PoeDocumento[]>();
    for (const d of docs) m.set(d.codigo, [...(m.get(d.codigo) ?? []), d]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
  }, [docs]);
  const vigentes = porCodigo.filter(([, vs]) => !vs[0].reemplazado_at);
  const dadosDeBaja = porCodigo.filter(([, vs]) => vs[0].reemplazado_at);

  const nuevaVersion = (d: PoeDocumento) => {
    setArchivo(null);
    setFormError(null);
    setForm({ codigo: d.codigo, titulo: d.titulo, vigenteDesde: hoyAR(), motivo: "", nuevo: false });
  };

  const publicar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant || !form) return;
    const codigo = normalizarCodigo(form.codigo);
    if (!CODIGO_POE.test(codigo)) return setFormError("El código va sin espacios, con letras, números, punto o guion. Ej.: POES-01");
    if (!archivo) return setFormError("Elegí el archivo del POE (PDF o foto).");
    const existe = porCodigo.some(([c]) => c === codigo);
    if (existe && form.nuevo) return setFormError(`Ya hay un POE ${codigo}: usá "Nueva versión" en esa fila.`);
    if (existe && form.motivo.trim().length < 3) return setFormError("Contá en una línea qué cambió respecto de la versión anterior.");
    setGuardando(true);
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append("plantId", plant.id);
      fd.append("codigo", codigo);
      fd.append("titulo", form.titulo);
      fd.append("vigenteDesde", form.vigenteDesde);
      if (form.motivo.trim()) fd.append("motivo", form.motivo.trim());
      fd.append("archivo", archivo);
      const res = await fetch("/api/poe", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string; id?: string };
      if (!res.ok || !data.id) throw new Error(data.error || "No se pudo publicar el POE.");
      setForm(null);
      setArchivo(null);
      setAbierto(codigo);
      await cargar();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo publicar el POE.");
    } finally {
      setGuardando(false);
    }
  };

  const darDeBaja = async (d: PoeDocumento) => {
    const motivo = window.prompt(
      `Dar de baja ${d.codigo} (versión ${d.version}).\nDeja de regir y su carátula pasa a decir "no vigente". No se borra.\n\nMotivo:`
    );
    if (!motivo?.trim()) return;
    const res = await fetch(`/api/poe/${d.id}/baja`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) window.alert(data.error || "No se pudo dar de baja.");
    await cargar();
  };

  const estado = (d: PoeDocumento) =>
    !d.reemplazado_at
      ? "Vigente"
      : d.reemplazado_por
        ? `Reemplazada el ${formatDateAR(d.reemplazado_at)}`
        : `Dada de baja el ${formatDateAR(d.reemplazado_at)} por ${d.baja_por_nombre}: ${d.baja_motivo}`;

  const fila = ([codigo, versiones]: [string, PoeDocumento[]]) => {
    const ultima = versiones[0];
    const vigente = !ultima.reemplazado_at;
    return (
      <li key={codigo} className="px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 text-sm">
            <p className="font-medium text-slate-900">
              {codigo} · {ultima.titulo}
            </p>
            <p className="text-xs text-slate-500">
              Versión {ultima.version} · rige desde el {fecha(ultima.vigente_desde)} · publicada por {ultima.publicado_por_nombre}
            </p>
            {!vigente && <p className="text-xs text-red-700">{estado(ultima)}</p>}
            {versiones.length > 1 && (
              <button onClick={() => setAbierto(abierto === codigo ? null : codigo)} className="mt-1 text-xs font-medium text-emerald-700">
                {abierto === codigo ? "Ocultar historial" : `Ver historial (${versiones.length} versiones)`}
              </button>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a
              href={`/api/poe/${ultima.id}/archivo`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Ver
            </a>
            {vigente && (
              <Link
                href={`/poe/${ultima.id}/caratula`}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Carátula
              </Link>
            )}
            {canWrite && (
              <button
                onClick={() => nuevaVersion(ultima)}
                className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
              >
                Nueva versión
              </button>
            )}
            {canWrite && vigente && (
              <button
                onClick={() => darDeBaja(ultima)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Dar de baja
              </button>
            )}
          </div>
        </div>
        {abierto === codigo && (
          <ul className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3">
            {versiones.map((v) => (
              <li key={v.id} className="text-xs text-slate-600">
                <b>v{v.version}</b> · rige desde el {fecha(v.vigente_desde)} · {v.publicado_por_nombre},{" "}
                {formatDateTimeAR(v.created_at)}
                {v.motivo && <> · {v.motivo}</>} · <span className={v.reemplazado_at ? "text-slate-400" : "text-emerald-700"}>{estado(v)}</span>{" "}
                · <a href={`/api/poe/${v.id}/archivo`} target="_blank" rel="noreferrer" className="underline">archivo</a>
                <span className="ml-1 font-mono text-[10px] text-slate-400">{v.sha256.slice(0, 12)}…</span>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Procedimientos (POE)</h1>
            <p className="max-w-2xl text-sm text-slate-600">
              Cada versión publicada queda guardada con su archivo, desde cuándo rige y qué cambió. Al publicar una nueva, la
              anterior deja de regir. Imprimí la carátula y abrochala adelante de la copia: su QR dice si esa copia sigue
              vigente.
            </p>
          </div>
          {canWrite && !form && (
            <button
              onClick={() => {
                setArchivo(null);
                setFormError(null);
                setForm({ codigo: "", titulo: "", vigenteDesde: hoyAR(), motivo: "", nuevo: true });
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Nuevo POE
            </button>
          )}
        </div>

        {error && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</div>}

        {form && (
          <form onSubmit={publicar} className="mb-6 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BookOpen className="h-4 w-4 text-slate-500" />
              {form.nuevo ? "Nuevo POE" : `Nueva versión de ${form.codigo}`}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-500">
                Código
                <input
                  className={input}
                  value={form.codigo}
                  disabled={!form.nuevo}
                  placeholder="POES-01"
                  maxLength={30}
                  onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                />
              </label>
              <label className="text-xs text-slate-500">
                Título
                <input
                  className={input}
                  value={form.titulo}
                  maxLength={200}
                  placeholder="Limpieza y desinfección de sala de elaboración"
                  onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                />
              </label>
              <label className="text-xs text-slate-500">
                Rige desde
                <input type="date" className={input} value={form.vigenteDesde} onChange={(e) => setForm({ ...form, vigenteDesde: e.target.value })} />
              </label>
              <label className="text-xs text-slate-500">
                Archivo (PDF o foto, máx. 10 MB)
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className={input}
                  onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
                />
              </label>
              {!form.nuevo && (
                <label className="text-xs text-slate-500 sm:col-span-2">
                  Qué cambió respecto de la versión anterior
                  <input
                    className={input}
                    maxLength={500}
                    value={form.motivo}
                    placeholder="Ej.: cambio de sanitizante a ácido peracético"
                    onChange={(e) => setForm({ ...form, motivo: e.target.value })}
                  />
                </label>
              )}
            </div>
            {formError && <p className="mt-3 text-sm text-red-700">{formError}</p>}
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                disabled={guardando}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
                Publicar
              </button>
              <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700">
                Cancelar
              </button>
            </div>
            {!form.nuevo && (
              <p className="mt-2 text-xs text-slate-500">
                Al publicar, la versión actual deja de regir y su carátula pasa a decir &quot;no vigente&quot;.
              </p>
            )}
          </form>
        )}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
          </div>
        ) : (
          <div className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white">
              <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">
                Vigentes ({vigentes.length})
              </h2>
              {vigentes.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500">Todavía no hay POE publicados.</p>
              ) : (
                <ul className="divide-y divide-slate-100">{vigentes.map(fila)}</ul>
              )}
            </section>
            {dadosDeBaja.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white">
                <button
                  onClick={() => setVerBajas(!verBajas)}
                  className="w-full px-4 py-3 text-left text-sm font-semibold text-slate-600"
                >
                  Dados de baja ({dadosDeBaja.length}) {verBajas ? "▲" : "▼"}
                </button>
                {verBajas && <ul className="divide-y divide-slate-100 border-t border-slate-100">{dadosDeBaja.map(fila)}</ul>}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
