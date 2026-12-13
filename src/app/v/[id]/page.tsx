"use client";

// Página pública de verificación: la abre un inspector o auditor al escanear el QR del PDF.
import { use, useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";

interface Verificacion {
  kind: "informe_dt" | "carpeta";
  plant: { name: string; location: string | null; rne: string | null; technical_director: string | null } | null;
  periodFrom: string;
  periodTo: string;
  issuedAt: string;
  issuedByName: string;
  recordCount: number;
  contentHash: string;
  intacto: boolean;
}

const KIND_LABEL = { informe_dt: "Informe mensual del Director Técnico", carpeta: "Carpeta de inspección" };

export default function VerificarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Verificacion | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/verificar/${encodeURIComponent(id)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "No se pudo verificar el documento");
        setData(j as Verificacion);
      })
      .catch((e: Error) => setError(e.message));
  }, [id]);

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
      <div className="mb-6 flex items-center gap-2 text-slate-900">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <span className="text-lg font-semibold tracking-tight">Grapalia · Verificación de documento</span>
      </div>

      {!data && !error && <p className="text-sm text-slate-500">Verificando…</p>}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{error}</div>
      )}

      {data && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          {data.intacto ? (
            <div className="mb-4 flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                <strong>Documento auténtico.</strong> Los {data.recordCount} registros que cubre siguen idénticos a
                como estaban al emitirlo.
              </p>
            </div>
          ) : (
            <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                <strong>Los registros no coinciden con los del momento de la emisión.</strong> Pedí al
                establecimiento una copia nueva y avisá al Director Técnico.
              </p>
            </div>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">Documento</dt>
            <dd className="font-medium text-slate-900">{KIND_LABEL[data.kind]}</dd>
            <dt className="text-slate-500">Establecimiento</dt>
            <dd className="text-slate-900">
              {data.plant?.name ?? "—"}
              {data.plant?.location ? ` · ${data.plant.location}` : ""}
            </dd>
            {data.plant?.rne && (
              <>
                <dt className="text-slate-500">Registro</dt>
                <dd className="text-slate-900">{data.plant.rne}</dd>
              </>
            )}
            <dt className="text-slate-500">Período</dt>
            <dd className="text-slate-900">
              {formatDateAR(data.periodFrom)} al {formatDateAR(data.periodTo)}
            </dd>
            <dt className="text-slate-500">Emitido</dt>
            <dd className="text-slate-900">
              {formatDateTimeAR(data.issuedAt)} por {data.issuedByName}
            </dd>
            <dt className="text-slate-500">Huella</dt>
            <dd className="break-all font-mono text-xs text-slate-600">{data.contentHash}</dd>
          </dl>
        </div>
      )}
      <p className="mt-6 text-xs text-slate-500">
        Grapalia guarda cada registro con la hora del servidor y la firma del operario. Ningún registro se puede editar
        ni borrar: las correcciones quedan como enmiendas visibles.
      </p>
    </main>
  );
}
