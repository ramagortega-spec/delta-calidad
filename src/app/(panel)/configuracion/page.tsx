"use client";

// Ajustes de la planta: puntos de control y operarios, sin tocar SQL.
// El tipo de control y el código del QR quedan fijos al crear el punto (los registros y los
// carteles dependen de ellos). Nada se borra: se desactiva.
import { CopiasSemanales } from "@/components/CopiasSemanales";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Download, KeyRound, MapPin, Plus, Trash2, UserRound, Users } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { Avisos } from "@/components/Avisos";
import { Sensores } from "@/components/Sensores";
import { IaPlanta } from "@/components/IaPlanta";
import { EnlacePlanillas } from "@/components/EnlacePlanillas";
import { supabase } from "@/lib/supabase";
import { formatDateAR, ordenPuntos } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/agenda";
import { BPM, esBpm, limitesBpmTexto } from "@/lib/bpm";
import { conMeta, TIPO_AYUDA, TIPO_LABEL, TIPOS, usaRango } from "@/lib/puntos";
import { POES_SUGERIDO } from "@/lib/plantillas";
import type { Checkpoint, ControlType, Frequency, MemberRole } from "@/lib/types";


interface PuntoForm {
  id?: string;
  name: string;
  controlType: ControlType;
  minTemp: string;
  maxTemp: string;
  items: string[];
  target: string;
  frequency: Frequency;
  active: boolean;
}

interface Operario {
  id: string;
  name: string;
  active: boolean;
  created_at: string;
  pin_changed_at?: string | null;
}

const rango = (cp: Checkpoint) => {
  if (esBpm(cp.control_type)) return BPM[cp.control_type].limites ? limitesBpmTexto(cp.control_type, cp.min_temp, cp.max_temp) : "—";
  if (cp.min_temp === null && cp.max_temp === null) return "—";
  if (cp.min_temp !== null && cp.max_temp !== null) return `${cp.min_temp} a ${cp.max_temp} °C`;
  return cp.min_temp !== null ? `mín. ${cp.min_temp} °C` : `máx. ${cp.max_temp} °C`;
};

interface Usuario {
  userId: string;
  role: MemberRole;
  displayName: string | null;
  email: string | null;
  lastSignIn: string | null;
  yo: boolean;
}

const ROL_LABEL: Record<MemberRole, string> = {
  dt: "Director/a Técnico/a",
  dueno: "Dueño o responsable",
  lectura: "Solo lectura",
};

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default function ConfiguracionPage() {
  const { plant, canWrite, reload } = usePlant();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [datos, setDatos] = useState<{ name: string; location: string; rne: string; technicalDirector: string } | null>(null);
  const [invita, setInvita] = useState<{ email: string; role: MemberRole; displayName: string } | null>(null);
  const [temporal, setTemporal] = useState<{ email: string; clave: string } | null>(null);
  const [aQuitar, setAQuitar] = useState<string | null>(null);
  const [puntos, setPuntos] = useState<Checkpoint[]>([]);
  const [operarios, setOperarios] = useState<Operario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<PuntoForm | null>(null);
  const [opNombre, setOpNombre] = useState("");
  const [opPin, setOpPin] = useState("");
  const [opForm, setOpForm] = useState(false);

  const cargar = useCallback(async () => {
    if (!plant) return;
    setLoading(true);
    const [cps, ops, us] = await Promise.all([
      supabase.from("checkpoints").select("*").eq("plant_id", plant.id).order("control_type").order("name"),
      fetch(`/api/configuracion/operarios?plantId=${plant.id}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => ({ error: "No se pudieron leer los operarios" })),
      fetch(`/api/configuracion/usuarios?plantId=${plant.id}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => ({ usuarios: [] })),
    ]);
    setUsuarios(Array.isArray(us.usuarios) ? us.usuarios : []);
    setPuntos(((cps.data ?? []) as Checkpoint[]).sort((a, b) => Number(b.active) - Number(a.active) || ordenPuntos(a, b)));
    setOperarios(Array.isArray(ops.operarios) ? ops.operarios : []);
    setError(cps.error ? "No se pudieron leer los puntos de control." : ops.error ?? null);
    setLoading(false);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const nuevo = (tipo: ControlType) => {
    const bpm = esBpm(tipo) ? BPM[tipo] : null;
    const sugerido = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
    setForm({
      name: bpm ? bpm.nombre : "",
      controlType: tipo,
      minTemp: tipo === "temperature" ? "0" : sugerido(bpm?.limites?.minSugerido),
      maxTemp: tipo === "temperature" ? "5" : sugerido(bpm?.limites?.maxSugerido),
      items: tipo === "poes" ? [...POES_SUGERIDO] : [],
      target: tipo === "temperature" ? "2" : String(bpm?.metaSugerida || 1),
      frequency: bpm?.frecuenciaSugerida ?? "diaria",
      active: true,
    });
  };

  const editar = (cp: Checkpoint) =>
    setForm({
      id: cp.id,
      name: cp.name,
      controlType: cp.control_type,
      minTemp: cp.min_temp === null ? "" : String(cp.min_temp),
      maxTemp: cp.max_temp === null ? "" : String(cp.max_temp),
      items: Array.isArray(cp.checklist_items) ? [...cp.checklist_items] : [],
      target: String(cp.daily_target || 1),
      frequency: cp.frequency ?? "diaria",
      active: cp.active,
    });

  const guardarPunto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant || !form) return;
    setSaving(true);
    setError(null);
    const r = await fetch("/api/configuracion/puntos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, ...form, checklistItems: form.items }),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo guardar");
      return;
    }
    setAviso(form.id ? "Punto de control actualizado." : `Punto creado. Imprimí su cartel desde QR (código ${j.qr_code}).`);
    setForm(null);
    cargar();
  };

  const reemplazarCartel = async (cp: Checkpoint) => {
    if (!plant) return;
    const ok = window.confirm(
      `¿Reemplazar el cartel de "${cp.name}"? El cartel impreso actual deja de servir y vas a tener que imprimir y pegar el nuevo. Los demás carteles siguen igual y los registros no se tocan.`
    );
    if (!ok) return;
    setError(null);
    setAviso(null);
    const r = await fetch("/api/configuracion/puntos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, id: cp.id, accion: "nuevo_qr" }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(j.error ?? "No se pudo reemplazar el cartel");
      return;
    }
    setAviso(`Cartel de "${cp.name}" reemplazado. Imprimí el nuevo desde QR (código ${j.qr_code}) y retirá el viejo.`);
    cargar();
  };

  const crearOperario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plant) return;
    setSaving(true);
    setError(null);
    const r = await fetch("/api/configuracion/operarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, name: opNombre, pin: opPin }),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo crear el operario");
      return;
    }
    setAviso(`${opNombre.trim()} ya puede firmar con su PIN.`);
    setOpNombre("");
    setOpPin("");
    setOpForm(false);
    cargar();
  };

  const [aDesactivar, setADesactivar] = useState<string | null>(null);
  // Cambio de PIN: id del operario que se está editando y el PIN nuevo.
  const [cambiandoPin, setCambiandoPin] = useState<string | null>(null);
  const [pinNuevo, setPinNuevo] = useState("");

  const cambiarPin = async (op: Operario) => {
    if (!plant) return;
    setSaving(true);
    setError(null);
    const r = await fetch("/api/configuracion/operarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, id: op.id, pin: pinNuevo, accion: "cambiar_pin" }),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo cambiar el PIN");
      return;
    }
    setAviso(`${op.name} ya puede firmar con su PIN nuevo. Sus registros anteriores no cambian.`);
    setCambiandoPin(null);
    setPinNuevo("");
    cargar();
  };

  const desactivarOperario = async (op: Operario) => {
    if (!plant) return;
    setADesactivar(null);
    setError(null);
    const r = await fetch("/api/configuracion/operarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, id: op.id }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(j.error ?? "No se pudo actualizar");
      return;
    }
    setAviso(`${op.name} ya no puede firmar registros.`);
    cargar();
  };

  const post = async (url: string, payload: Record<string, unknown>) => {
    setSaving(true);
    setError(null);
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant?.id, ...payload }),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo guardar");
      return null;
    }
    return j;
  };

  const guardarDatos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!datos) return;
    if (await post("/api/configuracion/planta", datos)) {
      setAviso("Datos de la planta actualizados.");
      setDatos(null);
      reload();
    }
  };

  const invitar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invita) return;
    const j = await post("/api/configuracion/usuarios", invita);
    if (!j) return;
    setTemporal(j.temporal ? { email: invita.email.trim().toLowerCase(), clave: j.temporal } : null);
    setAviso(
      j.temporal
        ? null
        : `${invita.email.trim()} ya tenía usuario en Grapalia: ahora también ve esta planta, con su contraseña de siempre.`
    );
    setInvita(null);
    cargar();
  };

  const quitarUsuario = async (u: Usuario) => {
    setAQuitar(null);
    if (await post("/api/configuracion/usuarios", { removeUserId: u.userId })) {
      setAviso(`${u.email ?? "El usuario"} ya no ve esta planta.`);
      cargar();
    }
  };

  const conRango = form ? usaRango(form.controlType) : false;
  const limitesBpm = form && esBpm(form.controlType) ? BPM[form.controlType].limites : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Ajustes de la planta</h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Datos de la planta, puntos de control (cada uno con su QR), operarios que firman con PIN y usuarios del
            panel.
            {!canWrite && " Tu usuario es de solo lectura: podés ver, pero no cambiar."}{" "}
            <Link href="/cuenta" className="font-semibold text-emerald-700 hover:underline">
              Cambiar mi contraseña
            </Link>
          </p>
        </div>

        {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {aviso && !error && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</div>
        )}

        {/* Datos de la planta */}
        {plant && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                <Building2 className="h-5 w-5 text-slate-500" /> Datos de la planta
              </h2>
              {canWrite && !datos && (
                <button
                  onClick={() => {
                    setAviso(null);
                    setDatos({
                      name: plant.name,
                      location: plant.location ?? "",
                      rne: plant.rne ?? "",
                      technicalDirector: plant.technical_director ?? "",
                    });
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Editar
                </button>
              )}
            </div>
            {datos ? (
              <form onSubmit={guardarDatos} className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="font-semibold text-slate-800">Nombre *</span>
                  <input required value={datos.name} onChange={(e) => setDatos({ ...datos, name: e.target.value })} className={input} />
                </label>
                <label className="text-sm">
                  <span className="font-semibold text-slate-800">Ubicación</span>
                  <input value={datos.location} onChange={(e) => setDatos({ ...datos, location: e.target.value })} placeholder="Ej. San Martín, Buenos Aires" className={input} />
                </label>
                <label className="text-sm">
                  <span className="font-semibold text-slate-800">RNE</span>
                  <input value={datos.rne} onChange={(e) => setDatos({ ...datos, rne: e.target.value })} placeholder="Ej. 02-034567" className={input} />
                </label>
                <label className="text-sm">
                  <span className="font-semibold text-slate-800">Director/a Técnico/a</span>
                  <input value={datos.technicalDirector} onChange={(e) => setDatos({ ...datos, technicalDirector: e.target.value })} placeholder="Ej. Lic. Ana Gómez, MP 1234" className={input} />
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                    Guardar
                  </button>
                  <button type="button" onClick={() => setDatos(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">
                    Cancelar
                  </button>
                </div>
                <p className="text-xs text-slate-500 sm:col-span-2">
                  Salen en el encabezado del tablero, la carpeta y el informe. La dirección de los QR no cambia.
                </p>
              </form>
            ) : (
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                {[
                  ["Nombre", plant.name],
                  ["Ubicación", plant.location],
                  ["RNE", plant.rne],
                  ["Director/a Técnico/a", plant.technical_director],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className="font-medium text-slate-900">{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        )}

        {/* Puntos de control */}
        <section>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <MapPin className="h-5 w-5 text-slate-500" /> Puntos de control
            </h2>
            {canWrite && !form && (
              <div className="flex flex-wrap gap-2">
                {TIPOS.map((t) => (
                  <button
                    key={t}
                    onClick={() => {
                      setAviso(null);
                      nuevo(t);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" /> {TIPO_LABEL[t]}
                  </button>
                ))}
              </div>
            )}
          </div>

          {form && (
            <form onSubmit={guardarPunto} className="mb-4 space-y-4 rounded-xl border border-slate-200 bg-white p-5">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {form.id ? "Editar" : "Nuevo"}: {TIPO_LABEL[form.controlType]}
                </p>
                <p className="text-xs text-slate-500">{TIPO_AYUDA[form.controlType]}</p>
              </div>
              <label className="block text-sm">
                <span className="font-semibold text-slate-800">Nombre *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={
                    form.controlType === "temperature"
                      ? "Ej. Cámara de producto terminado"
                      : form.controlType === "poes"
                        ? "Ej. Sala de elaboración"
                        : form.controlType === "reception"
                          ? "Ej. Recepción de refrigerados"
                          : esBpm(form.controlType)
                            ? `Ej. ${BPM[form.controlType].nombre}`
                            : "Ej. Reporte de desvíos"
                  }
                  className={input}
                />
              </label>

              {conRango && limitesBpm && (
                <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                  {!limitesBpm.tolerancia && (
                    <label className="text-sm">
                      <span className="font-semibold text-slate-800">
                        {limitesBpm.etiqueta} mín. ({limitesBpm.unidad})
                      </span>
                      <input value={form.minTemp} onChange={(e) => setForm({ ...form, minTemp: e.target.value })} inputMode="decimal" className={input} />
                    </label>
                  )}
                  <label className="text-sm">
                    <span className="font-semibold text-slate-800">
                      {limitesBpm.tolerancia ? `${limitesBpm.etiqueta} ± (${limitesBpm.unidad})` : `${limitesBpm.etiqueta} máx. (${limitesBpm.unidad})`}
                    </span>
                    <input value={form.maxTemp} onChange={(e) => setForm({ ...form, maxTemp: e.target.value })} inputMode="decimal" className={input} />
                  </label>
                  <p className="col-span-2 text-xs text-slate-500">{limitesBpm.ayuda}</p>
                </div>
              )}

              {conRango && !limitesBpm && (
                <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                  <label className="text-sm">
                    <span className="font-semibold text-slate-800">Mín. °C</span>
                    <input value={form.minTemp} onChange={(e) => setForm({ ...form, minTemp: e.target.value })} inputMode="decimal" className={input} />
                  </label>
                  <label className="text-sm">
                    <span className="font-semibold text-slate-800">Máx. °C</span>
                    <input value={form.maxTemp} onChange={(e) => setForm({ ...form, maxTemp: e.target.value })} inputMode="decimal" className={input} />
                  </label>
                  {form.controlType === "reception" && (
                    <p className="col-span-2 text-xs text-slate-500">
                      Solo si recibe refrigerados o congelados. Sin rango, la temperatura es opcional.
                    </p>
                  )}
                </div>
              )}

              {form.controlType === "poes" && (
                <div>
                  <p className="text-sm font-semibold text-slate-800">Ítems a verificar *</p>
                  <div className="mt-2 space-y-2">
                    {form.items.map((it, i) => (
                      <div key={i} className="flex gap-2">
                        <input
                          value={it}
                          onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? e.target.value : x)) })}
                          className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, items: form.items.filter((_, j) => j !== i) })}
                          className="px-2 text-slate-400 hover:text-red-600"
                          aria-label="Quitar ítem"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, items: [...form.items, ""] })}
                    className="mt-2 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    + Agregar ítem
                  </button>
                  {form.id && (
                    <p className="mt-1 text-xs text-slate-500">Los POES ya cargados conservan los ítems que tenían.</p>
                  )}
                </div>
              )}

              {conMeta(form.controlType) && (
                <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                  <label className="text-sm">
                    <span className="font-semibold text-slate-800">Registros esperados</span>
                    <input
                      type="number"
                      min={1}
                      max={48}
                      value={form.target}
                      onChange={(e) => setForm({ ...form, target: e.target.value })}
                      className={input}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-semibold text-slate-800">Cada</span>
                    <select
                      value={form.frequency}
                      onChange={(e) => setForm({ ...form, frequency: e.target.value as Frequency })}
                      className={`${input} bg-white`}
                    >
                      <option value="diaria">día</option>
                      <option value="semanal">semana</option>
                      <option value="mensual">mes</option>
                    </select>
                  </label>
                </div>
              )}

              {form.id && (
                <label className="inline-flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Activo (si lo desactivás, su QR deja de aceptar registros y no cuenta en el cumplimiento)
                </label>
              )}

              <div className="flex gap-2">
                <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                  {saving ? "Guardando…" : "Guardar"}
                </button>
                <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="px-4 py-2">Punto</th>
                  <th className="px-4 py-2">Tipo</th>
                  <th className="px-4 py-2">Rango</th>
                  <th className="px-4 py-2">Meta</th>
                  <th className="px-4 py-2">Código QR</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {puntos.map((cp) => (
                  <tr key={cp.id} className={cp.active ? "" : "text-slate-400"}>
                    <td className="px-4 py-2.5 font-medium">
                      {cp.name}
                      {!cp.active && <span className="ml-2 text-xs font-normal">(inactivo)</span>}
                      {cp.control_type === "poes" && (
                        <span className="block text-xs font-normal text-slate-500">{cp.checklist_items?.length ?? 0} ítems</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{TIPO_LABEL[cp.control_type]}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">{rango(cp)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      {!conMeta(cp.control_type) ? "—" : `${cp.daily_target} ${FREQUENCY_LABEL[cp.frequency ?? "diaria"]}`}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{cp.qr_code}</td>
                    <td className="px-4 py-2.5 text-right">
                      {canWrite && (
                        <span className="inline-flex flex-col items-end gap-1">
                          <button
                            onClick={() => {
                              setAviso(null);
                              editar(cp);
                            }}
                            className="text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            Editar
                          </button>
                          {cp.active && (
                            <button
                              onClick={() => reemplazarCartel(cp)}
                              className="whitespace-nowrap text-xs font-medium text-slate-500 hover:text-slate-900 hover:underline"
                            >
                              Reemplazar cartel
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && puntos.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      Todavía no hay puntos de control. Empezá por las cámaras de frío y la limpieza de la sala de elaboración.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Los carteles para imprimir están en{" "}
            <Link href="/qr" className="font-semibold text-emerald-700 hover:underline">
              QR
            </Link>
            . Cambiar el nombre o el rango no obliga a reimprimir. Si un cartel se perdió o alguien se lo llevó, usá
            &quot;Reemplazar cartel&quot;: el viejo deja de servir y los demás siguen igual.
          </p>
        </section>

        {/* Operarios */}
        <section>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <UserRound className="h-5 w-5 text-slate-500" /> Operarios
            </h2>
            {canWrite && !opForm && (
              <button
                onClick={() => {
                  setAviso(null);
                  setOpForm(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" /> Nuevo operario
              </button>
            )}
          </div>

          {opForm && (
            <form onSubmit={crearOperario} className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
              <label className="text-sm">
                <span className="font-semibold text-slate-800">Nombre y apellido *</span>
                <input required value={opNombre} onChange={(e) => setOpNombre(e.target.value)} placeholder="Ej. Juan Pérez" className={input} />
              </label>
              <label className="text-sm">
                <span className="font-semibold text-slate-800">PIN (4 a 6 números) *</span>
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  value={opPin}
                  onChange={(e) => setOpPin(e.target.value.replace(/[^0-9]/g, ""))}
                  className={`${input} tracking-[0.3em]`}
                />
              </label>
              <div className="flex gap-2">
                <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                  Crear
                </button>
                <button type="button" onClick={() => setOpForm(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">
                  Cancelar
                </button>
              </div>
              <p className="flex items-start gap-1.5 text-xs text-slate-500 sm:col-span-3">
                <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                El PIN es la firma del operario: que lo elija él y no lo comparta. Grapalia guarda solo una huella cifrada, nadie
                puede verlo después. Si lo olvida, usá "Cambiar PIN": sigue siendo el mismo operario.
              </p>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="px-4 py-2">Operario</th>
                  <th className="px-4 py-2">Alta</th>
                  <th className="px-4 py-2">Estado</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operarios.map((op) => (
                  <tr key={op.id} className={op.active ? "" : "text-slate-400"}>
                    <td className="px-4 py-2.5 font-medium">{op.name}</td>
                    <td className="px-4 py-2.5 text-xs">{formatDateAR(op.created_at)}</td>
                    <td className="px-4 py-2.5 text-xs">
                      {op.active ? "Puede firmar" : "Desactivado"}
                      {op.pin_changed_at && (
                        <span className="block text-slate-400">PIN cambiado el {formatDateAR(op.pin_changed_at)}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {cambiandoPin === op.id && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            cambiarPin(op);
                          }}
                          className="inline-flex flex-wrap items-center justify-end gap-2 text-xs"
                        >
                          <input
                            required
                            type="password"
                            inputMode="numeric"
                            autoComplete="new-password"
                            maxLength={6}
                            placeholder="PIN nuevo"
                            aria-label={`PIN nuevo para ${op.name}`}
                            value={pinNuevo}
                            onChange={(e) => setPinNuevo(e.target.value.replace(/[^0-9]/g, ""))}
                            className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-center tracking-[0.3em]"
                          />
                          <button disabled={saving} className="font-semibold text-emerald-700 hover:underline disabled:opacity-50">
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCambiandoPin(null);
                              setPinNuevo("");
                            }}
                            className="text-slate-500 hover:underline"
                          >
                            Cancelar
                          </button>
                        </form>
                      )}
                      {canWrite && op.active && aDesactivar !== op.id && cambiandoPin !== op.id && (
                        <span className="inline-flex items-center gap-3">
                          <button
                            onClick={() => {
                              setAviso(null);
                              setADesactivar(null);
                              setPinNuevo("");
                              setCambiandoPin(op.id);
                            }}
                            className="text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline"
                          >
                            Cambiar PIN
                          </button>
                          <button onClick={() => setADesactivar(op.id)} className="text-xs font-semibold text-slate-600 hover:text-red-700 hover:underline">
                            Desactivar
                          </button>
                        </span>
                      )}
                      {aDesactivar === op.id && (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <span className="text-slate-600">¿Seguro? No se puede deshacer.</span>
                          <button onClick={() => desactivarOperario(op)} className="font-semibold text-red-700 hover:underline">
                            Sí, desactivar
                          </button>
                          <button onClick={() => setADesactivar(null)} className="text-slate-500 hover:underline">
                            No
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && operarios.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">
                      Sin operarios. Creá uno por persona: cada registro queda firmado con su nombre.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Si alguien olvidó o compartió su PIN, usá &quot;Cambiar PIN&quot;. Desactivá solo a quien deja la planta: sus
            registros siguen firmados con su nombre. Si vuelve, creale un alta nueva con otro PIN.
          </p>
        </section>

        {/* Usuarios del panel */}
        <section>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Users className="h-5 w-5 text-slate-500" /> Usuarios del panel
            </h2>
            {canWrite && !invita && (
              <button
                onClick={() => {
                  setAviso(null);
                  setTemporal(null);
                  setInvita({ email: "", role: "dueno", displayName: "" });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" /> Dar acceso
              </button>
            )}
          </div>

          {temporal && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Usuario creado. Pasale estos datos por un canal privado (se muestran una sola vez):</p>
              <p className="mt-2 font-mono">
                {temporal.email} · {temporal.clave}
              </p>
              <p className="mt-2 text-xs">
                Entra en {typeof window !== "undefined" ? window.location.origin : ""}/login y Grapalia le pide elegir una
                contraseña propia.
              </p>
              <button onClick={() => setTemporal(null)} className="mt-2 text-xs font-semibold underline">
                Ya la copié
              </button>
            </div>
          )}

          {invita && (
            <form onSubmit={invitar} className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3">
              <label className="text-sm">
                <span className="font-semibold text-slate-800">Email *</span>
                <input required type="email" value={invita.email} onChange={(e) => setInvita({ ...invita, email: e.target.value })} className={input} />
              </label>
              <label className="text-sm">
                <span className="font-semibold text-slate-800">Nombre</span>
                <input value={invita.displayName} onChange={(e) => setInvita({ ...invita, displayName: e.target.value })} placeholder="Como figura al firmar" className={input} />
              </label>
              <label className="text-sm">
                <span className="font-semibold text-slate-800">Rol *</span>
                <select value={invita.role} onChange={(e) => setInvita({ ...invita, role: e.target.value as MemberRole })} className={`${input} bg-white`}>
                  <option value="dueno">{ROL_LABEL.dueno}</option>
                  <option value="dt">{ROL_LABEL.dt}</option>
                  <option value="lectura">{ROL_LABEL.lectura}</option>
                </select>
              </label>
              <p className="text-xs text-slate-500 sm:col-span-3">
                DT y dueño gestionan desvíos, enmiendas y ajustes. Solo lectura mira y exporta (por ejemplo, un auditor o
                un gerente).
              </p>
              <div className="flex gap-2 sm:col-span-3">
                <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                  {saving ? "Creando…" : "Dar acceso"}
                </button>
                <button type="button" onClick={() => setInvita(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="px-4 py-2">Usuario</th>
                  <th className="px-4 py-2">Rol</th>
                  <th className="px-4 py-2">Último ingreso</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usuarios.map((u) => (
                  <tr key={u.userId}>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-slate-900">{u.displayName || u.email}</span>
                      {u.yo && <span className="ml-2 text-xs text-slate-500">(vos)</span>}
                      {u.displayName && <span className="block text-xs text-slate-500">{u.email}</span>}
                    </td>
                    <td className="px-4 py-2.5">{ROL_LABEL[u.role] ?? u.role}</td>
                    <td className="px-4 py-2.5 text-xs">{u.lastSignIn ? formatDateAR(u.lastSignIn) : "Nunca"}</td>
                    <td className="px-4 py-2.5 text-right">
                      {canWrite && !u.yo && aQuitar !== u.userId && (
                        <button onClick={() => setAQuitar(u.userId)} className="text-xs font-semibold text-slate-600 hover:text-red-700 hover:underline">
                          Quitar acceso
                        </button>
                      )}
                      {aQuitar === u.userId && (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <button onClick={() => quitarUsuario(u)} className="font-semibold text-red-700 hover:underline">
                            Sí, quitar
                          </button>
                          <button onClick={() => setAQuitar(null)} className="text-slate-500 hover:underline">
                            No
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Quitar el acceso no borra lo que esa persona firmó. Un DT con varias plantas usa el mismo usuario en todas.
          </p>
        </section>

        {plant && <Avisos plantId={plant.id} canWrite={canWrite} />}

        {plant && <Sensores plantId={plant.id} canWrite={canWrite} puntos={puntos} />}

        {plant && canWrite && <IaPlanta key={plant.id} plantId={plant.id} />}

        {plant && canWrite && <EnlacePlanillas key={`planilla-${plant.id}`} plantId={plant.id} />}

        {plant && canWrite && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Download className="h-5 w-5 text-slate-500" /> Exportar todos los datos
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Descarga un archivo con todos los registros de la planta, los desvíos, los lotes y la lista de archivos
              con su huella digital. Los datos son tuyos: te los podés llevar cuando quieras.
            </p>
            <a
              href={`/api/exportar?plantId=${plant.id}`}
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
            >
              <Download className="h-4 w-4" /> Descargar exportación
            </a>
            <CopiasSemanales plantId={plant.id} />
          </section>
        )}
      </main>
    </div>
  );
}
