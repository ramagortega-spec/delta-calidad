"use client";

// Pendientes que no son controles con QR: lotes vencidos o por vencer con saldo, la
// autoinspección BPM del mes y el plan HACCP (cambios sin aprobar o PCC sin punto de control).
// Si falta alguna migración, esa parte simplemente no aparece.
import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cargarSaldos, DIAS_POR_VENCER, hoyAR } from "@/lib/saldos";
import { mismoPlan, type PeligroHaccp } from "@/lib/haccp";

interface Item {
  texto: string;
  href: string;
  urgente: boolean;
}

async function buscar(plantId: string): Promise<Item[]> {
  const hoy = hoyAR();
  const [saldos, autos, peligros, version] = await Promise.all([
    cargarSaldos(supabase, plantId, hoy).catch(() => null),
    supabase.from("autoinspecciones").select("id").eq("plant_id", plantId).gte("fecha", `${hoy.slice(0, 7)}-01`).limit(1),
    supabase.from("haccp_peligros").select("*").eq("plant_id", plantId).eq("activo", true),
    supabase.from("haccp_versiones").select("contenido").eq("plant_id", plantId).order("version", { ascending: false }).limit(1),
  ]);
  const items: Item[] = [];
  const filas = saldos?.filas ?? [];
  const vencidos = filas.filter((f) => f.alerta && f.venc === "vencido").length;
  const porVencer = filas.filter((f) => f.alerta && f.venc === "por_vencer").length;
  if (vencidos > 0)
    items.push({ texto: `${vencidos} ${vencidos === 1 ? "lote vencido" : "lotes vencidos"} que todavía figuran con saldo`, href: "/trazabilidad", urgente: true });
  if (porVencer > 0)
    items.push({ texto: `${porVencer} ${porVencer === 1 ? "lote vence" : "lotes vencen"} en ${DIAS_POR_VENCER} días o menos con saldo`, href: "/trazabilidad", urgente: false });
  if (!autos.error && (autos.data ?? []).length === 0)
    items.push({ texto: "Todavía no se hizo la autoinspección BPM de este mes", href: "/autoinspeccion", urgente: false });
  if (!peligros.error && (peligros.data ?? []).length > 0) {
    const lista = (peligros.data ?? []) as PeligroHaccp[];
    const vigente = version.data?.[0]?.contenido;
    if (!vigente || !mismoPlan(lista, vigente))
      items.push({ texto: "El plan HACCP tiene cambios sin aprobar", href: "/haccp", urgente: false });
    const sinPunto = lista.filter((p) => p.es_pcc && !p.checkpoint_id).length;
    if (sinPunto > 0)
      items.push({ texto: `${sinPunto} ${sinPunto === 1 ? "PCC no tiene" : "PCC no tienen"} un punto de control con QR que lo monitoree`, href: "/haccp", urgente: false });
  }
  return items;
}

export function OtrosPendientes({ plantId, abrir }: { plantId: string; abrir: (href: string) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    let vivo = true;
    buscar(plantId)
      .then((x) => vivo && setItems(x))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [plantId]);
  if (items.length === 0) return null;
  return (
    <ul className="divide-y divide-slate-100 border-t border-slate-100">
      {items.map((i) => (
        <li key={i.texto} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className={`h-4 w-4 ${i.urgente ? "text-red-600" : "text-amber-500"}`} />
            <span className={i.urgente ? "font-medium text-red-800" : "text-slate-800"}>{i.texto}</span>
          </div>
          <button onClick={() => abrir(i.href)} className="text-xs font-semibold text-emerald-700 hover:underline">
            Ver →
          </button>
        </li>
      ))}
    </ul>
  );
}
