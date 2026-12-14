"use client";

import { LogoIcono } from "@/components/Logo";
import { TIPO_LABEL } from "@/lib/puntos";
import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ExternalLink, Printer } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase } from "@/lib/supabase";
import { ordenPuntos } from "@/lib/format";
import type { Checkpoint } from "@/lib/types";
import { usePlant } from "@/components/PlantProvider";

interface CheckpointWithQr extends Checkpoint {
  qrDataUrl: string;
  targetUrl: string;
}

export default function QrPostersPage() {
  const { plant } = usePlant();
  const [items, setItems] = useState<CheckpointWithQr[]>([]);
  const [loading, setLoading] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Corta cualquier paso que tarde demasiado para no quedar en "Generando..." para siempre.
    const withTimeout = <T,>(p: PromiseLike<T>, ms: number, step: string): Promise<T> =>
      Promise.race([
        Promise.resolve(p),
        new Promise<T>((_, reject) =>
          setTimeout(() => reject(new Error(`${step}: no respondió en ${ms / 1000} s`)), ms)
        ),
      ]);

    const load = async () => {
      setLoading(true);
      setTokenError(null);
      const currentPlant = plant;
      if (!currentPlant) {
        setItems([]);
        setLoading(false);
        return;
      }

      try {
        const { data: cps, error: cpsErr } = await withTimeout(
          supabase
            .from("checkpoints")
            .select("*")
            .eq("plant_id", currentPlant.id)
            .eq("active", true)
            .order("control_type", { ascending: true }),
          15000,
          "Puntos de control"
        );
        if (cpsErr) throw new Error(`Puntos de control: ${cpsErr.message}`);

        const origin = typeof window !== "undefined" ? window.location.origin : "";
        // Cada cartel lleva un token firmado en el servidor; sin él la carga se rechaza.
        const tokenRes = await withTimeout(
          fetch(`/api/qr-tokens?plant=${encodeURIComponent(currentPlant.slug)}`, { cache: "no-store" }),
          15000,
          "Firma de QR"
        );
        const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
          tokens?: Record<string, string>;
          error?: string;
        };
        if (!tokenRes.ok) {
          throw new Error(
            `No se pudieron firmar los QR (${tokenRes.status}): ${tokenBody.error ?? "error del servidor"}`
          );
        }
        if (!tokenBody.tokens) throw new Error("No se pudieron firmar los QR: el servidor no devolvió tokens.");
        const tokens = tokenBody.tokens;
        const list = ((cps ?? []) as Checkpoint[]).sort(ordenPuntos);
        if (list.length === 0) throw new Error("Esta planta no tiene puntos de control activos.");

        const enriched = await Promise.all(
          list.map(async (cp) => {
            const token = tokens[cp.qr_code] ?? "";
            // Sin token firmado no se genera QR: un cartel sin ?t= sería rechazado en planta.
            if (!token) return { ...cp, qrDataUrl: "", targetUrl: "" };
            const targetUrl = `${origin}/c/${currentPlant.slug}/${cp.qr_code}?t=${encodeURIComponent(token)}`;
            const qrDataUrl = await QRCode.toDataURL(targetUrl, {
              width: 260,
              margin: 1,
              color: { dark: "#0f172a", light: "#ffffff" },
            });
            return { ...cp, qrDataUrl, targetUrl };
          })
        );
        if (!cancelled) setItems(enriched);
      } catch (err) {
        console.error("[Grapalia /qr]", err);
        if (!cancelled) {
          setItems([]);
          setTokenError(err instanceof Error ? err.message : "Error generando los QR.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [plant]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="no-print mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Carteles QR para planta</h1>
            <p className="text-sm text-slate-600">
              Imprimí y pegá cada QR en su cámara o sector. El operario escanea y carga en 15
              segundos sin instalar apps.
            </p>
          </div>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Printer className="h-4 w-4" />
            Imprimir carteles QR
          </button>
        </div>

        {tokenError && (
          <div className="no-print mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {tokenError}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Generando códigos QR...</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="print-break-inside-avoid flex flex-col items-center rounded-2xl border-2 border-slate-200 bg-white p-6 text-center shadow-xs"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                  <LogoIcono className="h-4 w-4" />
                  Grapalia · Control de Calidad BPM
                </div>
                <p className="mt-1 text-xs text-slate-500">{plant?.name}</p>

                <h2 className="mt-3 text-lg font-bold text-slate-900">{item.name}</h2>
                <p className="mt-0.5 text-xs font-medium text-slate-600">
                  {item.control_type === "temperature"
                    ? `Control de Temperatura (${item.min_temp} °C a ${item.max_temp} °C)`
                    : item.control_type === "poes"
                    ? "Checklist POES — Limpieza y Desinfección"
                    : item.control_type === "reception"
                    ? "Recepción de Materias Primas"
                    : item.control_type === "capa"
                    ? "Reporte de Desvío / Acción Correctiva (CAPA)"
                    : TIPO_LABEL[item.control_type]}
                </p>

                {item.qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.qrDataUrl}
                    alt={`QR ${item.name}`}
                    className="my-4 h-52 w-52 rounded-xl border border-slate-100 p-2"
                  />
                ) : (
                  <div className="my-4 flex h-52 w-52 items-center justify-center rounded-xl border-2 border-dashed border-red-200 p-4 text-xs text-red-600">
                    QR sin firmar: no imprimir. Recargá la página o revisá el aviso de arriba.
                  </div>
                )}

                <p className="text-xs font-semibold text-slate-800">
                  Escaneá con la cámara del celular para registrar
                </p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-400">
                  /c/{plant?.slug}/{item.qr_code}
                </p>

                {item.targetUrl && (
                  <Link
                    href={item.targetUrl}
                    className="no-print mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Abrir formulario <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
