"use client";

// Carátula imprimible de una versión de un POE: va abrochada adelante de la copia impresa.
// Su QR abre /vp/<token>, que dice a cualquiera si esa copia sigue vigente.
import { use, useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, Printer } from "lucide-react";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { formatDateTimeAR } from "@/lib/format";
import { POE_COLUMNAS, type PoeDocumento } from "@/lib/poe";

const fecha = (dia: string) => dia.split("-").reverse().join("/");

export default function CaratulaPoePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { plant } = usePlant();
  const [doc, setDoc] = useState<PoeDocumento | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("poe_documentos")
      .select(POE_COLUMNAS)
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (e || !data) setError("No se encontró esta versión del POE.");
        else setDoc(data as unknown as PoeDocumento);
      });
  }, [id]);

  const url = doc?.token && typeof window !== "undefined" ? `${window.location.origin}/vp/${doc.token}` : null;
  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <div className="no-print mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
        <Link href="/poe" className="inline-flex items-center gap-1 text-sm text-slate-600">
          <ArrowLeft className="h-4 w-4" /> Volver a POE
        </Link>
        <button
          onClick={() => window.print()}
          disabled={!doc}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          <Printer className="h-4 w-4" /> Imprimir carátula
        </button>
      </div>
      {error && <p className="mx-auto max-w-3xl px-4 text-sm text-red-700">{error}</p>}
      {doc && (
        <article className="mx-auto max-w-3xl bg-white p-10 shadow-sm print:shadow-none">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Procedimiento operativo estandarizado · {plant?.name}
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">{doc.codigo}</h1>
          <p className="mt-1 text-xl text-slate-800">{doc.titulo}</p>

          <table className="mt-8 w-full text-left text-sm">
            <tbody className="divide-y divide-slate-200">
              <tr>
                <th className="w-48 py-2 font-medium text-slate-500">Versión</th>
                <td className="py-2 text-lg font-bold text-slate-900">{doc.version}</td>
              </tr>
              <tr>
                <th className="py-2 font-medium text-slate-500">Rige desde</th>
                <td className="py-2">{fecha(doc.vigente_desde)}</td>
              </tr>
              {doc.motivo && (
                <tr>
                  <th className="py-2 font-medium text-slate-500">Cambios respecto de la anterior</th>
                  <td className="py-2">{doc.motivo}</td>
                </tr>
              )}
              <tr>
                <th className="py-2 font-medium text-slate-500">Publicado por</th>
                <td className="py-2">
                  {doc.publicado_por_nombre} · {formatDateTimeAR(doc.created_at)}
                </td>
              </tr>
              <tr>
                <th className="py-2 font-medium text-slate-500">Huella del archivo</th>
                <td className="break-all py-2 font-mono text-[11px] text-slate-500">SHA-256 {doc.sha256}</td>
              </tr>
            </tbody>
          </table>

          <section className="mt-10 flex items-center gap-6 rounded-xl border-2 border-slate-900 p-6">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR de vigencia" className="h-40 w-40 shrink-0" />
            ) : (
              <div className="h-40 w-40 shrink-0 bg-slate-100" />
            )}
            <div className="text-sm text-slate-700">
              <p className="text-base font-bold text-slate-900">¿Esta copia está vigente?</p>
              <p className="mt-1">
                Escaneá el código con el celular. Si dice <b>versión no vigente</b>, retirá esta copia y pedí la
                actualizada al responsable de calidad.
              </p>
              {url && <p className="mt-2 break-all font-mono text-[10px] text-slate-500">{url}</p>}
            </div>
          </section>
          {doc.reemplazado_at && (
            <p className="no-print mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              Esta versión ya no está vigente. Imprimí la carátula de la versión que rige.
            </p>
          )}
        </article>
      )}
    </div>
  );
}
