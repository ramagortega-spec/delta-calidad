"use client";

// Pantalla "Registro guardado" del QR: durante unos minutos, quien cargó el registro puede corregir
// un error de tipeo con su PIN. El original no cambia: la corrección queda aparte con el valor
// anterior, el nuevo, el motivo, quién y la hora (ver src/lib/correccion-operario.ts).
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { idDispositivo } from "@/lib/cola-sin-conexion";
import { esBpm } from "@/lib/bpm";
import { VENTANA_CORRECCION_MIN } from "@/lib/correccion-operario";
import type { TablaRegistro } from "@/lib/registros";
import type { Checkpoint } from "@/lib/types";

export interface Inicial {
  recordedTemp: number | null;
  checked: boolean[];
  lot: string;
  expiryDate: string;
  quantity: string;
  accepted: boolean | null;
  rejectionReason: string;
}

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

function restante(hasta: string): number {
  return Math.max(0, Math.floor((Date.parse(hasta) - Date.now()) / 1000));
}

export function CorregirRegistro({
  checkpoint,
  auth,
  registro,
  hasta,
  inicial,
  onAnulado,
}: {
  checkpoint: Checkpoint;
  auth: { plantSlug: string; qrCode: string; token: string };
  registro: { tabla: TablaRegistro; id: string };
  hasta: string;
  inicial: Inicial;
  /** Se anuló el registro: la pantalla vuelve al formulario para cargarlo bien. */
  onAnulado: () => void;
}) {
  const [segundos, setSegundos] = useState(() => restante(hasta));
  const [abierto, setAbierto] = useState(false);
  const [temp, setTemp] = useState(inicial.recordedTemp === null ? "" : String(inicial.recordedTemp));
  const [accion, setAccion] = useState("");
  const [checked, setChecked] = useState<boolean[]>(inicial.checked);
  const [lot, setLot] = useState(inicial.lot);
  const [expiry, setExpiry] = useState(inicial.expiryDate);
  const [quantity, setQuantity] = useState(inicial.quantity);
  const [recTemp, setRecTemp] = useState(inicial.recordedTemp === null ? "" : String(inicial.recordedTemp));
  const [accepted, setAccepted] = useState<boolean | null>(inicial.accepted);
  const [rechazo, setRechazo] = useState(inicial.rejectionReason);
  const [motivo, setMotivo] = useState("");
  const [pin, setPin] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setSegundos(restante(hasta)), 1000);
    return () => window.clearInterval(t);
  }, [hasta]);

  const tipo = checkpoint.control_type;
  const soloAnular = esBpm(tipo);
  const tempNum = temp === "" ? null : Number(temp.replace(",", "."));
  const fuera =
    tipo === "temperature" &&
    tempNum !== null &&
    ((checkpoint.min_temp !== null && tempNum < checkpoint.min_temp) || (checkpoint.max_temp !== null && tempNum > checkpoint.max_temp));

  const enviar = async (anular: boolean) => {
    if (!/^[0-9]{4,6}$/.test(pin)) {
      setError("Ingresá tu PIN de 4 a 6 dígitos.");
      return;
    }
    setEnviando(true);
    setError(null);
    const datos: Record<string, unknown> = {};
    if (!anular) {
      if (tipo === "temperature") Object.assign(datos, { recordedTemp: temp, correctiveAction: accion });
      if (tipo === "poes") datos.checked = checked;
      if (tipo === "reception") {
        datos.valores = {
          lot,
          expiry_date: expiry,
          quantity,
          recorded_temp: recTemp,
          accepted,
          rejection_reason: accepted === false ? rechazo : "",
        };
      }
    }
    const r = await fetch("/api/registros/corregir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...auth, pin, dispositivo: idDispositivo(), ...registro, motivo, anular, ...datos }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setEnviando(false);
    if (!r?.ok) {
      setError(j.error ?? "No hay señal. Probá de nuevo.");
      return;
    }
    setPin("");
    if (j.anulado) {
      onAnulado();
      return;
    }
    setHecho(j.texto ?? "Corrección guardada.");
    setAbierto(false);
  };

  if (hecho) {
    return <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-left text-sm text-emerald-800">{hecho} Queda registrado junto al original.</p>;
  }
  if (segundos <= 0) return null;
  const mm = Math.floor(segundos / 60);
  const ss = String(segundos % 60).padStart(2, "0");

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        <Pencil className="h-4 w-4" /> ¿Te equivocaste? Corregir ({mm}:{ss})
      </button>
    );
  }

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-slate-200 p-4 text-left">
      <div>
        <p className="text-sm font-semibold text-slate-900">Corregir este registro</p>
        <p className="text-xs text-slate-500">
          Tenés {mm}:{ss} min (de {VENTANA_CORRECCION_MIN}). El registro original no se borra: la corrección queda al lado, con tu
          nombre, la hora y el motivo.
        </p>
      </div>

      {tipo === "temperature" && (
        <>
          <label className="block text-xs text-slate-600">
            Temperatura correcta (°C)
            <input className={input} inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} />
          </label>
          {fuera && (
            <label className="block text-xs text-red-700">
              Queda fuera de rango: acción correctiva
              <input className={input} value={accion} onChange={(e) => setAccion(e.target.value)} />
            </label>
          )}
        </>
      )}

      {tipo === "poes" && (
        <ul className="space-y-1">
          {checkpoint.checklist_items.map((item, i) => (
            <li key={i}>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={checked[i] ?? false} onChange={(e) => setChecked((x) => x.map((v, j) => (j === i ? e.target.checked : v)))} />
                {item}
              </label>
            </li>
          ))}
        </ul>
      )}

      {tipo === "reception" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-slate-600">
            Lote
            <input className={input} value={lot} onChange={(e) => setLot(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            Vencimiento
            <input className={input} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            Cantidad
            <input className={input} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            Temperatura (°C)
            <input className={input} inputMode="decimal" value={recTemp} onChange={(e) => setRecTemp(e.target.value)} />
          </label>
          <div className="col-span-2 flex gap-2">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                type="button"
                onClick={() => setAccepted(v)}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ${
                  accepted === v ? (v ? "border-emerald-600 bg-emerald-600 text-white" : "border-red-600 bg-red-600 text-white") : "border-slate-300 text-slate-700"
                }`}
              >
                {v ? "Se acepta" : "Se rechaza"}
              </button>
            ))}
          </div>
          {accepted === false && (
            <label className="col-span-2 text-xs text-slate-600">
              Motivo del rechazo
              <input className={input} value={rechazo} onChange={(e) => setRechazo(e.target.value)} />
            </label>
          )}
        </div>
      )}

      {soloAnular && (
        <p className="text-sm text-slate-700">Para corregir este registro, anulalo y cargalo de nuevo con los datos correctos.</p>
      )}

      <label className="block text-xs text-slate-600">
        ¿Qué estaba mal?
        <input className={input} value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. me equivoqué al tipear" />
      </label>
      <label className="block text-xs text-slate-600">
        Tu PIN
        <input className={input} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      </label>
      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {!soloAnular && (
          <button type="button" disabled={enviando} onClick={() => enviar(false)} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            {enviando ? "Guardando…" : "Guardar corrección"}
          </button>
        )}
        {(soloAnular || tipo === "reception") && (
          <button
            type="button"
            disabled={enviando}
            onClick={() => enviar(true)}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 ${soloAnular ? "bg-red-600 text-white" : "border border-red-200 text-red-700"}`}
          >
            Anular y cargar de nuevo
          </button>
        )}
        <button type="button" onClick={() => setAbierto(false)} className="rounded-xl px-4 py-2.5 text-sm text-slate-600">
          Cancelar
        </button>
      </div>
    </div>
  );
}
