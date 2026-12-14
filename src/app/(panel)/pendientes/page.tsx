"use client";

// "Qué falta hoy": controles pendientes del período en curso en todas las plantas del usuario.
// Pensado para el DT con varias plantas: de un vistazo ve dónde falta cargar y dónde hay desvíos.
import { conMeta, TIPO_LABEL } from "@/lib/puntos";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";
import { PERIOD_LABEL, estadoPunto, type EstadoPunto } from "@/lib/agenda";
import { desdePeriodos, momentosPorPunto } from "@/lib/pendientes";
import { diaAR } from "@/lib/agenda";
import { formatDateTimeAR } from "@/lib/format";
import type { Capa, Checkpoint, Plant } from "@/lib/types";
import { OtrosPendientes } from "@/components/OtrosPendientes";

interface Fila {
  cp: Checkpoint;
  estado: EstadoPunto;
}

interface PorPlanta {
  plant: Plant;
  filas: Fila[];
  capasAbiertas: number;
  capasVencidas: number;
}

export default function PendientesPage() {
  const router = useRouter();
  const { plants, selectPlant, loading: plantsLoading } = usePlant();
  const [datos, setDatos] = useState<PorPlanta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (plants.length === 0) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const ids = plants.map((p) => p.id);
      const [cpRes, capaRes, momentos] = await Promise.all([
        supabase.from("checkpoints").select("*").in("plant_id", ids).eq("active", true),
        supabase.from("capas").select("id, plant_id, status, due_date").in("plant_id", ids).neq("status", "cerrada"),
        momentosPorPunto(supabase, ids, desdePeriodos()),
      ]);
      if (cpRes.error) throw cpRes.error;
      if (capaRes.error) throw capaRes.error;
      const cps = (cpRes.data ?? []) as Checkpoint[];
      const capas = (capaRes.data ?? []) as Pick<Capa, "id" | "plant_id" | "status" | "due_date">[];
      const hoy = diaAR(new Date());
      const ahora = new Date();
      setDatos(
        plants.map((plant) => ({
          plant,
          filas: cps
            .filter((cp) => cp.plant_id === plant.id && conMeta(cp.control_type) && cp.control_type !== "reception")
            .map((cp) => ({ cp, estado: estadoPunto(cp, momentos.get(cp.id) ?? [], ahora) }))
            .sort((a, b) => b.estado.faltan - a.estado.faltan || a.cp.name.localeCompare(b.cp.name)),
          capasAbiertas: capas.filter((c) => c.plant_id === plant.id).length,
          capasVencidas: capas.filter((c) => c.plant_id === plant.id && c.due_date && c.due_date < hoy).length,
        }))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron leer los pendientes");
    } finally {
      setLoading(false);
    }
  }, [plants]);

  useEffect(() => {
    if (!plantsLoading) cargar();
  }, [cargar, plantsLoading]);

  const totalFaltan = datos.reduce((s, d) => s + d.filas.reduce((x, f) => x + f.estado.faltan, 0), 0);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Qué falta</h1>
            <p className="text-sm text-slate-600">
              {loading
                ? "Revisando tus plantas…"
                : totalFaltan === 0
                ? "Todos los controles del período están cargados."
                : (() => {
                    const puntos = datos.reduce((n, d) => n + d.filas.filter((f) => f.estado.faltan > 0).length, 0);
                    const plantas = datos.filter((d) => d.filas.some((f) => f.estado.faltan > 0)).length;
                    return `Faltan ${totalFaltan} registro${totalFaltan === 1 ? "" : "s"} en ${puntos} punto${puntos === 1 ? "" : "s"} de control${
                      plantas > 1 ? ` (${plantas} plantas)` : ""
                    }.`;
                  })()}
            </p>
          </div>
          <button
            onClick={cargar}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </button>
        </div>

        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        <div className="space-y-4">
          {datos.map(({ plant, filas, capasAbiertas, capasVencidas }) => {
            const faltan = filas.reduce((s, f) => s + f.estado.faltan, 0);
            return (
              <section key={plant.id} className="rounded-xl border border-slate-200 bg-white">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${faltan === 0 && capasVencidas === 0 ? "bg-emerald-500" : capasVencidas > 0 ? "bg-red-500" : "bg-amber-400"}`} />
                    <h2 className="font-semibold text-slate-900">{plant.name}</h2>
                    <span className="text-xs text-slate-500">{plant.location}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span>
                      CAPAs abiertas: <strong>{capasAbiertas}</strong>
                      {capasVencidas > 0 && <span className="ml-1 font-semibold text-red-700">({capasVencidas} vencidas)</span>}
                    </span>
                    <button
                      onClick={() => {
                        selectPlant(plant.slug);
                        router.push("/");
                      }}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      Abrir tablero →
                    </button>
                  </div>
                </header>
                <ul className="divide-y divide-slate-100">
                  {filas.map(({ cp, estado }) => (
                    <li key={cp.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <div className="flex items-center gap-2">
                        {estado.faltan === 0 ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-500" />
                        )}
                        <span className="font-medium text-slate-900">{cp.name}</span>
                        <span className="text-xs text-slate-500">
                          {TIPO_LABEL[cp.control_type]}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-600">
                        <span className={estado.faltan > 0 ? "font-semibold text-amber-800" : ""}>
                          {estado.hechos} de {estado.esperados} {PERIOD_LABEL[estado.freq]}
                          {estado.faltan > 0 ? ` · faltan ${estado.faltan}` : ""}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          {estado.ultimo ? formatDateTimeAR(estado.ultimo) : "sin registros recientes"}
                        </span>
                      </div>
                    </li>
                  ))}
                  {filas.length === 0 && (
                    <li className="px-4 py-3 text-sm text-slate-500">Sin controles programados.</li>
                  )}
                </ul>
                <OtrosPendientes
                  plantId={plant.id}
                  abrir={(href) => {
                    selectPlant(plant.slug);
                    router.push(href);
                  }}
                />
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
