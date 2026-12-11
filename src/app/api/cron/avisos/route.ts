// Cron diario (vercel.json, 16 h de Argentina). Hace tres cosas, cada una con su interruptor:
// - Domingos: copia semanal de cada planta al bucket privado "respaldos" (RESPALDO_SEMANAL=true).
// - Encola el recordatorio de lo que falta cargar hoy y el de CAPAs vencidas, y reintenta los
//   avisos que fallaron en las últimas 24 h (solo con algún canal de avisos encendido).
// Vercel manda "Authorization: Bearer <CRON_SECRET>"; sin ese secreto configurado no corre.
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { envVar } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { avisosHabilitados, despachar, encolarCapasVencidas, encolarRecordatorios } from "@/lib/avisos";
import { respaldoSemanalHabilitado } from "@/lib/flags";
import { hacerRespaldos, tocaRespaldo } from "@/lib/respaldo";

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
  const db = getSupabaseAdmin();
  const out: Record<string, unknown> = { ok: true };
  let fallo = false;

  if (respaldoSemanalHabilitado() && tocaRespaldo()) {
    try {
      out.respaldo = await hacerRespaldos(db);
    } catch (e) {
      console.error("Copia semanal", e instanceof Error ? e.message : e);
      out.respaldo = { error: "Falló la copia semanal" };
      fallo = true;
    }
  }

  if (!avisosHabilitados()) return NextResponse.json({ ...out, avisos: "apagados" }, { status: fallo ? 500 : 200 });
  try {
    const encolados = await encolarRecordatorios(db);
    out.recordatorios = encolados.length;
  } catch (e) {
    console.error("Recordatorios", e instanceof Error ? e.message : e);
    fallo = true;
  }
  try {
    // Sin la migración 20261220 la base no acepta este tipo de aviso: se registra y sigue.
    out.capasVencidas = (await encolarCapasVencidas(db)).length;
  } catch (e) {
    console.error("CAPAs vencidas", e instanceof Error ? e.message : e);
  }
  try {
    Object.assign(out, await despachar(db));
  } catch (e) {
    console.error("Cron de avisos", e instanceof Error ? e.message : e);
    fallo = true;
  }
  if (fallo) return NextResponse.json({ ...out, error: "Falló parte del cron" }, { status: 500 });
  return NextResponse.json(out);
}
