// Tabla de registros BPM (plagas, agua, calibración, capacitación, alérgenos, carnets).
// La usan el tablero, la carpeta de auditoría y el link del inspector.
import type { ReactNode } from "react";
import { BPM } from "@/lib/bpm";
import { estaAnulado, type Correccion } from "@/lib/correcciones";
import { ListaCorrecciones } from "@/components/CorreccionForm";
import { formatDateTimeAR } from "@/lib/format";
import type { BpmLog, Checkpoint } from "@/lib/types";

export function TablaBpm({
  logs,
  puntos,
  vacio = "Sin registros BPM en este período.",
  detalle = false,
  correcciones,
  accion,
}: {
  logs: BpmLog[];
  puntos: Map<string, Pick<Checkpoint, "name">>;
  vacio?: string;
  /** Muestra todos los campos de cada registro (carpeta e inspector). */
  detalle?: boolean;
  /** Correcciones de cada registro (id → lista), si las hay. */
  correcciones?: Map<string, Correccion[]>;
  /** Botón o formulario extra debajo de cada registro (tablero: "Corregir"). */
  accion?: (l: BpmLog) => ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <th className="py-2 pr-4">Fecha / Hora</th>
            <th className="py-2 pr-4">Registro</th>
            <th className="py-2 pr-4">Detalle</th>
            <th className="py-2 pr-4">Resultado</th>
            <th className="py-2">Firmó</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {logs.map((l) => {
            const def = BPM[l.control_type];
            const cs = correcciones?.get(l.id);
            const anulado = estaAnulado(cs);
            return (
              <tr key={l.id} className={`align-top ${anulado ? "bg-slate-50 text-slate-500" : ""}`}>
                <td className="whitespace-nowrap py-2.5 pr-4 text-slate-600">{formatDateTimeAR(l.recorded_at)}</td>
                <td className="py-2.5 pr-4">
                  <span className="font-medium text-slate-900">{def?.nombre ?? l.control_type}</span>
                  <span className="block text-xs text-slate-500">{puntos.get(l.checkpoint_id)?.name ?? ""}</span>
                </td>
                <td className="py-2.5 pr-4 text-xs text-slate-700">
                  {l.resumen}
                  {detalle && def && (
                    <span className="mt-1 block text-slate-500">
                      {def.campos
                        .filter((c) => l.data?.[c.key] !== null && l.data?.[c.key] !== undefined && l.data?.[c.key] !== "")
                        .map((c) => {
                          const v = l.data[c.key];
                          const t = typeof v === "boolean" ? (v ? "Sí" : "No") : `${v}${c.unidad ? ` ${c.unidad}` : ""}`;
                          return `${c.label.replace(/^¿|\?$/g, "")}: ${t}`;
                        })
                        .join(" · ")}
                    </span>
                  )}
                  {l.firmas?.length > 0 && (
                    <span className="mt-1 block text-slate-500">
                      Asistentes ({l.firmas.length}):{" "}
                      {l.firmas.map((f) => `${f.name}${f.operator_id ? " (firmó con PIN)" : ""}`).join(", ")}
                    </span>
                  )}
                  {l.notes && <span className="mt-1 block text-slate-500">Obs.: {l.notes}</span>}
                  <ListaCorrecciones lista={cs} />
                  {accion?.(l)}
                </td>
                <td className="py-2.5 pr-4 text-xs">
                  {anulado ? (
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 font-semibold text-slate-700">Anulado</span>
                  ) : l.conforme ? (
                    <span className="text-emerald-700">Conforme</span>
                  ) : (
                    <span className="font-medium text-red-700">No conforme: {l.fallas.join("; ")}</span>
                  )}
                </td>
                <td className="py-2.5 text-slate-700">{l.operator_name}</td>
              </tr>
            );
          })}
          {logs.length === 0 && (
            <tr>
              <td colSpan={5} className="py-6 text-center text-sm text-slate-400">
                {vacio}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
