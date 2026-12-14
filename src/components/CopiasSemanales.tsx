"use client";

// Ajustes > Exportar: copias semanales automáticas guardadas por Delta (si están encendidas).
import { useEffect, useState } from "react";

interface Respaldo {
  nombre: string;
  fecha: string;
  bytes: number | null;
}

export function CopiasSemanales({ plantId }: { plantId: string }) {
  const [datos, setDatos] = useState<{ habilitado: boolean; respaldos: Respaldo[] } | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/respaldos?plantId=${plantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => vivo && setDatos(j))
      .catch(() => vivo && setDatos(null));
    return () => {
      vivo = false;
    };
  }, [plantId]);

  if (!datos) return null;
  if (!datos.habilitado && datos.respaldos.length === 0) return null;
  return (
    <div className="mt-4 border-t border-slate-100 pt-3 text-sm">
      <p className="font-medium text-slate-800">Copias semanales automáticas</p>
      {datos.respaldos.length === 0 ? (
        <p className="mt-1 text-xs text-slate-500">
          Grapalia guarda una copia completa cada domingo. Todavía no hay ninguna.
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-slate-500">Grapalia guarda una copia completa cada domingo y conserva las últimas 12.</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {datos.respaldos.map((r) => (
              <li key={r.nombre}>
                <a
                  href={`/api/respaldos?plantId=${plantId}&archivo=${encodeURIComponent(r.nombre)}`}
                  className="inline-block rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  {r.fecha.split("-").reverse().join("/")}
                  {r.bytes ? ` · ${Math.max(1, Math.round(r.bytes / 1024))} KB` : ""}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
