// Notificaciones de Mercado Pago (tema subscription_preapproval). Se verifica la firma con
// MERCADOPAGO_WEBHOOK_SECRET y el estado se lee siempre de la API, no del cuerpo recibido.
// Hay que responder 200 rápido (Mercado Pago reintenta si no).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { cobroConfigurado, estadoDesdeMp, firmaValida, leerSuscripcion } from "@/lib/mercadopago";

export async function POST(req: Request) {
  const url = new URL(req.url);
  const body = (await req.json().catch(() => null)) as { type?: string; data?: { id?: string } } | null;
  const tipo = body?.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const dataId = url.searchParams.get("data.id") ?? body?.data?.id ?? null;

  if (!firmaValida({ xSignature: req.headers.get("x-signature"), xRequestId: req.headers.get("x-request-id"), dataId })) {
    return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
  }
  if (tipo !== "subscription_preapproval" || !dataId || !cobroConfigurado()) return NextResponse.json({ ok: true });

  try {
    const s = await leerSuscripcion(dataId);
    const nuevo = estadoDesdeMp(s.status);
    const db = getSupabaseAdmin();
    const { data: p } = await db.from("plants").select("id, plan_estado").eq("mp_preapproval_id", s.id).maybeSingle();
    if (!p || !nuevo) return NextResponse.json({ ok: true });
    // La suscripción tiene que ser de esta planta.
    if (s.external_reference && s.external_reference !== p.id) {
      console.error("mercadopago: external_reference no coincide", s.id);
      return NextResponse.json({ ok: true });
    }
    if (nuevo !== p.plan_estado) {
      await db.from("plants").update({ plan_estado: nuevo, plan_actualizado: new Date().toISOString() }).eq("id", p.id);
    }
    await db.from("plan_eventos").insert({
      plant_id: p.id,
      origen: "mercadopago",
      estado: nuevo,
      mp_id: s.id,
      detalle: { status: s.status, via: "webhook" },
    });
  } catch (e) {
    console.error("mercadopago: webhook", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No se pudo procesar" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
