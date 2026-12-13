// Vigencia pública de un POE: la abre quien escanea el QR de la carátula impresa. Dice si esa
// versión es la vigente y, si no, cuál rige. No muestra el contenido del procedimiento.
import type { Metadata } from "next";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Delta · Vigencia del procedimiento",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

interface Doc {
  id: string;
  plant_id: string;
  codigo: string;
  titulo: string;
  version: number;
  vigente_desde: string;
  created_at: string;
  reemplazado_at: string | null;
  reemplazado_por: string | null;
  baja_motivo: string | null;
}

const fecha = (dia: string) => dia.split("-").reverse().join("/");

export default async function VigenciaPoePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = getSupabaseAdmin();
  const doc = /^[0-9a-f]{32}$/.test(token)
    ? ((
        await db
          .from("poe_documentos")
          .select("id, plant_id, codigo, titulo, version, vigente_desde, created_at, reemplazado_at, reemplazado_por, baja_motivo")
          .eq("token", token)
          .maybeSingle()
      ).data as Doc | null)
    : null;

  if (!doc) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <ShieldAlert className="mb-2 h-6 w-6" />
          Este código no corresponde a ningún procedimiento registrado en Delta.
        </div>
      </main>
    );
  }

  const [{ data: plant }, { data: vigente }] = await Promise.all([
    db.from("plants").select("name").eq("id", doc.plant_id).single(),
    doc.reemplazado_at
      ? db
          .from("poe_documentos")
          .select("version, titulo, vigente_desde")
          .eq("plant_id", doc.plant_id)
          .eq("codigo", doc.codigo)
          .is("reemplazado_at", null)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const actual = vigente as { version: number; titulo: string; vigente_desde: string } | null;
  const esVigente = !doc.reemplazado_at;

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
      <div className="mb-6 flex items-center gap-2 text-slate-900">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
          <ShieldCheck className="h-4 w-4" />
        </span>
        <span className="text-sm font-semibold">Delta · Vigencia del procedimiento</span>
      </div>
      <div
        className={`rounded-2xl border p-5 ${esVigente ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}
      >
        <p className={`text-xs font-bold uppercase tracking-wider ${esVigente ? "text-emerald-700" : "text-red-700"}`}>
          {esVigente ? "Versión vigente" : "Versión no vigente"}
        </p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">
          {doc.codigo} · {doc.titulo}
        </h1>
        <p className="mt-1 text-sm text-slate-700">
          {plant?.name ?? "Establecimiento"} · Versión {doc.version}, rige desde el {fecha(doc.vigente_desde)}
        </p>
        {!esVigente && (
          <p className="mt-3 text-sm text-red-800">
            {doc.reemplazado_por && actual
              ? `Fue reemplazada el ${formatDateAR(doc.reemplazado_at!)}. Rige la versión ${actual.version}, desde el ${fecha(actual.vigente_desde)}: pedí la copia actualizada al responsable de calidad.`
              : doc.reemplazado_por
                ? `Fue reemplazada el ${formatDateAR(doc.reemplazado_at!)} por una versión posterior.`
                : `Se dio de baja el ${formatDateAR(doc.reemplazado_at!)}${doc.baja_motivo ? `: ${doc.baja_motivo}` : ""}. Este procedimiento ya no se usa.`}
          </p>
        )}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Consultado el {formatDateTimeAR(new Date().toISOString())}. Esta página solo dice si la copia impresa está vigente; el
        contenido del procedimiento lo tiene la planta.
      </p>
    </main>
  );
}
