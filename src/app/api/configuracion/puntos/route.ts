// Alta y edición de puntos de control desde el panel (antes se hacía por SQL).
// Exige rol DT o dueño. El tipo y el código del QR no cambian una vez creados: los registros y
// los carteles impresos dependen de ellos. Los puntos no se borran: se desactivan.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import type { ControlType, Frequency } from "@/lib/types";

interface Body {
  plantId?: string;
  id?: string;
  name?: string;
  controlType?: string;
  minTemp?: unknown;
  maxTemp?: unknown;
  checklistItems?: unknown;
  target?: unknown;
  frequency?: string;
  active?: boolean;
}

const TIPOS: ControlType[] = ["temperature", "poes", "reception", "capa"];
const FRECUENCIAS: Frequency[] = ["diaria", "semanal", "mensual"];
const PREFIJO: Record<ControlType, string> = { temperature: "TEMP", poes: "POES", reception: "REC", capa: "DESVIO" };

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || Math.abs(n) > 1000) throw new Error("Temperatura inválida");
  return n;
}

/** Código corto para la URL del QR: TEMP-CAMARA-1, POES-DEPOSITO, etc. */
function codigoQr(tipo: ControlType, nombre: string): string {
  const base = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/g, "");
  return `${PREFIJO[tipo]}-${base || "PUNTO"}`;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });

  const db = getSupabaseAdmin();
  const id = clean(body?.id, 64);
  let tipo: ControlType;
  if (id) {
    const { data: actual } = await db
      .from("checkpoints")
      .select("control_type")
      .eq("id", id)
      .eq("plant_id", plantId)
      .maybeSingle();
    if (!actual) return NextResponse.json({ error: "Punto de control no encontrado" }, { status: 404 });
    tipo = actual.control_type as ControlType;
  } else {
    tipo = body?.controlType as ControlType;
    if (!TIPOS.includes(tipo)) return NextResponse.json({ error: "Elegí el tipo de control" }, { status: 400 });
  }

  let fila: Record<string, unknown>;
  try {
    const name = clean(body?.name, 120);
    if (!name) throw new Error("Poné un nombre (ej. Cámara de frío 1)");
    const minTemp = tipo === "temperature" || tipo === "reception" ? num(body?.minTemp) : null;
    const maxTemp = tipo === "temperature" || tipo === "reception" ? num(body?.maxTemp) : null;
    if (tipo === "temperature" && minTemp === null && maxTemp === null) {
      throw new Error("Un control de temperatura necesita al menos un límite");
    }
    if (minTemp !== null && maxTemp !== null && minTemp > maxTemp) throw new Error("El mínimo supera al máximo");
    const items =
      tipo === "poes"
        ? (Array.isArray(body?.checklistItems) ? body.checklistItems : [])
            .map((i) => clean(i, 200))
            .filter(Boolean)
            .slice(0, 40)
        : [];
    if (tipo === "poes" && items.length === 0) throw new Error("Un POES necesita al menos un ítem a verificar");
    const frequency = FRECUENCIAS.includes(body?.frequency as Frequency) ? (body!.frequency as Frequency) : "diaria";
    const target = Math.round(Number(body?.target ?? 1));
    if (tipo !== "capa" && (!Number.isFinite(target) || target < 1 || target > 48)) {
      throw new Error("La meta por período tiene que ser entre 1 y 48");
    }
    fila = {
      name,
      min_temp: minTemp,
      max_temp: maxTemp,
      checklist_items: items,
      daily_target: tipo === "capa" ? 0 : target,
      frequency,
      active: body?.active !== false,
    };
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Datos inválidos" }, { status: 400 });
  }

  if (id) {
    const { data, error } = await db.from("checkpoints").update(fila).eq("id", id).eq("plant_id", plantId).select("*").single();
    if (error || !data) return NextResponse.json({ error: "No se pudo guardar el punto de control" }, { status: 500 });
    return NextResponse.json(data);
  }

  // Código del QR único en la planta.
  const base = codigoQr(tipo, String(fila.name));
  const { data: existentes } = await db.from("checkpoints").select("qr_code").eq("plant_id", plantId);
  const usados = new Set((existentes ?? []).map((c) => c.qr_code as string));
  let codigo = base;
  for (let n = 2; usados.has(codigo); n++) codigo = `${base}-${n}`;

  const { data, error } = await db
    .from("checkpoints")
    .insert({ ...fila, plant_id: plantId, qr_code: codigo, control_type: tipo })
    .select("*")
    .single();
  if (error || !data) {
    console.error("configuracion/puntos:", error);
    const dup = error?.code === "23505";
    return NextResponse.json(
      { error: dup ? "Ya existe un punto con ese código. Probá con otro nombre." : "No se pudo crear el punto de control" },
      { status: dup ? 409 : 500 }
    );
  }
  return NextResponse.json(data);
}
