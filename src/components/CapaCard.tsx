"use client";

// Tarjeta de un desvío / CAPA con su gestión: severidad, responsable, fecha límite, causa raíz,
// acción correctiva y estado. Cerrar exige causa raíz y acción correctiva.
import { useEffect, useState } from "react";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import { diaAR } from "@/lib/agenda";
import type { Capa, CapaSeverity, CapaStatus } from "@/lib/types";
import { comprimirFoto } from "@/lib/comprimir-foto";

const ESTADO_LABEL: Record<CapaStatus, string> = { abierta: "Abierta", en_curso: "En curso", cerrada: "Cerrada" };
const ESTADO_CLASE: Record<CapaStatus, string> = {
  abierta: "bg-red-100 text-red-700",
  en_curso: "bg-amber-100 text-amber-800",
  cerrada: "bg-emerald-100 text-emerald-700",
};
const input = "mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm";

interface FotoCapa {
  id: string;
  sha256: string;
  nota: string | null;
  subida_por_nombre: string;
  created_at: string;
}

/** Fotos de evidencia del desvío (por ejemplo, del arreglo al cerrarlo). No se pueden borrar. */
function FotosCapa({ capaId }: { capaId: string }) {
  const [fotos, setFotos] = useState<FotoCapa[]>([]);
  const [nota, setNota] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/capas/${capaId}/evidencia`)
      .then((r) => r.json())
      .then((j) => setFotos(Array.isArray(j.fotos) ? j.fotos : []))
      .catch(() => {});
  }, [capaId]);

  const subir = async (file: File | null) => {
    if (!file) return;
    setSubiendo(true);
    setError(null);
    const fd = new FormData();
    const blob = await comprimirFoto(file, "evidencia");
    fd.append("foto", blob, blob === file ? file.name : "evidencia.jpg");
    fd.append("nota", nota);
    const r = await fetch(`/api/capas/${capaId}/evidencia`, { method: "POST", body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setSubiendo(false);
    if (!r?.ok) return setError(j.error ?? "No se pudo subir la foto");
    setFotos((f) => [...f, j as FotoCapa]);
    setNota("");
  };

  return (
    <div className="mt-3 border-t border-slate-100 pt-3 text-xs">
      <p className="font-semibold text-slate-800">Fotos de evidencia</p>
      {fotos.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {fotos.map((f) => (
            <li key={f.id}>
              <a href={`/api/evidencia/capa/${f.id}`} target="_blank" rel="noreferrer" className="text-sky-700 underline">
                {formatDateTimeAR(f.created_at)}
              </a>{" "}
              · {f.subida_por_nombre}
              {f.nota ? ` · ${f.nota}` : ""} <span className="text-slate-400" title={`SHA-256 ${f.sha256}`}>#{f.sha256.slice(0, 8)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Qué muestra (opcional)"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5"
        />
        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">
          {subiendo ? "Subiendo…" : "Agregar foto"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={subiendo}
            onChange={(e) => subir(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>
      {error && <p className="mt-1 font-semibold text-red-700">{error}</p>}
    </div>
  );
}

export function CapaCard({ capa, canWrite, onSaved }: { capa: Capa; canWrite: boolean; onSaved: (c: Capa) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState({
    severity: capa.severity,
    responsible: capa.responsible ?? "",
    dueDate: capa.due_date ?? "",
    rootCause: capa.root_cause ?? "",
    correctiveAction: capa.corrective_action ?? "",
    status: capa.status,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vencida = capa.status !== "cerrada" && !!capa.due_date && capa.due_date < diaAR(new Date());

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.status === "cerrada" && (!f.rootCause.trim() || !f.correctiveAction.trim())) {
      setError("Para cerrar completá la causa raíz y la acción correctiva.");
      return;
    }
    setSaving(true);
    const r = await fetch(`/api/capas/${capa.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(f),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo guardar");
      return;
    }
    onSaved(j as Capa);
    setAbierto(false);
  };

  return (
    <div className={`rounded-lg border p-4 text-sm ${vencida ? "border-red-300" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
                capa.severity === "critica" || capa.severity === "alta"
                  ? "bg-red-100 text-red-700"
                  : capa.severity === "media"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-700"
              }`}
            >
              {capa.severity}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ESTADO_CLASE[capa.status]}`}>
              {ESTADO_LABEL[capa.status]}
            </span>
            {vencida && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Vencida</span>}
            <h3 className="font-semibold text-slate-900">{capa.title}</h3>
          </div>
          <p className="mt-1 text-xs text-slate-600">{capa.description}</p>
          {capa.root_cause && (
            <p className="mt-1 text-xs text-slate-700">
              <strong>Causa raíz:</strong> {capa.root_cause}
            </p>
          )}
          {capa.corrective_action && (
            <p className="mt-1 text-xs text-slate-700">
              <strong>Acción correctiva:</strong> {capa.corrective_action}
            </p>
          )}
          <p className="mt-1.5 text-xs text-slate-500">
            Responsable: {capa.responsible} · Reportó: {capa.reported_by} · {formatDateTimeAR(capa.created_at)}
            {capa.due_date && ` · Vence: ${capa.due_date.split("-").reverse().join("/")}`}
            {capa.closed_at && ` · Cerrada: ${formatDateAR(capa.closed_at)}`}
          </p>
        </div>
        {canWrite && !abierto && (
          <button
            onClick={() => setAbierto(true)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {capa.status === "cerrada" ? "Ver / reabrir" : "Gestionar"}
          </button>
        )}
      </div>

      {abierto && (
        <form onSubmit={guardar} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <label className="text-xs">
            <span className="font-semibold text-slate-800">Responsable *</span>
            <input required value={f.responsible} onChange={(e) => setF({ ...f, responsible: e.target.value })} className={input} />
          </label>
          <label className="text-xs">
            <span className="font-semibold text-slate-800">Fecha límite</span>
            <input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} className={input} />
          </label>
          <label className="text-xs">
            <span className="font-semibold text-slate-800">Severidad</span>
            <select value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value as CapaSeverity })} className={`${input} bg-white`}>
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica</option>
            </select>
          </label>
          <label className="text-xs sm:col-span-3">
            <span className="font-semibold text-slate-800">Causa raíz {f.status === "cerrada" && "*"}</span>
            <textarea
              rows={2}
              value={f.rootCause}
              onChange={(e) => setF({ ...f, rootCause: e.target.value })}
              placeholder="Por qué pasó (ej. el equipo de frío del camión estaba apagado)"
              className={input}
            />
          </label>
          <label className="text-xs sm:col-span-3">
            <span className="font-semibold text-slate-800">Acción correctiva {f.status === "cerrada" && "*"}</span>
            <textarea
              rows={2}
              value={f.correctiveAction}
              onChange={(e) => setF({ ...f, correctiveAction: e.target.value })}
              placeholder="Qué se hizo y qué se cambia para que no se repita"
              className={input}
            />
          </label>
          <div className="sm:col-span-3">
            <span className="text-xs font-semibold text-slate-800">Estado</span>
            <div className="mt-1 flex gap-1.5">
              {(["abierta", "en_curso", "cerrada"] as CapaStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setF({ ...f, status: st })}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                    f.status === st ? ESTADO_CLASE[st] + " ring-1 ring-current" : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {ESTADO_LABEL[st]}
                </button>
              ))}
            </div>
          </div>
          {error && <p className="text-xs font-semibold text-red-700 sm:col-span-3">{error}</p>}
          <div className="flex gap-2 sm:col-span-3">
            <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              {saving ? "Guardando…" : "Guardar"}
            </button>
            <button type="button" onClick={() => setAbierto(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-700">
              Cancelar
            </button>
          </div>
          <p className="text-xs text-slate-500 sm:col-span-3">
            El reporte original no se puede modificar. Al cerrar, queda una constancia en la bitácora del DT.
          </p>
        </form>
      )}
      {abierto && <FotosCapa capaId={capa.id} />}
    </div>
  );
}
