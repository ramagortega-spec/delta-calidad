// Enmiendas: el DT corrige un registro sin borrarlo. Se inserta un registro nuevo que
// apunta al original (amends_id), con motivo obligatorio y el usuario que lo firma.
// El original queda intacto (la base no permite UPDATE ni DELETE).
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import type { PoesCheckItem, PoesLog, TemperatureLog } from "@/lib/types";

interface Body {
  kind?: "temperature" | "poes";
  originalId?: string;
  reason?: string;
  recordedTemp?: number;
  correctiveAction?: string;
  checked?: boolean[];
  sanitizer?: string;
  notes?: string;
}

const clean = (s: unknown, max = 1000) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || (body.kind !== "temperature" && body.kind !== "poes") || !body.originalId) {
    return fail("Pedido inválido");
  }
  const reason = clean(body.reason, 500);
  if (reason.length < 5) return fail("Escribí el motivo de la enmienda.");

  const table = body.kind === "temperature" ? "temperature_logs" : "poes_logs";
  const db = getSupabaseAdmin();
  const { data: original } = await db.from(table).select("*").eq("id", body.originalId).maybeSingle();
  if (!original) return fail("Registro no encontrado.", 404);
  if (original.amends_id) return fail("Enmendá el registro original, no otra enmienda.");

  const member = await getMembership(original.plant_id);
  if (!member) return fail("No tenés acceso a esta planta.", 403);
  if (!canWrite(member.role)) return fail("Tu usuario es de solo lectura.", 403);
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), original.plant_id);
    if (bloqueo) return bloqueo;
  }

  const signer = `${member.displayName} (enmienda)`;
  const notes = clean(body.notes) || null;

  if (body.kind === "temperature") {
    const o = original as TemperatureLog;
    const temp = Number(body.recordedTemp);
    if (!Number.isFinite(temp) || temp < -60 || temp > 150) return fail("Ingresá una temperatura válida.");
    // Se evalúa contra los límites vigentes al momento del registro original.
    const out =
      (o.min_allowed !== null && temp < o.min_allowed) || (o.max_allowed !== null && temp > o.max_allowed);
    const corrective = clean(body.correctiveAction);
    if (out && !corrective) return fail("Fuera de rango: indicá la acción correctiva.");
    const { data, error } = await db
      .from("temperature_logs")
      .insert({
        plant_id: o.plant_id,
        checkpoint_id: o.checkpoint_id,
        recorded_temp: temp,
        min_allowed: o.min_allowed,
        max_allowed: o.max_allowed,
        is_out_of_range: out,
        operator_name: signer,
        notes,
        corrective_action: out ? corrective : null,
        amends_id: o.id,
        amendment_reason: reason,
        amended_by: member.user.id,
      })
      .select("*")
      .single();
    if (error) return fail("No se pudo guardar la enmienda.", 500);
    return NextResponse.json({ amendment: data });
  }

  const o = original as PoesLog;
  const checked = Array.isArray(body.checked) ? body.checked : [];
  const items: PoesCheckItem[] = o.items_checked.map((it, i) => ({ item: it.item, ok: checked[i] === true }));
  const { data, error } = await db
    .from("poes_logs")
    .insert({
      plant_id: o.plant_id,
      checkpoint_id: o.checkpoint_id,
      shift: o.shift,
      items_checked: items,
      all_passed: items.every((i) => i.ok),
      sanitizer_used: clean(body.sanitizer, 200) || o.sanitizer_used,
      operator_name: signer,
      notes,
      amends_id: o.id,
      amendment_reason: reason,
      amended_by: member.user.id,
    })
    .select("*")
    .single();
  if (error) return fail("No se pudo guardar la enmienda.", 500);
  return NextResponse.json({ amendment: data });
}
