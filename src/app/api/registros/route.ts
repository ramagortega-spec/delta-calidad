// Única vía de carga de registros desde el QR.
// Valida la firma del QR y el PIN del operario en el servidor, recalcula el rango con los
// datos del punto de control (no confía en el cliente) y escribe con service role.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyQr } from "@/lib/qr-token";
import type { CapaSeverity, Checkpoint } from "@/lib/types";

interface Body {
  plantSlug?: string;
  qrCode?: string;
  token?: string;
  pin?: string;
  // temperatura
  recordedTemp?: number;
  // poes
  shift?: string;
  checked?: boolean[];
  sanitizer?: string;
  // capa manual
  capaTitle?: string;
  capaDescription?: string;
  capaSeverity?: CapaSeverity;
  capaResponsible?: string;
  // comunes
  notes?: string;
  correctiveAction?: string;
  autoCreateCapa?: boolean;
}

const SEVERITIES: CapaSeverity[] = ["baja", "media", "alta", "critica"];
const clean = (s: unknown, max = 1000) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body) return fail("Pedido inválido");

  const plantSlug = clean(body.plantSlug, 100);
  const qrCode = clean(body.qrCode, 100);
  if (!verifyQr(plantSlug, qrCode, body.token)) {
    return fail("Este QR no es válido. Pedí al encargado un cartel nuevo.", 403);
  }
  const pin = clean(body.pin, 6);
  if (!/^[0-9]{4,6}$/.test(pin)) return fail("Ingresá tu PIN de 4 a 6 dígitos.");

  const db = getSupabaseAdmin();
  const { data: plant } = await db
    .from("plants")
    .select("id, technical_director")
    .eq("slug", plantSlug)
    .single();
  if (!plant) return fail("Planta no encontrada.", 404);

  const { data: cpData } = await db
    .from("checkpoints")
    .select("*")
    .eq("plant_id", plant.id)
    .eq("qr_code", qrCode)
    .eq("active", true)
    .single();
  if (!cpData) return fail("Punto de control no encontrado.", 404);
  const cp = cpData as Checkpoint;

  const { data: auth, error: authErr } = await db.rpc("verify_operator_pin", {
    p_plant_id: plant.id,
    p_pin: pin,
  });
  const op = Array.isArray(auth) ? auth[0] : auth;
  if (authErr || !op) return fail("No se pudo validar el PIN.", 500);
  if (op.locked) return fail("Demasiados intentos fallidos. Esperá 15 minutos.", 429);
  if (!op.operator_id) return fail("PIN incorrecto.", 401);

  const operatorId: string = op.operator_id;
  const operatorName: string = op.operator_name;
  const notes = clean(body.notes) || null;
  const corrective = clean(body.correctiveAction);
  const responsible = plant.technical_director || "Encargado de Calidad";
  const autoCapa = body.autoCreateCapa !== false;

  if (cp.control_type === "temperature") {
    const temp = Number(body.recordedTemp);
    if (!Number.isFinite(temp) || temp < -60 || temp > 150) return fail("Ingresá una temperatura válida.");
    const out =
      (cp.min_temp !== null && temp < cp.min_temp) || (cp.max_temp !== null && temp > cp.max_temp);
    if (out && !corrective) {
      return fail("La temperatura está fuera de rango: indicá la acción correctiva inmediata.");
    }
    const { error } = await db.from("temperature_logs").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      recorded_temp: temp,
      min_allowed: cp.min_temp,
      max_allowed: cp.max_temp,
      is_out_of_range: out,
      operator_id: operatorId,
      operator_name: operatorName,
      notes,
      corrective_action: out ? corrective : null,
    });
    if (error) return fail("No se pudo guardar el registro.", 500);
    if (out && autoCapa) {
      await db.from("capas").insert({
        plant_id: plant.id,
        checkpoint_id: cp.id,
        source: "temperature_alert",
        severity: "alta",
        title: `Temperatura fuera de rango en ${cp.name} (${temp} °C)`,
        description: `Lectura registrada: ${temp} °C (rango permitido: ${cp.min_temp} a ${cp.max_temp} °C). ${notes ?? ""}`.trim(),
        corrective_action: corrective,
        responsible,
        status: "abierta",
        reported_by: operatorName,
        reported_by_operator_id: operatorId,
      });
    }
  } else if (cp.control_type === "poes") {
    const checked = Array.isArray(body.checked) ? body.checked : [];
    const items = cp.checklist_items.map((item, i) => ({ item, ok: checked[i] === true }));
    const allPassed = items.every((i) => i.ok);
    const shift = clean(body.shift, 60) || "Sin turno";
    const { error } = await db.from("poes_logs").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      shift,
      items_checked: items,
      all_passed: allPassed,
      sanitizer_used: clean(body.sanitizer, 200) || null,
      operator_id: operatorId,
      operator_name: operatorName,
      notes,
    });
    if (error) return fail("No se pudo guardar el registro.", 500);
    if (!allPassed && autoCapa) {
      const failed = items.filter((i) => !i.ok).map((i) => i.item).join("; ");
      await db.from("capas").insert({
        plant_id: plant.id,
        checkpoint_id: cp.id,
        source: "poes_alert",
        severity: "media",
        title: `Desvío POES en ${cp.name} (${shift})`,
        description: `Ítems no conformes: ${failed}. ${notes ?? ""}`.trim(),
        corrective_action: corrective || "Re-limpieza y verificación inmediata",
        responsible,
        status: "abierta",
        reported_by: operatorName,
        reported_by_operator_id: operatorId,
      });
    }
  } else {
    const title = clean(body.capaTitle, 200);
    const description = clean(body.capaDescription, 2000);
    if (!title || !description) return fail("Completá el título y la descripción del desvío.");
    const severity = SEVERITIES.includes(body.capaSeverity as CapaSeverity)
      ? (body.capaSeverity as CapaSeverity)
      : "media";
    const { error } = await db.from("capas").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      source: "manual",
      severity,
      title,
      description,
      corrective_action: corrective || null,
      responsible: clean(body.capaResponsible, 120) || responsible,
      status: "abierta",
      reported_by: operatorName,
      reported_by_operator_id: operatorId,
    });
    if (error) return fail("No se pudo guardar el desvío.", 500);
  }

  return NextResponse.json({ ok: true, operatorName, recordedAt: new Date().toISOString() });
}
