import { LogoPalabra } from "@/components/Logo";
import Link from "next/link";

/** Logo de Grapalia con su bajada. Enlaza al inicio salvo que se pida lo contrario. */
export function Marca({ bajada, href = "/", grande = false }: { bajada?: string; href?: string | null; grande?: boolean }) {
  const contenido = (
    <span className="flex items-center gap-2">
      <span>
        <LogoPalabra className={`block w-auto text-slate-900 ${grande ? "h-9" : "h-7"}`} />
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
