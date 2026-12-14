"use client";

// Tablero: registros que esperan en los teléfonos de los operarios (guardados sin señal o
// rechazados, por ejemplo por un PIN equivocado). Es lo último que cada teléfono informó: un
// teléfono que sigue sin señal no puede avisar, por eso se muestra cuándo informó.
import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatDateTimeAR } from "@/lib/format";

interface Fila {
  dispositivo: string;
  pendientes: number;
  rechazados: number;
  mas_viejo: string | null;
  ultimo_punto: string | null;
  updated_at: string;
}

const HORA = 60 * 60 * 1000;

export function ColasTelefonos({ plantId }: { plantId: string }) {
  const [filas, setFilas] = useState<Fila[]>([]);

  useEffect(() => {
    let vivo = true;
    const desde = new Date(Date.now() - 14 * 24 * HORA).toISOString();
    Promise.resolve(
      supabase
        .from("colas_telefonos")
        .select("dispositivo, pendientes, rechazados, mas_viejo, ultimo_punto, updated_at")
        .eq("plant_id", plantId)
        .gte("updated_at", desde)
        .order("updated_at", { ascending: false })
        .limit(20)
    ).then(
      // Sin la migración 20261220 la tabla no existe: no se muestra nada.
      ({ data, error }) => vivo && setFilas(error ? [] : ((data ?? []) as Fila[])),
      () => vivo && setFilas([])
    );
    return () => {
      vivo = false;
    };
  }, [plantId]);

  const conAlgo = filas.filter((f) => f.pendientes + f.rechazados > 0);
  if (conAlgo.length === 0) return null;
  const pendientes = conAlgo.reduce((s, f) => s + f.pendientes, 0);
  const rechazados = conAlgo.reduce((s, f) => s + f.rechazados, 0);
  const viejo = conAlgo.some((f) => f.mas_viejo && Date.now() - Date.parse(f.mas_viejo) > 48 * HORA);

  return (
    <section className={`mb-6 rounded-xl border p-4 text-sm ${viejo || rechazados ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        <Smartphone className="h-4 w-4 text-slate-500" />
        {pendientes + rechazados} {pendientes + rechazados === 1 ? "registro espera" : "registros esperan"} en{" "}
        {conAlgo.length} {conAlgo.length === 1 ? "teléfono" : "teléfonos"}
      </h2>
      <ul className="mt-2 space-y-1 text-xs text-slate-700">
        {conAlgo.map((f) => (
          <li key={f.dispositivo}>
            Teléfono que abrió por última vez {f.ultimo_punto ? `"${f.ultimo_punto}"` : "un cartel"}:{" "}
            {f.pendientes > 0 && `${f.pendientes} sin subir`}
            {f.pendientes > 0 && f.rechazados > 0 && ", "}
            {f.rechazados > 0 && `${f.rechazados} rechazado${f.rechazados === 1 ? "" : "s"} (falta el PIN o hay que cargarlo de nuevo)`}
            {f.mas_viejo && ` · el más viejo es del ${formatDateTimeAR(f.mas_viejo)}`}
            <span className="text-slate-500"> · informó el {formatDateTimeAR(f.updated_at)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-600">
        Para subirlos, el operario abre cualquier cartel de Grapalia en ese teléfono con señal. Los registros con más de 72
        horas en el teléfono ya no se aceptan.
      </p>
    </section>
  );
}
