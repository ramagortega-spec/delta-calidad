"use client";

// Links de inspección: el DT o el dueño crean un enlace de solo lectura para un inspector o
// auditor, que vence solo. El link completo se muestra una sola vez, al crearlo.
import { useCallback, useEffect, useState } from "react";
import { Copy, Link2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePlant } from "@/components/PlantProvider";
import { formatDateTimeAR } from "@/lib/format";

interface Fila {
  id: string;
  destinatario: string;
  period_from: string;
  period_to: string;
  created_by_name: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  vistas: number;
}

const input = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm";

export function LinksInspeccion({ plantId }: { plantId: string }) {
  const { canWrite } = usePlant();
  const [abierto, setAbierto] = useState(false);
  const [links, setLinks] = useState<Fila[]>([]);
  const [destinatario, setDestinatario] = useState("");
  const [dias, setDias] = useState(30);
  const [horas, setHoras] = useState(48);
  const [nuevo, setNuevo] = useState<{ url: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("inspection_links")
      .select("id, destinatario, period_from, period_to, created_by_name, created_at, expires_at, revoked_at, inspection_link_views(count)")
      .eq("plant_id", plantId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (e) {
      // Sin la migración de la fase 1 la tabla no existe: no se muestra nada.
      setLinks([]);
      return;
    }
    setLinks(
      (data ?? []).map((l) => {
        const v = (l as { inspection_link_views?: { count: number }[] }).inspection_link_views;
        return { ...(l as Omit<Fila, "vistas">), vistas: v?.[0]?.count ?? 0 };
      })
    );
  }, [plantId]);

  useEffect(() => {
    if (abierto) cargar();
  }, [abierto, cargar]);

  const post = async (body: Record<string, unknown>) => {
    setGuardando(true);
    setError(null);
    const r = await fetch("/api/inspeccion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId, ...body }),
    });
    const j = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) {
      setError(j.error ?? "No se pudo guardar");
      return null;
    }
    return j;
  };

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    const j = await post({ destinatario, dias, horas });
    if (j) {
      setNuevo({ url: j.url, expiresAt: j.expiresAt });
      setCopiado(false);
      setDestinatario("");
      cargar();
    }
  };

  const ahora = Date.now();

  return (
    <section className="no-print mb-6 rounded-xl border border-slate-200 bg-white p-4">
      <button
        onClick={() => setAbierto(!abierto)}
        className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold text-slate-800"
      >
        <span className="inline-flex items-center gap-2">
          <Link2 className="h-4 w-4 text-slate-500" /> Link para el inspector
        </span>
        <span className="text-xs font-normal text-slate-500">{abierto ? "Cerrar" : "Crear o ver links"}</span>
      </button>

      {abierto && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-slate-600">
            Un enlace de solo lectura con la carpeta del período, para mandarle al inspector o auditor por correo o
            WhatsApp. No necesita usuario, vence solo y lo podés revocar cuando quieras. Queda registrado cada vez que se
            abre.
          </p>
          {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}

          {canWrite && (
            <form onSubmit={crear} className="flex flex-wrap items-end gap-2">
              <label className="text-xs">
                <span className="block font-semibold text-slate-700">Para quién</span>
                <input
                  required
                  value={destinatario}
                  onChange={(e) => setDestinatario(e.target.value)}
                  placeholder="Ej. Inspección municipal"
                  className={input}
                />
              </label>
              <label className="text-xs">
                <span className="block font-semibold text-slate-700">Registros de</span>
                <select value={dias} onChange={(e) => setDias(Number(e.target.value))} className={input}>
                  <option value={7}>últimos 7 días</option>
                  <option value={15}>últimos 15 días</option>
                  <option value={30}>últimos 30 días</option>
                  <option value={90}>últimos 90 días</option>
                </select>
              </label>
              <label className="text-xs">
                <span className="block font-semibold text-slate-700">Vence en</span>
                <select value={horas} onChange={(e) => setHoras(Number(e.target.value))} className={input}>
                  <option value={24}>24 horas</option>
                  <option value={48}>48 horas</option>
                  <option value={72}>3 días</option>
                  <option value={168}>7 días</option>
                </select>
              </label>
              <button
                disabled={guardando}
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Crear link
              </button>
            </form>
          )}

          {nuevo && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <p className="font-semibold">Link creado. Copialo ahora: no se vuelve a mostrar.</p>
              <div className="mt-2 flex gap-2">
                <input readOnly value={nuevo.url} className="flex-1 rounded border border-emerald-300 bg-white px-2 py-1 font-mono text-[11px]" />
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(nuevo.url).catch(() => undefined);
                    setCopiado(true);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 font-semibold text-white"
                >
                  <Copy className="h-3.5 w-3.5" /> {copiado ? "Copiado" : "Copiar"}
                </button>
              </div>
              <p className="mt-1">Vence el {formatDateTimeAR(nuevo.expiresAt)}.</p>
            </div>
          )}

          {links.length > 0 && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 pr-2">Para</th>
                  <th className="py-1.5 pr-2">Creado</th>
                  <th className="py-1.5 pr-2">Estado</th>
                  <th className="py-1.5 pr-2">Aperturas</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {links.map((l) => {
                  const vigente = !l.revoked_at && Date.parse(l.expires_at) > ahora;
                  return (
                    <tr key={l.id}>
                      <td className="py-1.5 pr-2 font-medium text-slate-900">{l.destinatario}</td>
                      <td className="py-1.5 pr-2">
                        {formatDateTimeAR(l.created_at)} · {l.created_by_name}
                      </td>
                      <td className="py-1.5 pr-2">
                        {l.revoked_at
                          ? "Revocado"
                          : vigente
                            ? `Vigente hasta ${formatDateTimeAR(l.expires_at)}`
                            : "Vencido"}
                      </td>
                      <td className="py-1.5 pr-2 tabular-nums">{l.vistas}</td>
                      <td className="py-1.5 text-right">
                        {canWrite && vigente && (
                          <button
                            onClick={async () => {
                              if (await post({ revocarId: l.id })) cargar();
                            }}
                            className="font-semibold text-red-700 hover:underline"
                          >
                            Revocar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
