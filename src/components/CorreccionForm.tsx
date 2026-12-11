"use client";

// Corrección de una recepción o de un registro BPM. No edita el registro: guarda aparte qué dato
// cambia (o que se anula), con motivo obligatorio y la firma del usuario logueado.
import { useState } from "react";
import { cambiosTexto, type Correccion } from "@/lib/correcciones";
import { formatDateTimeAR } from "@/lib/format";
import type { BpmLog, ReceptionLog } from "@/lib/types";

type Props =
  | { tipo: "recepcion"; vigente: ReceptionLog; onDone: (c: Correccion) => void; onCancel: () => void }
  | { tipo: "bpm"; vigente: BpmLog; onDone: (c: Correccion) => void; onCancel: () => void };

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2";

export function CorreccionForm(props: Props) {
  const r = props.tipo === "recepcion" ? props.vigente : null;
  const [anula, setAnula] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [detalle, setDetalle] = useState("");
  const [lot, setLot] = useState(r?.lot ?? "");
  const [expiry, setExpiry] = useState(r?.expiry_date ?? "");
  const [quantity, setQuantity] = useState(r?.quantity ?? "");
  const [temp, setTemp] = useState(r?.recorded_temp === null || r?.recorded_temp === undefined ? "" : String(r.recorded_temp));
  const [accepted, setAccepted] = useState(r?.accepted ?? true);
  const [rechazo, setRechazo] = useState(r?.rejection_reason ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const valores: Record<string, unknown> = {};
    if (r) {
      valores.lot = lot;
      valores.expiry_date = expiry;
      valores.quantity = quantity;
      valores.recorded_temp = temp.trim() === "" ? null : temp;
      valores.accepted = accepted;
      valores.rejection_reason = accepted ? "" : rechazo;
    }
    const res = await fetch("/api/correcciones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tipo: props.tipo,
        registroId: props.vigente.id,
        anula,
        motivo,
        valores: anula ? undefined : valores,
        detalle: anula ? undefined : detalle,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { correccion?: Correccion; error?: string };
    setSaving(false);
    if (!res.ok || !json.correccion) {
      setError(json.error ?? "No se pudo guardar la corrección.");
      return;
    }
    props.onDone(json.correccion);
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <p className="text-xs text-amber-900">
        El registro original queda guardado tal cual. La corrección se agrega con tu firma, fecha y motivo, y aparece en
        la carpeta de auditoría y en el informe.
      </p>

      <div className="flex flex-wrap gap-4 text-xs">
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={!anula} onChange={() => setAnula(false)} /> Corregir datos
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={anula} onChange={() => setAnula(true)} /> Anular (se cargó por error)
        </label>
      </div>

      {!anula && r && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Lote</span>
            <input value={lot} onChange={(e) => setLot(e.target.value)} maxLength={200} className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Vencimiento</span>
            <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Cantidad</span>
            <input value={quantity} onChange={(e) => setQuantity(e.target.value)} maxLength={200} className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Temperatura (°C)</span>
            <input inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Decisión</span>
            <select value={accepted ? "si" : "no"} onChange={(e) => setAccepted(e.target.value === "si")} className={input}>
              <option value="si">Aceptada</option>
              <option value="no">Rechazada</option>
            </select>
          </label>
          {!accepted && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-red-700">Motivo del rechazo</span>
              <input required value={rechazo} onChange={(e) => setRechazo(e.target.value)} maxLength={200} className={input} />
            </label>
          )}
        </div>
      )}

      {!anula && props.tipo === "bpm" && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Qué dato estaba mal y cuál es el correcto *</span>
          <input
            required
            minLength={3}
            maxLength={1000}
            placeholder="Ej.: cloro libre 0,5 mg/L, no 5 mg/L"
            value={detalle}
            onChange={(e) => setDetalle(e.target.value)}
            className={input}
          />
        </label>
      )}

      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-700">Motivo *</span>
        <input
          required
          minLength={5}
          maxLength={500}
          placeholder={anula ? "Ej.: se cargó dos veces la misma recepción" : "Ej.: el operario tipeó mal el lote"}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          className={input}
        />
      </label>

      {error && <p className="text-xs font-medium text-red-700">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
        >
          {saving ? "Guardando..." : anula ? "Anular registro" : "Guardar corrección"}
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

/** Lista de correcciones de un registro, para tablero, carpeta e inspector. */
export function ListaCorrecciones({ lista }: { lista: Correccion[] | undefined }) {
  if (!lista?.length) return null;
  return (
    <>
      {lista.map((c) => (
        <span key={c.id} className="mt-1 block text-xs text-amber-800">
          {c.anula ? "Anulado" : "Corregido"} por {c.created_by_name} el {formatDateTimeAR(c.created_at)}
          {c.anula ? "" : ` (${cambiosTexto(c)})`}: {c.reason}
        </span>
      ))}
    </>
  );
}
