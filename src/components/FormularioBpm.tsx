"use client";

// Formulario del operario para los registros BPM (plagas, agua, calibración, capacitación,
// alérgenos, carnets). Los campos salen de src/lib/bpm.ts; lo no conforme lo decide el servidor.
// Acá solo se avisa antes de guardar, con la misma función que usa el servidor.
import { Plus, Trash2 } from "lucide-react";
import { BPM, evaluarBpm, limitesBpmTexto, type CampoBpm, type TipoBpm } from "@/lib/bpm";

export type ValoresBpm = Record<string, string | boolean | null>;

const input = "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm";

export function FormularioBpm({
  tipo,
  limites,
  valores,
  onChange,
  pins,
  onPins,
  sinPin,
  onSinPin,
  correctiveAction,
  onCorrectiveAction,
}: {
  tipo: TipoBpm;
  limites: { min_temp: number | null; max_temp: number | null };
  valores: ValoresBpm;
  onChange: (v: ValoresBpm) => void;
  pins: string[];
  onPins: (p: string[]) => void;
  sinPin: string;
  onSinPin: (s: string) => void;
  correctiveAction: string;
  onCorrectiveAction: (s: string) => void;
}) {
  const def = BPM[tipo];
  const set = (k: string, v: string | boolean | null) => onChange({ ...valores, [k]: v });

  // Aviso previo: la misma evaluación que hace el servidor, si los datos ya están completos.
  let fallas: string[] = [];
  try {
    fallas = evaluarBpm(tipo, valores, limites).fallas;
  } catch {
    fallas = [];
  }

  return (
    <div className="space-y-4">
      {def.limites && (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {def.limites.etiqueta}: {limitesBpmTexto(tipo, limites.min_temp, limites.max_temp)}
        </p>
      )}
      {def.nota && <p className="text-xs text-slate-500">{def.nota}</p>}

      {def.campos.map((c) => (
        <CampoBpmInput key={c.key} campo={c} valor={valores[c.key] ?? null} onChange={(v) => set(c.key, v)} />
      ))}

      {def.firmas && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="text-sm font-semibold text-slate-800">Asistentes *</p>
          <p className="text-xs text-slate-500">
            Cada asistente con PIN firma escribiendo el suyo. Los que no tienen PIN van abajo, uno por línea.
          </p>
          {pins.map((p, i) => (
            <div key={i} className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                placeholder={`PIN del asistente ${i + 1}`}
                value={p}
                onChange={(e) => onPins(pins.map((x, j) => (j === i ? e.target.value.replace(/[^0-9]/g, "") : x)))}
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-center tracking-[0.4em]"
              />
              <button
                type="button"
                onClick={() => onPins(pins.filter((_, j) => j !== i))}
                className="px-2 text-slate-400 hover:text-red-600"
                aria-label="Quitar asistente"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => onPins([...pins, ""])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" /> Agregar asistente con PIN
          </button>
          <textarea
            rows={3}
            placeholder="Asistentes sin PIN (nombre y apellido, uno por línea)"
            value={sinPin}
            onChange={(e) => onSinPin(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      {fallas.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs text-amber-900">
            No conforme: {fallas.join("; ")}.{def.abreCapa ? " Se abrirá un desvío para que el DT lo revise." : ""}
          </p>
          {def.abreCapa && (
            <input
              type="text"
              placeholder="Acción inmediata (opcional)"
              value={correctiveAction}
              onChange={(e) => onCorrectiveAction(e.target.value)}
              className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
            />
          )}
        </div>
      )}
    </div>
  );
}

function CampoBpmInput({
  campo: c,
  valor,
  onChange,
}: {
  campo: CampoBpm;
  valor: string | boolean | null;
  onChange: (v: string | boolean | null) => void;
}) {
  const label = `${c.label}${c.unidad ? ` (${c.unidad})` : ""}${c.requerido ? " *" : ""}`;
  if (c.tipo === "sino") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2">
        <span className="text-sm text-slate-800">{label}</span>
        <div className="flex shrink-0 gap-1">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              onClick={() => onChange(v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                valor === v ? (v === (c.okSi ?? true) ? "bg-emerald-600 text-white" : "bg-red-600 text-white") : "bg-slate-100 text-slate-700"
              }`}
            >
              {v ? "Sí" : "No"}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const valorTexto = typeof valor === "string" ? valor : "";
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-800">{label}</label>
      {c.tipo === "opciones" ? (
        <select
          required={c.requerido}
          value={valorTexto}
          onChange={(e) => onChange(e.target.value || null)}
          className={`${input} bg-white`}
        >
          <option value="">Elegí…</option>
          {c.opciones?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : c.tipo === "largo" ? (
        <textarea rows={3} value={valorTexto} onChange={(e) => onChange(e.target.value)} className={input} />
      ) : (
        <input
          type={c.tipo === "fecha" ? "date" : "text"}
          inputMode={c.tipo === "numero" ? "decimal" : undefined}
          required={c.requerido}
          value={valorTexto}
          onChange={(e) => onChange(e.target.value)}
          className={input}
        />
      )}
      {c.ayuda && <p className="mt-1 text-xs text-slate-500">{c.ayuda}</p>}
    </div>
  );
}
