"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";

const campo = "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm";
const etiqueta = "mb-1 block text-sm font-medium text-slate-700";

export function FormularioRegistro({ rubros }: { rubros: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState({
    nombre: "",
    email: "",
    password: "",
    planta: "",
    ubicacion: "",
    rubro: "",
    rol: "dt",
    sitio: "",
  });
  const [acepta, setAcepta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const res = await fetch("/api/registro", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...v, acepta }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) {
      setError(data?.error ?? "No se pudo crear la cuenta. Probá de nuevo.");
      setEnviando(false);
      return;
    }
    if (data?.slug) localStorage.setItem("delta.planta", data.slug);
    const { error: authErr } = await supabase.auth.signInWithPassword({ email: v.email.trim(), password: v.password });
    if (authErr) {
      router.replace("/login");
      return;
    }
    router.replace("/configuracion");
    router.refresh();
  };

  return (
    <form onSubmit={enviar} className="space-y-3">
      <div>
        <label htmlFor="nombre" className={etiqueta}>Tu nombre</label>
        <input id="nombre" required autoComplete="name" value={v.nombre} onChange={set("nombre")} className={campo} />
      </div>
      <div>
        <label htmlFor="email" className={etiqueta}>Email</label>
        <input id="email" type="email" required autoComplete="email" value={v.email} onChange={set("email")} className={campo} />
      </div>
      <div>
        <label htmlFor="password" className={etiqueta}>Contraseña (10 caracteres o más)</label>
        <input
          id="password"
          type="password"
          required
          minLength={10}
          maxLength={72}
          autoComplete="new-password"
          value={v.password}
          onChange={set("password")}
          className={campo}
        />
      </div>
      <div>
        <label htmlFor="planta" className={etiqueta}>Nombre de la planta</label>
        <input id="planta" required value={v.planta} onChange={set("planta")} className={campo} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="rubro" className={etiqueta}>Rubro</label>
          <select id="rubro" required value={v.rubro} onChange={set("rubro")} className={campo}>
            <option value="">Elegí</option>
            {rubros.map((r) => (
              <option key={r.id} value={r.id}>{r.nombre}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rol" className={etiqueta}>Sos</label>
          <select id="rol" value={v.rol} onChange={set("rol")} className={campo}>
            <option value="dt">Director Técnico</option>
            <option value="dueno">Dueño o encargado</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="ubicacion" className={etiqueta}>Localidad (opcional)</label>
        <input id="ubicacion" value={v.ubicacion} onChange={set("ubicacion")} className={campo} />
      </div>
      {/* Campo trampa para robots: oculto para las personas. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="sitio">Sitio web</label>
        <input id="sitio" tabIndex={-1} autoComplete="off" value={v.sitio} onChange={set("sitio")} />
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          required
          checked={acepta}
          onChange={(e) => setAcepta(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
        />
        <span>
          Leí y acepto los{" "}
          <Link href="/terminos" target="_blank" className="font-medium text-emerald-700 underline">
            Términos
          </Link>{" "}
          y la{" "}
          <Link href="/privacidad" target="_blank" className="font-medium text-emerald-700 underline">
            Política de privacidad
          </Link>
          .
        </span>
      </label>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        <UserPlus className="h-4 w-4" />
        {enviando ? "Creando tu planta..." : "Crear mi planta de prueba"}
      </button>
      <p className="text-xs text-slate-500">
        Las temperaturas y límites que cargamos son sugerencias de partida: revisalos con el Director Técnico en Ajustes.
      </p>
    </form>
  );
}
