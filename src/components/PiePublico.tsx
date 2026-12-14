import Link from "next/link";
import { Marca } from "@/components/Marca";
import type { Contacto } from "@/lib/contacto";
import { pruebaGratisHabilitada } from "@/lib/flags";

/** Pie de las páginas públicas: enlaces legales y contacto (si está configurado). */
export function PiePublico({ contacto }: { contacto: Contacto }) {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="max-w-xs">
          <Marca bajada="Calidad alimentaria sin papel" />
          <p className="mt-3 text-xs text-slate-500">Hecho en Argentina para plantas de alimentos y sus Directores Técnicos.</p>
        </div>
        <nav aria-label="Enlaces" className="grid grid-cols-2 gap-x-10 gap-y-2">
          <Link href="/registro" className="hover:text-slate-900">{pruebaGratisHabilitada() ? "Prueba gratis" : "Sumá tu planta"}</Link>
          <Link href="/login" className="hover:text-slate-900">Ingresar</Link>
          <Link href="/terminos" className="hover:text-slate-900">Términos</Link>
          <Link href="/privacidad" className="hover:text-slate-900">Privacidad</Link>
          {contacto.email && (
            <a href={`mailto:${contacto.email}`} className="col-span-2 hover:text-slate-900">
              {contacto.email}
            </a>
          )}
          {contacto.whatsapp && (
            <a href={`https://wa.me/${contacto.whatsapp}`} className="col-span-2 hover:text-slate-900" rel="noopener noreferrer" target="_blank">
              WhatsApp
            </a>
          )}
        </nav>
      </div>
      <p className="border-t border-slate-100 py-4 text-center text-xs text-slate-400">© {new Date().getFullYear()} Grapalia</p>
    </footer>
  );
}
