// Cron diario de avisos por correo y WhatsApp (vercel.json). Encola el recordatorio de lo que falta
// cargar hoy y reintenta los avisos que fallaron en las últimas 24 h.
// Vercel manda "Authorization: Bearer <CRON_SECRET>"; sin ese secreto configurado no corre.
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { envVar } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { avisosHabilitados, despachar, encolarRecordatorios } from "@/lib/avisos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function autorizado(req: Request): boolean {
  const secret = envVar("CRON_SECRET");
  if (!secret || secret.length < 16) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!avisosHabilitados()) return NextResponse.json({ ok: true, apagado: true });
  const db = getSupabaseAdmin();
  try {
    const encolados = await encolarRecordatorios(db);
    const r = await despachar(db);
    return NextResponse.json({ ok: true, recordatorios: encolados.length, ...r });
  } catch (e) {
    console.error("Cron de avisos", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Falló el cron de avisos" }, { status: 500 });
  }
}
