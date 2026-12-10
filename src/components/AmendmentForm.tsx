"use client";

// Formulario de enmienda del DT. No edita el registro: crea uno nuevo que lo corrige,
// con motivo obligatorio y firma del usuario logueado.
import { useState } from "react";
import type { PoesLog, TemperatureLog } from "@/lib/types";

type Props =
  | { kind: "temperature"; original: TemperatureLog; current: TemperatureLog; onDone: (a: TemperatureLog) => void; onCancel: () => void }
  | { kind: "poes"; original: PoesLog; current: PoesLog; onDone: (a: PoesLog) => void; onCancel: () => void };

export function AmendmentForm(props: Props) {
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [temp, setTemp] = useState(
    props.kind === "temperature" ? String(props.current.recorded_temp) : ""
  );
  const [corrective, setCorrective] = useState(
    props.kind === "temperature" ? props.current.corrective_action ?? "" : ""
  );
  const [checked, setChecked] = useState<boolean[]>(
    props.kind === "poes" ? props.current.items_checked.map((i) => i.ok) : []
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedTemp = Number(temp.replace(",", "."));
  const outOfRange =
    props.kind === "temperature" &&
    temp !== "" &&
    Number.isFinite(parsedTemp) &&
    ((props.original.min_allowed !== null && parsedTemp < props.original.min_allowed) ||
      (props.original.max_allowed !== null && parsedTemp > props.original.max_allowed));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/enmiendas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: props.kind,
        originalId: props.original.id,
        reason,
        notes,
        recordedTemp: props.kind === "temperature" ? parsedTemp : undefined,
        correctiveAction: corrective,
        checked,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(json.error ?? "No se pudo guardar la enmienda.");
      return;
    }
    if (props.kind === "temperature") props.onDone(json.amendment as TemperatureLog);
    else props.onDone(json.amendment as PoesLog);
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <p className="text-xs text-amber-900">
        El registro original queda guardado tal cual. La enmienda se agrega con tu firma, fecha y
        motivo, y aparece en el PDF de auditoría.
      </p>

      {props.kind === "temperature" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">
              Lectura correcta (°C) · rango {props.original.min_allowed} a {props.original.max_allowed}
            </span>
            <input
              inputMode="decimal"
              required
              value={temp}
              onChange={(e) => setTemp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </label>
          {outOfRange && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-red-700">Acción correctiva</span>
              <input
                required
                value={corrective}
                onChange={(e) => setCorrective(e.target.value)}
                className="w-full rounded-lg border border-red-300 bg-white px-3 py-2"
              />
            </label>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {props.original.items_checked.map((it, i) => (
            <label key={i} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={checked[i] ?? false}
                onChange={(e) =>
                  setChecked((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))
                }
              />
              <span className="text-slate-800">{it.item}</span>
            </label>
          ))}
        </div>
      )}

      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-700">Motivo de la enmienda *</span>
        <input
          required
          minLength={5}
          maxLength={500}
          placeholder="Ej.: el operario tipeó 41 en lugar de 4,1"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-700">Notas (opcional)</span>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
      </label>

      {error && <p className="text-xs font-medium text-red-700">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
        >
          {saving ? "Guardando..." : "Guardar enmienda"}
        </button>
        <button
          type="button"
          onClick={props.onCancel}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
