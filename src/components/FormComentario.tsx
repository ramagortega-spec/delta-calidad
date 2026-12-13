"use client";

// Formulario para mandar un comentario a Delta (algo que no anda, una idea u otro).
// Lo usan el panel (con sesión) y la pantalla del operario (con el QR del cartel).
import { useState } from "react";
import { MessageSquare, X } from "lucide-react";

type Destino = { plantId?: string } | { plantSlug: string; qrCode: string; token: string | null };

const TIPOS = [
  { id: "problema", label: "Algo no anda" },
  { id: "idea", label: "Idea o pedido" },
  { id: "otro", label: "Otro" },
] as const;

export function FormComentario({
  destino,
  operario = false,
  onClose,
}: {
  destino: Destino;
  operario?: boolean;
  onClose: () => void;
}) {
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]["id"]>("problema");
  const [mensaje, setMensaje] = useState("");
  const [nombre, setNombre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  const enviar = async () => {
    setEnviando(true);
    setError(null);
    const pagina = typeof window !== "undefined" ? window.location.pathname : null;
    const res = await fetch("/api/comentarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...destino, tipo, mensaje, pagina, ...(operario ? { nombre } : {}) }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    setEnviando(false);
    if (!res) return setError("No hay conexión. Probá de nuevo cuando tengas señal.");
    if (!res.ok) return setError(data?.error ?? "No se pudo mandar el comentario.");
    setListo(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-comentario"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center"
      onClick={onClose}
    >
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 id="titulo-comentario" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <MessageSquare className="h-5 w-5 text-slate-500" aria-hidden="true" />
            Contanos qué te pasa
          </h2>
          <button onClick={onClose} aria-label="Cerrar" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {listo ? (
          <div className="space-y-3 text-sm text-slate-700">
            <p>¡Gracias! Lo recibimos y lo vamos a leer.</p>
            <button onClick={onClose} className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700">
              Cerrar
            </button>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de comentario">
              {TIPOS.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={tipo === t.id}
                  onClick={() => setTipo(t.id)}
                  className={`rounded-full border px-3 py-1.5 ${
                    tipo === t.id ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-300 text-slate-600"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {operario && (
              <label className="block">
                <span className="text-slate-700">Tu nombre (opcional)</span>
                <input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  maxLength={80}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            )}
            <label className="block">
              <span className="text-slate-700">
                {tipo === "problema" ? "¿Qué pasó y dónde?" : tipo === "idea" ? "¿Qué te gustaría que haga Grapalia?" : "Tu comentario"}
              </span>
              <textarea
                value={mensaje}
                onChange={(e) => setMensaje(e.target.value)}
                rows={4}
                maxLength={4000}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            {!operario && <p className="text-xs text-slate-500">Si hace falta, te respondemos al correo de tu usuario.</p>}
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-700">{error}</p>}
            <button
              onClick={enviar}
              disabled={enviando || mensaje.trim().length < 5}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {enviando ? "Enviando..." : "Enviar"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
