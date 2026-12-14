import Link from "next/link";
import { ShieldCheck } from "lucide-react";

/** Logo de Delta con su bajada. Enlaza al inicio salvo que se pida lo contrario. */
export function Marca({ bajada, href = "/", grande = false }: { bajada?: string; href?: string | null; grande?: boolean }) {
  const contenido = (
    <span className="flex items-center gap-2">
      <span
        className={`flex items-center justify-center rounded-lg bg-emerald-600 text-white ${grande ? "h-10 w-10" : "h-9 w-9"}`}
        aria-hidden="true"
      >
        <ShieldCheck className={grande ? "h-6 w-6" : "h-5 w-5"} />
      </span>
      <span>
        <span className={`block font-semibold text-slate-900 ${grande ? "text-xl" : "text-lg"}`}>Grapalia</span>
        {bajada && <span className="block text-xs text-slate-500">{bajada}</span>}
      </span>
    </span>
  );
  return href ? (
    <Link href={href} className="inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
      {contenido}
    </Link>
  ) : (
    contenido
  );
}
