"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Thermometer,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { CapaSeverity, Checkpoint, Plant } from "@/lib/types";

export default function OperatorQrPage() {
  const params = useParams<{ plantSlug: string; qrCode: string }>();
  const [plant, setPlant] = useState<Plant | null>(null);
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Campos Temperatura
  const [tempValue, setTempValue] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [notes, setNotes] = useState("");
  const [correctiveAction, setCorrectiveAction] = useState("");
  const [autoCreateCapa, setAutoCreateCapa] = useState(true);

  // Campos POES
  const [shift, setShift] = useState("Pre-operacional");
  const [sanitizer, setSanitizer] = useState("Amonio cuaternario 200 ppm");
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>({});

  // Campos CAPA directa
  const [capaTitle, setCapaTitle] = useState("");
  const [capaDesc, setCapaDesc] = useState("");
  const [capaSeverity, setCapaSeverity] = useState<CapaSeverity>("media");
  const [capaResponsible, setCapaResponsible] = useState("Encargado de Calidad");

  useEffect(() => {
    const loadCheckpoint = async () => {
      setLoading(true);
      setError(null);
      const { data: plantData, error: pErr } = await supabase
        .from("plants")
        .select("*")
        .eq("slug", params.plantSlug)
        .single();

      if (pErr || !plantData) {
        setError("Planta no encontrada.");
        setLoading(false);
        return;
      }
      setPlant(plantData as Plant);

      const { data: cpData, error: cErr } = await supabase
        .from("checkpoints")
        .select("*")
        .eq("plant_id", plantData.id)
        .eq("qr_code", params.qrCode)
        .single();

      if (cErr || !cpData) {
        setError("Punto de control QR no encontrado.");
        setLoading(false);
        return;
      }

      const cp = cpData as Checkpoint;
      setCheckpoint(cp);

      if (cp.control_type === "poes") {
        const init: Record<number, boolean> = {};
        cp.checklist_items.forEach((_, idx) => {
          init[idx] = true;
        });
        setCheckedMap(init);
      }

      setLoading(false);
    };

    loadCheckpoint();
  }, [params.plantSlug, params.qrCode]);

  const parsedTemp = tempValue !== "" ? Number(tempValue.replace(",", ".")) : null;
  const isTempOutOfRange =
    checkpoint?.control_type === "temperature" &&
    parsedTemp !== null &&
    !Number.isNaN(parsedTemp) &&
    ((checkpoint.min_temp !== null && parsedTemp < checkpoint.min_temp) ||
      (checkpoint.max_temp !== null && parsedTemp > checkpoint.max_temp));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant || !checkpoint) return;
    if (!operatorName.trim()) {
      setError("Ingresá tu nombre o iniciales.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (checkpoint.control_type === "temperature") {
        if (parsedTemp === null || Number.isNaN(parsedTemp)) {
          throw new Error("Ingresá una temperatura válida.");
        }
        if (isTempOutOfRange && !correctiveAction.trim()) {
          throw new Error(
            "La temperatura está fuera de rango: indicá la acción correctiva inmediata."
          );
        }

        const { error: insErr } = await supabase.from("temperature_logs").insert({
          plant_id: plant.id,
          checkpoint_id: checkpoint.id,
          recorded_temp: parsedTemp,
          min_allowed: checkpoint.min_temp,
          max_allowed: checkpoint.max_temp,
          is_out_of_range: Boolean(isTempOutOfRange),
          operator_name: operatorName.trim(),
          notes: notes.trim() || null,
          corrective_action: isTempOutOfRange ? correctiveAction.trim() : null,
        });
        if (insErr) throw insErr;

        if (isTempOutOfRange && autoCreateCapa) {
          await supabase.from("capas").insert({
            plant_id: plant.id,
            checkpoint_id: checkpoint.id,
            source: "temperature_alert",
            severity: "alta",
            title: `Temperatura fuera de rango en ${checkpoint.name} (${parsedTemp} °C)`,
            description: `Lectura registrada: ${parsedTemp} °C (rango permitido: ${checkpoint.min_temp} a ${checkpoint.max_temp} °C). ${notes.trim()}`,
            corrective_action: correctiveAction.trim(),
            responsible: plant.technical_director || "Encargado de Calidad",
            status: "abierta",
            reported_by: operatorName.trim(),
          });
        }
      } else if (checkpoint.control_type === "poes") {
        const itemsChecked = checkpoint.checklist_items.map((item, idx) => ({
          item,
          ok: Boolean(checkedMap[idx]),
        }));
        const allPassed = itemsChecked.every((i) => i.ok);

        const { error: insErr } = await supabase.from("poes_logs").insert({
          plant_id: plant.id,
          checkpoint_id: checkpoint.id,
          shift,
          items_checked: itemsChecked,
          all_passed: allPassed,
          sanitizer_used: sanitizer.trim() || null,
          operator_name: operatorName.trim(),
          notes: notes.trim() || null,
        });
        if (insErr) throw insErr;

        if (!allPassed && autoCreateCapa) {
          const failed = itemsChecked
            .filter((i) => !i.ok)
            .map((i) => i.item)
            .join("; ");
          await supabase.from("capas").insert({
            plant_id: plant.id,
            checkpoint_id: checkpoint.id,
            source: "poes_alert",
            severity: "media",
            title: `Desvío POES en ${checkpoint.name} (${shift})`,
            description: `Ítems no conformes: ${failed}. ${notes.trim()}`,
            corrective_action: correctiveAction.trim() || "Re-limpieza y verificación inmediata",
            responsible: plant.technical_director || "Encargado de Calidad",
            status: "abierta",
            reported_by: operatorName.trim(),
          });
        }
      } else {
        if (!capaTitle.trim() || !capaDesc.trim()) {
          throw new Error("Completá el título y la descripción del desvío.");
        }
        const { error: insErr } = await supabase.from("capas").insert({
          plant_id: plant.id,
          checkpoint_id: checkpoint.id,
          source: "manual",
          severity: capaSeverity,
          title: capaTitle.trim(),
          description: capaDesc.trim(),
          corrective_action: correctiveAction.trim() || null,
          responsible: capaResponsible.trim() || "Encargado de Calidad",
          status: "abierta",
          reported_by: operatorName.trim(),
        });
        if (insErr) throw insErr;
      }

      setSubmittedAt(
        new Intl.DateTimeFormat("es-AR", {
          hour: "2-digit",
          minute: "2-digit",
          day: "2-digit",
          month: "2-digit",
        }).format(new Date())
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar registro");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-slate-500">
        Cargando punto de control...
      </div>
    );
  }

  if (submittedAt) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-emerald-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Registro guardado</h1>
          <p className="mt-1 text-sm text-slate-600">
            {checkpoint?.name} · {submittedAt}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Ya figura en el tablero del Director Técnico y en el paquete de auditoría PDF.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <button
              onClick={() => {
                setSubmittedAt(null);
                setTempValue("");
                setNotes("");
                setCorrectiveAction("");
                setCapaTitle("");
                setCapaDesc("");
              }}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Cargar otro registro
            </button>
            <Link
              href="/"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Ver tablero de planta
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-slate-900">Delta · Carga QR</span>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Tablero
          </Link>
        </div>
      </div>

      <main className="mx-auto max-w-md px-4 pt-5">
        {plant && checkpoint && (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{plant.name}</p>
            <h1 className="mt-0.5 text-lg font-bold text-slate-900">{checkpoint.name}</h1>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              {checkpoint.control_type === "temperature" && (
                <>
                  <Thermometer className="h-3.5 w-3.5 text-emerald-600" />
                  Rango permitido: {checkpoint.min_temp} °C a {checkpoint.max_temp} °C
                </>
              )}
              {checkpoint.control_type === "poes" && (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Checklist POES ({checkpoint.checklist_items.length} puntos)
                </>
              )}
              {checkpoint.control_type === "capa" && (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Reporte rápido de desvío
                </>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {checkpoint && (
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            {checkpoint.control_type === "temperature" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Temperatura registrada (°C)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    required
                    placeholder="Ej. 2.8"
                    value={tempValue}
                    onChange={(e) => setTempValue(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3.5 text-2xl font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                  {isTempOutOfRange && (
                    <div className="mt-2 flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Fuera de rango ({checkpoint.min_temp} a {checkpoint.max_temp} °C). Indicá
                      acción correctiva inmediata.
                    </div>
                  )}
                </div>

                {isTempOutOfRange && (
                  <>
                    <div>
                      <label className="block text-sm font-semibold text-red-800">
                        Acción correctiva inmediata *
                      </label>
                      <textarea
                        rows={2}
                        required
                        placeholder="Ej. Se cerró puerta, se verificó burlete y se recontrola en 30 min"
                        value={correctiveAction}
                        onChange={(e) => setCorrectiveAction(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-red-300 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={autoCreateCapa}
                        onChange={(e) => setAutoCreateCapa(e.target.checked)}
                        className="h-4 w-4 rounded accent-emerald-600"
                      />
                      Abrir automáticamente una CAPA de alerta para el DT
                    </label>
                  </>
                )}
              </>
            )}

            {checkpoint.control_type === "poes" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">Turno</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {["Pre-operacional", "Post-operacional", "Mañana", "Tarde"].map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        onClick={() => setShift(opt)}
                        className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                          shift === opt
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 text-slate-600"
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Sanitizante utilizado
                  </label>
                  <input
                    type="text"
                    value={sanitizer}
                    onChange={(e) => setSanitizer(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-800">
                    Verificación de puntos (destildá si hay desvío)
                  </label>
                  <div className="space-y-2">
                    {checkpoint.checklist_items.map((item, idx) => (
                      <label
                        key={idx}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${
                          checkedMap[idx]
                            ? "border-emerald-200 bg-emerald-50/50 text-slate-800"
                            : "border-red-200 bg-red-50 text-red-900"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(checkedMap[idx])}
                          onChange={(e) =>
                            setCheckedMap((prev) => ({ ...prev, [idx]: e.target.checked }))
                          }
                          className="mt-0.5 h-5 w-5 rounded accent-emerald-600"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            {checkpoint.control_type === "capa" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Título del desvío *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Condensación en techo de cámara"
                    value={capaTitle}
                    onChange={(e) => setCapaTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">Severidad</label>
                  <select
                    value={capaSeverity}
                    onChange={(e) => setCapaSeverity(e.target.value as CapaSeverity)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="baja">Baja</option>
                    <option value="media">Media</option>
                    <option value="alta">Alta</option>
                    <option value="critica">Crítica</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Descripción *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Qué ocurrió, dónde y si afectó producto"
                    value={capaDesc}
                    onChange={(e) => setCapaDesc(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Acción correctiva propuesta
                  </label>
                  <input
                    type="text"
                    value={correctiveAction}
                    onChange={(e) => setCorrectiveAction(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Responsable asignado
                  </label>
                  <input
                    type="text"
                    value={capaResponsible}
                    onChange={(e) => setCapaResponsible(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-800">
                Operario (nombre / iniciales) *
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Lucas M."
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>

            {checkpoint.control_type !== "capa" && (
              <div>
                <label className="block text-sm font-semibold text-slate-800">
                  Observaciones (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej. Todo normal / lote de prueba"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Guardando..." : "Confirmar registro"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
