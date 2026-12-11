// Plan de la planta: GET lee el estado (y lo sincroniza con Mercado Pago si hay suscripción);
// POST crea la suscripción mensual y devuelve el link de pago. Solo DT o dueño pueden pagar.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import {
  cobroConfigurado,
  crearSuscripcion,
  estadoDesdeMp,
  leerSuscripcion,
  precioPlantaArs,
  PRECIO_USD,
} from "@/lib/mercadopago";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function leerPlan(plantId: string, sincronizar: boolean) {
  const db = getSupabaseAdmin();
  const { data: p } = await db
    .from("plants")
    .select("id, name, plan_estado, prueba_hasta, mp_preapproval_id, plan_actualizado")
    .eq("id", plantId)
    .single();
  if (!p) return null;
  let estado = p.plan_estado as string;
  let proximoPago: string | null = null;
  if (sincronizar && p.mp_preapproval_id && cobroConfigurado()) {
    try {
      const s = await leerSuscripcion(p.mp_preapproval_id);
      proximoPago = s.next_payment_date ?? null;
      const nuevo = estadoDesdeMp(s.status);
      if (nuevo && nuevo !== estado) {
        await db.from("plants").update({ plan_estado: nuevo, plan_actualizado: new Date().toISOString() }).eq("id", plantId);
        await db.from("plan_eventos").insert({ plant_id: plantId, origen: "mercadopago", estado: nuevo, mp_id: s.id, detalle: { status: s.status, via: "consulta" } });
        estado = nuevo;
      }
    } catch (e) {
      console.error("suscripcion: leer", e instanceof Error ? e.message : e);
    }
  }
  return {
    estado,
    pruebaHasta: p.prueba_hasta as string | null,
    tieneSuscripcion: Boolean(p.mp_preapproval_id),
    proximoPago,
    precioUsd: PRECIO_USD,
    precioArs: precioPlantaArs(),
    cobroConfigurado: cobroConfigurado(),
  };
}

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const plan = await leerPlan(plantId, canWrite(member.role));
  if (!plan) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });
  return NextResponse.json(plan);
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  if (!cobroConfigurado()) {
    return NextResponse.json({ error: "El cobro con Mercado Pago todavía no está configurado." }, { status: 503 });
  }
  const payerEmail = (clean(body?.payerEmail, 200) || member.user.email || "").toLowerCase();
  if (!EMAIL.test(payerEmail)) return NextResponse.json({ error: "Poné el email de tu cuenta de Mercado Pago" }, { status: 400 });

  const db = getSupabaseAdmin();
  const { data: p } = await db.from("plants").select("id, name, plan_estado").eq("id", plantId).single();
  if (!p) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });
  if (p.plan_estado === "activa") return NextResponse.json({ error: "Esta planta ya tiene el plan activo" }, { status: 409 });

  const origen = new URL(req.url).origin;
  try {
    const s = await crearSuscripcion({
      plantId,
      plantName: p.name,
      payerEmail,
      backUrl: `${origen}/plan?volver=1`,
    });
    if (!s.init_point) throw new Error("Mercado Pago no devolvió el link de pago");
    await db
      .from("plants")
      .update({ plan_estado: "pendiente", mp_preapproval_id: s.id, plan_actualizado: new Date().toISOString() })
      .eq("id", plantId);
    await db.from("plan_eventos").insert({
      plant_id: plantId,
      origen: "suscripcion",
      estado: "pendiente",
      mp_id: s.id,
      detalle: { monto: s.auto_recurring?.transaction_amount ?? precioPlantaArs(), por: member.user.id },
    });
    return NextResponse.json({ url: s.init_point });
  } catch (e) {
    console.error("suscripcion: crear", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Mercado Pago no respondió. Probá de nuevo en un rato." }, { status: 502 });
  }
}
