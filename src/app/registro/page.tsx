// Alta de prueba gratis. La página solo existe si PRUEBA_GRATIS_HABILITADA=true.
import type { Metadata } from "next";
import Link from "next/link";
import { Marca } from "@/components/Marca";
import { contacto } from "@/lib/contacto";
import { pruebaDias, pruebaGratisHabilitada } from "@/lib/flags";
import { RUBROS } from "@/lib/plantillas";
import { FormularioRegistro } from "./FormularioRegistro";

export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata {
  return { title: pruebaGratisHabilitada() ? "Prueba gratis" : "Sumá tu planta" };
}

export default function RegistroPage() {
  const habilitada = pruebaGratisHabilitada();
  const c = contacto();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5">
          <Marca bajada="Registros de calidad con QR para plantas de alimentos" />
        </div>
        {habilitada ? (
          <>
            <h1 className="text-lg font-semibold text-slate-900">Probá Grapalia gratis {pruebaDias()} días</h1>
            <p className="mt-1 mb-4 text-sm text-slate-600">
              Creamos tu planta con los puntos de control típicos de tu rubro. Después los ajustás vos.
              No pedimos tarjeta.
            </p>
            <FormularioRegistro rubros={RUBROS} />
          </>
        ) : (
          <div className="space-y-3 text-sm text-slate-600">
            <h1 className="text-lg font-semibold text-slate-900">Estamos sumando plantas de a poco</h1>
            <p>
              Por ahora damos de alta cada planta a pedido. El DT la configura y lo acompañamos por videollamada. La
              configuración a distancia está incluida en el abono, sin costo de instalación.
            </p>
            {c.href ? (
              <a
                href={c.href}
                rel="noopener noreferrer"
                target="_blank"
                className="inline-flex w-full items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                {c.whatsapp ? "Escribinos por WhatsApp" : "Escribinos por correo"}
              </a>
            ) : (
              <p>Pronto vas a poder crear tu planta desde acá.</p>
            )}
          </div>
        )}
        <p className="mt-6 text-sm text-slate-600">
          ¿Ya tenés usuario?{" "}
          <Link href="/login" className="font-medium text-emerald-700 hover:underline">
            Ingresá
          </Link>
        </p>
      </div>
    </div>
  );
}
