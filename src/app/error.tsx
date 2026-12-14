"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Marca } from "@/components/Marca";

// Pantalla para errores inesperados. No muestra el detalle técnico: queda en la consola y en
// los registros de Vercel. El código (digest) sirve para buscarlo.
export default function ErrorPagina({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="flex justify-center">
          <Marca href={null} />
        </div>
        <h1 className="mt-6 text-xl font-semibold text-slate-900">Algo salió mal</h1>
        <p className="mt-2 text-sm text-slate-600">
          No se perdió nada de lo ya guardado. Probá de nuevo; si sigue pasando, avisá a quien administra Grapalia en tu planta.
        </p>
        {error.digest && <p className="mt-3 font-mono text-xs text-slate-400">Código: {error.digest}</p>}
        <div className="mt-6 flex justify-center gap-2">
          <button
            onClick={reset}
            className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Probar de nuevo
          </button>
          <Link href="/" className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
