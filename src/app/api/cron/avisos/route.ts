// Cron diario (vercel.json, 16 h de Argentina). Hace estas cosas, cada una con su interruptor:
// - Siempre: una consulta liviana a la base, para que el plan gratis de Supabase no pause el
//   proyecto por falta de actividad (lo pausa tras una semana con poca actividad).
// - Domingos: copia semanal de cada planta al bucket privado "respaldos" (RESPALDO_SEMANAL=true) y,
//   con RESPALDO_GITHUB_REPO y RESPALDO_GITHUB_TOKEN, también a un repositorio privado de GitHub.
// - Avisa por correo al DT y al dueño 7 días y 1 día antes de que termine la prueba gratis.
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
import { avisarFinDePrueba } from "@/lib/aviso-prueba";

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

  // Mantener activa la base (plan gratis de Supabase). No depende de ningún interruptor.
  try {
    const { error } = await db.from("plants").select("id", { head: true, count: "exact" }).limit(1);
    if (error) throw error;
    out.baseActiva = true;
  } catch (e) {
    console.error("Consulta para mantener activa la base", e instanceof Error ? e.message : e);
    out.baseActiva = false;
  }

  if (respaldoSemanalHabilitado() && tocaRespaldo()) {
    try {
      out.respaldo = await hacerRespaldos(db);
    } catch (e) {
      console.error("Copia semanal", e instanceof Error ? e.message : e);
      out.respaldo = { error: "Falló la copia semanal" };
      fallo = true;
    }
  }

  // Aviso de fin de la prueba gratis (7 y 1 día antes). Solo con el correo encendido.
  try {
    out.finDePrueba = await avisarFinDePrueba(db);
  } catch (e) {
    console.error("Aviso de fin de prueba", e instanceof Error ? e.message : e);
    fallo = true;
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
