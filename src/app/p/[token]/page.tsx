"use client";
// Portal del proveedor: sin cuenta, con el enlace que le pasó la planta.
// Sube el COA de una entrega antes de que llegue; en la recepción el operario lo elige y no tiene que
// sacarle foto. Lo enviado queda guardado con su SHA-256 y no se puede cambiar ni borrar.
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, FileUp, ShieldAlert, Sparkles } from "lucide-react";
import { comprimirCoa } from "@/lib/comprimir-coa";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import type { SpecParameter } from "@/lib/types";

type Especificacion = { id: string; producto: string; parametros: SpecParameter[] };
type Contexto = {
  planta: string;
  proveedor: string;
  vence: string;
  especificaciones: Especificacion[];
  enviados: { producto: string; lote: string | null; created_at: string }[];
  iaHabilitada: boolean;
};

const input = "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm";

export default function PortalProveedorPage() {
  const { token } = useParams<{ token: string }>();
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [specId, setSpecId] = useState("");
  const [producto, setProducto] = useState("");
  const [lote, setLote] = useState("");
  const [vencimiento, setVencimiento] = useState("");
  const [fechaEntrega, setFechaEntrega] = useState("");
  const [valores, setValores] = useState<string[]>([]);
  const [notas, setNotas] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviadoOk, setEnviadoOk] = useState(false);

  const cargar = async () => {
    const res = await fetch(`/api/proveedores/portal?t=${encodeURIComponent(token)}`, { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      setErrorCarga(data?.error ?? "No se pudo abrir el portal.");
      return;
    }
    setCtx(data as Contexto);
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const spec = ctx?.especificaciones.find((s) => s.id === specId) ?? null;

  const elegir = (id: string) => {
    setSpecId(id);
    const s = ctx?.especificaciones.find((x) => x.id === id);
    setProducto(s?.producto ?? "");
    setValores((s?.parametros ?? []).map(() => ""));
  };

  const leerConIa = async () => {
    if (!archivo) return;
    setLeyendo(true);
    setAviso(null);
    try {
      const fd = new FormData();
      fd.append("t", token);
      if (specId) fd.append("specId", specId);
      if (producto) fd.append("producto", producto);
      const blob = await comprimirCoa(archivo);
      fd.append("archivo", blob, blob.type === "application/pdf" ? "coa.pdf" : "coa.jpg");
      const res = await fetch("/api/coa/leer", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.lectura) throw new Error(data?.error ?? "No se pudo leer el certificado.");
      const l = data.lectura as {
        legible: boolean;
        es_coa: boolean;
        lote: string | null;
        vencimiento: string | null;
        valores: { value: number | null }[];
        advertencias: string[];
      };
      if (!l.legible || !l.es_coa) throw new Error("No parece un certificado legible. Completá los valores a mano.");
      if (l.lote && !lote.trim()) setLote(l.lote);
      if (l.vencimiento && !vencimiento) setVencimiento(l.vencimiento);
      setValores((prev) => prev.map((v, i) => (l.valores[i]?.value != null ? String(l.valores[i].value) : v)));
      setAviso(["Revisá cada valor contra el certificado antes de enviar.", ...l.advertencias].join(" "));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "No se pudo leer el certificado.");
    }
    setLeyendo(false);
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!producto.trim()) return setError("Indicá el producto.");
    if (!archivo) return setError("Adjuntá el certificado (foto o PDF).");
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append("t", token);
      fd.append("producto", producto.trim());
      fd.append("lote", lote.trim());
      fd.append("vencimiento", vencimiento);
      fd.append("fechaEntrega", fechaEntrega);
      fd.append("notas", notas.trim());
      fd.append(
        "valores",
        JSON.stringify(
          (spec?.parametros ?? []).map((p, i) => ({ name: p.name, unit: p.unit, value: valores[i]?.trim() ?? "" }))
        )
      );
      const blob = await comprimirCoa(archivo);
      fd.append("archivo", blob, blob.type === "application/pdf" ? "coa.pdf" : "coa.jpg");
      const res = await fetch("/api/proveedores/portal", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "No se pudo enviar el certificado.");
      setEnviadoOk(true);
      setSpecId("");
      setProducto("");
      setLote("");
      setVencimiento("");
      setFechaEntrega("");
      setValores([]);
      setNotas("");
      setArchivo(null);
      setAviso(null);
      cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo enviar el certificado.");
    }
    setEnviando(false);
  };

  if (errorCarga) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <ShieldAlert className="mb-2 h-6 w-6" />
          {errorCarga}
        </div>
      </main>
    );
  }
  if (!ctx) return <main className="mx-auto max-w-lg px-5 py-10 text-sm text-slate-500">Cargando...</main>;

  return (
    <main className="mx-auto max-w-lg px-5 py-8">
      <p className="text-xs font-bold uppercase tracking-wider text-sky-700">Portal de proveedores · Grapalia</p>
      <h1 className="mt-1 text-xl font-bold text-slate-900">Certificados para {ctx.planta}</h1>
      <p className="mt-1 text-sm text-slate-600">
        Enviá el certificado de análisis (COA) de cada entrega a nombre de {ctx.proveedor}. La planta lo recibe al instante y lo
        controla cuando llega la mercadería. Este enlace vence el {formatDateAR(ctx.vence)}.
      </p>

      {enviadoOk && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> Certificado enviado. Podés mandar otro.
        </p>
      )}

      <form onSubmit={enviar} className="mt-5 space-y-4" onChange={() => setEnviadoOk(false)}>
        {ctx.especificaciones.length > 0 && (
          <div>
            <label className="block text-sm font-semibold text-slate-800">Producto</label>
            <select value={specId} onChange={(e) => elegir(e.target.value)} className={input}>
              <option value="">Otro producto</option>
              {ctx.especificaciones.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.producto}
                </option>
              ))}
            </select>
          </div>
        )}
        {!spec && (
          <div>
            <label className="block text-sm font-semibold text-slate-800">
              {ctx.especificaciones.length > 0 ? "Nombre del producto" : "Producto"}
            </label>
            <input value={producto} onChange={(e) => setProducto(e.target.value)} maxLength={160} className={input} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-800">Lote</label>
            <input value={lote} onChange={(e) => setLote(e.target.value)} maxLength={100} className={input} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-800">Vencimiento</label>
            <input type="date" value={vencimiento} onChange={(e) => setVencimiento(e.target.value)} className={input} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-800">Fecha de entrega prevista</label>
          <input type="date" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} className={input} />
        </div>

        <div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-700">
            <FileUp className="h-4 w-4" />
            {archivo ? `Adjunto: ${archivo.name}` : "Adjuntar el certificado (foto o PDF)"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                setArchivo(e.target.files?.[0] ?? null);
                setAviso(null);
              }}
            />
          </label>
          {archivo && ctx.iaHabilitada && spec && spec.parametros.length > 0 && (
            <button
              type="button"
              onClick={leerConIa}
              disabled={leyendo}
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-sky-300 px-3 py-1.5 text-xs font-semibold text-sky-800 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {leyendo ? "Leyendo el certificado..." : "Completar los valores con IA"}
            </button>
          )}
          {aviso && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{aviso}</p>}
        </div>

        {spec && spec.parametros.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-800">Valores del certificado</p>
            {spec.parametros.map((p, i) => (
              <div key={p.name} className="flex items-center gap-2">
                <span className="w-1/2 text-sm text-slate-700">
                  {p.name}
                  {p.unit ? ` (${p.unit})` : ""}
                </span>
                <input
                  inputMode="decimal"
                  value={valores[i] ?? ""}
                  onChange={(e) => setValores((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
                  className="w-1/2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="block text-sm font-semibold text-slate-800">Notas (opcional)</label>
          <textarea value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={500} rows={2} className={input} />
        </div>

        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button
          type="submit"
          disabled={enviando}
          className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {enviando ? "Enviando..." : "Enviar certificado"}
        </button>
      </form>

      {ctx.enviados.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-slate-800">Últimos enviados</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm text-slate-700">
            {ctx.enviados.map((e, i) => (
              <li key={i} className="py-2">
                {e.producto}
                {e.lote ? ` · lote ${e.lote}` : ""} · {formatDateTimeAR(e.created_at)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
