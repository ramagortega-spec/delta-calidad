import Link from "next/link";
import { Marca } from "@/components/Marca";
import { PiePublico } from "@/components/PiePublico";
import { contacto } from "@/lib/contacto";
import { LEGAL_FECHA } from "@/lib/legal";

/** Marco común de Términos y Privacidad. */
export function PaginaLegal({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const c = contacto();
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Marca />
          <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
            Ingresar
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">{titulo}</h1>
        <p className="mt-2 text-sm text-slate-500">Última actualización: {LEGAL_FECHA}</p>
        <div className="legal mt-8 space-y-4 text-[15px] leading-relaxed text-slate-700">{children}</div>
        {(c.email || c.whatsapp) && (
          <p className="mt-10 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            Consultas: {c.email && <a className="font-medium text-emerald-700 hover:underline" href={`mailto:${c.email}`}>{c.email}</a>}
            {c.email && c.whatsapp && " · "}
            {c.whatsapp && (
              <a className="font-medium text-emerald-700 hover:underline" href={`https://wa.me/${c.whatsapp}`} rel="noopener noreferrer" target="_blank">
                WhatsApp
              </a>
            )}
          </p>
        )}
      </main>
      <PiePublico contacto={c} />
    </div>
  );
}
