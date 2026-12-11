// Datos del informe mensual del DT: cumplimiento por punto de control, desvíos, recepciones,
// CAPAs y bitácora del DT. Exige login y ser miembro de la planta.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership } from "@/lib/supabase-server";
import { capasDePlanta, rangoMes, recolectar, resumir } from "@/lib/documentos";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const plantId = sp.get("plant") ?? "";
  const mes = sp.get("mes") ?? "";
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  let rango;
  try {
    rango = rangoMes(mes);
  } catch {
    return NextResponse.json({ error: "Mes inválido" }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();
    const corte = new Date().toISOString();
    const [registros, capas] = await Promise.all([
      recolectar(db, plantId, rango.desde, rango.hasta, corte),
      capasDePlanta(db, plantId),
    ]);
    const resumen = resumir(registros, rango.desdeDia, rango.hastaDia, capas);
    const actividades = [...registros.activities].sort((a, b) =>
      a.activity_date === b.activity_date ? (a.created_at < b.created_at ? -1 : 1) : a.activity_date < b.activity_date ? -1 : 1
    );
    const capasPendientes = capas
      .filter((c) => c.status !== "cerrada")
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    return NextResponse.json({ resumen, actividades, capasPendientes });
  } catch (e) {
    console.error("informe:", e);
    return NextResponse.json({ error: "No se pudo armar el informe" }, { status: 500 });
  }
}
