"use client";

// Comentarios que mandaron los usuarios (panel y pantalla del operario). Solo para los correos de
// COMENTARIOS_ADMIN_EMAILS; a cualquier otro usuario la API le responde que no tiene acceso.
import { useEffect, useMemo, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Navbar } from "@/components/Navbar";

interface Fila {
  id: string;
  planta: string | null;
  autor: string | null;
  email: string | null;
  origen: "panel" | "operario";
  tipo: "problema" | "idea" | "otro";
  mensaje: string;
  pagina: string | null;
  created_at: string;
}

const TIPO: Record<Fila["tipo"], { label: string; clase: string }> = {
  problema: { label: "Algo no anda", clase: "bg-red-50 text-red-700" },
  idea: { label: "Idea o pedido", clase: "bg-sky-50 text-sky-700" },
  otro: { label: "Otro", clase: "bg-slate-100 text-slate-600" },
};

const cuando = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  });

export default function ComentariosPage() {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todos" | Fila["tipo"]>("todos");

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/comentarios").catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) return setError(data?.error ?? "No se pudieron leer los comentarios.");
      setFilas(data.comentarios ?? []);
    })();
  }, []);

  const visibles = useMemo(
    () => (filas ?? []).filter((f) => filtro === "todos" || f.tipo === filtro),
    [filas, filtro]
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <MessageSquare className="h-5 w-5 text-slate-500" aria-hidden="true" />
            Comentarios de los usuarios
          </h1>
          {filas && (
            <select
              aria-label="Filtrar por tipo"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as typeof filtro)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              <option value="todos">Todos ({filas.length})</option>
              <option value="problema">Algo no anda</option>
              <option value="idea">Ideas o pedidos</option>
              <option value="otro">Otros</option>
            </select>
          )}
        </div>
        {!filas && !error && <p className="text-sm text-slate-500">Cargando...</p>}
        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {filas && visibles.length === 0 && <p className="text-sm text-slate-500">Todavía no hay comentarios.</p>}
        <ul className="space-y-3">
          {visibles.map((f) => (
            <li key={f.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className={`rounded-full px-2 py-0.5 font-medium ${TIPO[f.tipo]?.clase ?? ""}`}>
                  {TIPO[f.tipo]?.label ?? f.tipo}
                </span>
                <span>{cuando(f.created_at)}</span>
                {f.planta && <span>· {f.planta}</span>}
                <span>· {f.origen === "operario" ? "Operario" : "Panel"}</span>
                {f.pagina && <span>· {f.pagina}</span>}
              </div>
              <p className="whitespace-pre-wrap text-slate-800">{f.mensaje}</p>
              {(f.autor || f.email) && (
                <p className="mt-2 text-xs text-slate-500">
                  {f.autor}
                  {f.autor && f.email ? " · " : ""}
                  {f.email && (
                    <a href={`mailto:${f.email}`} className="underline">
                      {f.email}
                    </a>
                  )}
                </p>
              )}
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
