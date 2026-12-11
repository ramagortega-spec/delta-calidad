"use client";

// Lista de primeros pasos para una planta recién creada. Se muestra a DT y dueño hasta que
// completan todo o la ocultan. Lo que no se puede medir en la base (revisar Ajustes, imprimir
// los QR) se marca como hecho al abrir esa sección desde acá; queda guardado en este navegador.
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, X } from "lucide-react";

interface Props {
  plantId: string;
  hayPuntos: boolean;
  hayRegistros: boolean;
}

const clave = (plantId: string) => `delta.primeros-pasos.${plantId}`;

export function PrimerosPasos({ plantId, hayPuntos, hayRegistros }: Props) {
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const [operarios, setOperarios] = useState<number | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    try {
      setMarcas(JSON.parse(localStorage.getItem(clave(plantId)) ?? "{}"));
    } catch {
      setMarcas({});
    }
    setListo(true);
    fetch(`/api/configuracion/operarios?plantId=${plantId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { operarios?: { active: boolean }[] } | null) =>
        setOperarios(d?.operarios ? d.operarios.filter((o) => o.active).length : null)
      )
      .catch(() => setOperarios(null));
  }, [plantId]);

  const marcar = (k: string) => {
    const nuevas = { ...marcas, [k]: true };
    setMarcas(nuevas);
    localStorage.setItem(clave(plantId), JSON.stringify(nuevas));
  };

  const pasos = [
    {
      id: "ajustes",
      hecho: hayPuntos && Boolean(marcas.ajustes),
      titulo: "Revisá los puntos de control",
      texto: "Ajustá los límites de temperatura, las frecuencias y los ítems de limpieza a tu planta.",
      href: "/configuracion",
      accion: "Ir a Ajustes",
    },
    {
      id: "operarios",
      hecho: (operarios ?? 0) > 0,
      titulo: "Cargá a los operarios",
      texto: "Cada uno firma sus registros con un PIN propio. No necesitan usuario.",
      href: "/configuracion",
      accion: "Cargar operarios",
    },
    {
      id: "qr",
      hecho: Boolean(marcas.qr),
      titulo: "Imprimí y pegá los carteles QR",
      texto: "Un cartel por equipo o sector, a la vista de quien hace el control.",
      href: "/qr",
      accion: "Ver carteles",
    },
    {
      id: "registro",
      hecho: hayRegistros,
      titulo: "Hacé el primer registro",
      texto: "Escaneá un cartel con el celular, cargá el control y firmá con el PIN.",
      href: "/qr",
      accion: "Ver carteles",
    },
  ];
  const hechos = pasos.filter((p) => p.hecho).length;

  if (!listo || marcas.oculto || hechos === pasos.length) return null;

  return (
    <section aria-labelledby="primeros-pasos" className="mb-6 rounded-xl border border-emerald-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="primeros-pasos" className="text-base font-semibold text-slate-900">
            Primeros pasos
          </h2>
          <p className="text-sm text-slate-600">
            {hechos} de {pasos.length} listos. Con esto tu planta queda cargando registros.
          </p>
        </div>
        <button
          onClick={() => marcar("oculto")}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label="Ocultar primeros pasos"
          title="Ocultar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-1.5 rounded-full bg-emerald-500 transition-all" style={{ width: `${(hechos / pasos.length) * 100}%` }} />
      </div>
      <ol className="mt-4 grid gap-3 md:grid-cols-2">
        {pasos.map((p) => (
          <li key={p.id} className="flex gap-3 rounded-lg border border-slate-100 p-3">
            {p.hecho ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label="Hecho" />
            ) : (
              <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" aria-label="Pendiente" />
            )}
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${p.hecho ? "text-slate-500 line-through" : "text-slate-900"}`}>{p.titulo}</p>
              {!p.hecho && (
                <>
                  <p className="text-xs text-slate-600">{p.texto}</p>
                  <Link
                    href={p.href}
                    onClick={() => (p.id === "ajustes" || p.id === "qr") && marcar(p.id)}
                    className="mt-1 inline-block text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    {p.accion} →
                  </Link>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
