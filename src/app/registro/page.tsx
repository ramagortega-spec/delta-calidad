// Alta de prueba gratis. La página solo existe si PRUEBA_GRATIS_HABILITADA=true.
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { pruebaDias, pruebaGratisHabilitada } from "@/lib/flags";
import { RUBROS } from "@/lib/plantillas";
import { FormularioRegistro } from "./FormularioRegistro";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Probá Delta gratis" };

export default function RegistroPage() {
  const habilitada = pruebaGratisHabilitada();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-lg font-semibold text-slate-900">Delta</p>
            <p className="text-xs text-slate-500">Registros de calidad con QR para plantas de alimentos</p>
          </div>
        </div>
        {habilitada ? (
          <>
            <h1 className="text-base font-semibold text-slate-900">Probá Delta gratis {pruebaDias()} días</h1>
            <p className="mt-1 mb-4 text-sm text-slate-600">
              Creamos tu planta con los puntos de control típicos de tu rubro. Después los ajustás vos.
              No pedimos tarjeta.
            </p>
            <FormularioRegistro rubros={RUBROS} />
          </>
        ) : (
          <p className="text-sm text-slate-600">
            El alta desde la web todavía no está abierta. Si querés probar Delta, escribinos y te damos de alta.
          </p>
        )}
        <p className="mt-6 text-xs text-slate-500">
          ¿Ya tenés usuario?{" "}
          <Link href="/login" className="font-medium text-emerald-700 hover:underline">
            Ingresá
          </Link>
        </p>
      </div>
    </div>
  );
}
