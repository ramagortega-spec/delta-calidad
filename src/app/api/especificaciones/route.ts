// Alta y edición de especificaciones de materias primas (qué COA exige y con qué límites).
// Exige rol DT o dueño. No se borran: se desactivan. Cada recepción guarda una copia de los
// límites que usó, así que editar una especificación no cambia registros anteriores.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import type { SpecParameter } from "@/lib/types";

interface Body {
  plantId?: string;
  id?: string;
  product?: string;
  supplier?: string;
  coaRequired?: boolean;
  parameters?: unknown;
  active?: boolean;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n)) throw new Error("Límite inválido");
  return n;
}

function parametros(raw: unknown): SpecParameter[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 20) throw new Error("Máximo 20 parámetros");
  return raw
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      const name = clean(o.name, 80);
      if (!name) return null;
      const min = num(o.min);
      const max = num(o.max);
      if (min === null && max === null) throw new Error(`Poné al menos un límite para ${name}`);
      if (min !== null && max !== null && min > max) throw new Error(`En ${name} el mínimo supera al máximo`);
      return { name, unit: clean(o.unit, 20) || null, min, max };
    })
    .filter((p): p is SpecParameter => p !== null);
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });

  let fila;
  try {
    const product = clean(body?.product, 200);
    if (!product) throw new Error("Poné el nombre del producto");
    fila = {
      product,
      supplier: clean(body?.supplier, 200) || null,
      coa_required: body?.coaRequired !== false,
      parameters: parametros(body?.parameters),
      active: body?.active !== false,
      updated_by_name: member.displayName,
    };
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Datos inválidos" }, { status: 400 });
  }

  const db = getSupabaseAdmin();
  const id = clean(body?.id, 64);
  const q = id
    ? db.from("material_specs").update(fila).eq("id", id).eq("plant_id", plantId)
    : db.from("material_specs").insert({ ...fila, plant_id: plantId });
  const { data, error } = await q.select("*").single();
  if (error || !data) return NextResponse.json({ error: "No se pudo guardar la especificación" }, { status: 500 });
  return NextResponse.json(data);
}
