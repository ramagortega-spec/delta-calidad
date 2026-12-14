// Aviso por correo antes de que termine la prueba gratis: 7 días antes y 1 día antes. Va al DT y
// al dueño de la planta (sus correos de usuario). Corre en el cron diario y solo si el correo está
// encendido (AVISOS_CORREO_HABILITADOS y Resend). Cada aviso queda en plan_eventos (origen
// "aviso"), que evita mandarlo dos veces. Solo servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { diaAR } from "@/lib/agenda";
import { correoSimple, urlDelta } from "@/lib/avisos-texto";
import { correoHabilitado, enviarCorreo } from "@/lib/correo";
import { acceso, DIAS_GRACIA } from "@/lib/plan-acceso";

export const DIAS_AVISO = [7, 1] as const;

/** Días de calendario (Argentina) entre hoy y la fecha dada. */
export function diasHasta(iso: string, ahora: Date = new Date()): number {
  const a = Date.parse(`${diaAR(ahora)}T00:00:00Z`);
  const b = Date.parse(`${diaAR(iso)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

const fechaLarga = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Argentina/Buenos_Aires",
  });

export function textoAvisoPrueba(planta: string, dias: number, pruebaHasta: string, base: string | null) {
  const graciaHasta = acceso({ plan_estado: "prueba", prueba_hasta: pruebaHasta }).graciaHasta ?? pruebaHasta;
  const cuando = dias === 1 ? "mañana" : `en ${dias} días`;
  return correoSimple(
    `Grapalia: la prueba gratis de ${planta} termina ${cuando}`,
    [
      `La prueba gratis de Grapalia en ${planta} termina ${cuando}, el ${fechaLarga(pruebaHasta)}.`,
      `Después tenés ${DIAS_GRACIA} días más para seguir cargando sin cortes, hasta el ${fechaLarga(graciaHasta)}. Si para entonces no contrataste el plan, Grapalia queda en solo lectura: vas a poder ver y exportar todos tus registros, pero no cargar nuevos.`,
      "Podés contratar el plan desde Grapalia, en Plan.",
    ],
    base ? { url: `${base}/plan`, texto: "Ver el plan" } : null,
    "Recibís este correo porque sos DT o dueño de esta planta en Grapalia."
  );
}

/** Manda los avisos que tocan hoy. Devuelve cuántos correos salieron. */
export async function avisarFinDePrueba(db: SupabaseClient, ahora: Date = new Date()): Promise<number> {
  if (!correoHabilitado()) return 0;
  const desde = new Date(ahora.getTime() - 86_400_000).toISOString();
  const hasta = new Date(ahora.getTime() + 9 * 86_400_000).toISOString();
  const { data: plantas, error } = await db
    .from("plants")
    .select("id, name, plan_estado, prueba_hasta")
    .in("plan_estado", ["prueba", "pendiente"])
    .gte("prueba_hasta", desde)
    .lte("prueba_hasta", hasta);
  if (error) throw error;
  const base = urlDelta();
  let enviados = 0;
  for (const p of plantas ?? []) {
    const dias = diasHasta(p.prueba_hasta as string, ahora);
    if (!(DIAS_AVISO as readonly number[]).includes(dias)) continue;
    const estado = `fin_prueba_${dias}`;
    const { count } = await db
      .from("plan_eventos")
      .select("id", { count: "exact", head: true })
      .eq("plant_id", p.id)
      .eq("origen", "aviso")
      .eq("estado", estado);
    if ((count ?? 0) > 0) continue;
    // Se anota antes de mandar: si falla la anotación (por ejemplo, sin la migración), no se manda,
    // para no repetir el correo todos los días.
    const { error: evErr } = await db
      .from("plan_eventos")
      .insert({ plant_id: p.id, origen: "aviso", estado, detalle: { prueba_hasta: p.prueba_hasta } });
    if (evErr) {
      console.error("Aviso de fin de prueba", p.id, evErr.message);
      continue;
    }
    const { data: miembros } = await db
      .from("plant_members")
      .select("user_id")
      .eq("plant_id", p.id)
      .in("role", ["dt", "dueno"]);
    const correos = new Set<string>();
    for (const m of miembros ?? []) {
      const { data } = await db.auth.admin.getUserById(m.user_id as string);
      if (data?.user?.email) correos.add(data.user.email.toLowerCase());
    }
    const msg = textoAvisoPrueba(String(p.name ?? "tu planta"), dias, p.prueba_hasta as string, base);
    for (const to of correos) {
      const r = await enviarCorreo({ to, ...msg, claveIdempotencia: `${estado}-${p.id}-${to}` });
      if (r.ok) enviados++;
      else console.error("Aviso de fin de prueba", p.id, r.error);
    }
  }
  return enviados;
}
