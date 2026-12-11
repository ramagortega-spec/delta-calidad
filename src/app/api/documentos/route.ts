// Emisión de documentos verificables: informe mensual del DT o carpeta de inspección.
// Guarda el hash de los registros que cubre; el QR del PDF lleva a /v/<id> para verificarlo.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { capasDePlanta, HASH_VERSION, hashRegistros, rangoMes, recolectar, resumir } from "@/lib/documentos";
import { diaAR } from "@/lib/agenda";

const MAX_DIAS = 366;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | { plantId?: string; kind?: string; mes?: string; desde?: string; hasta?: string }
    | null;
  const plantId = typeof body?.plantId === "string" ? body.plantId : "";
  const kind = body?.kind;
  if (kind !== "informe_dt" && kind !== "carpeta") {
    return NextResponse.json({ error: "Tipo de documento inválido" }, { status: 400 });
  }
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (kind === "informe_dt" && !canWrite(member.role)) {
    return NextResponse.json({ error: "Solo el DT o el dueño emiten el informe" }, { status: 403 });
  }

  let desde: string, hasta: string, desdeDia: string, hastaDia: string;
  try {
    if (kind === "informe_dt") {
      ({ desde, hasta, desdeDia, hastaDia } = rangoMes(String(body?.mes ?? "")));
    } else {
      const d = Date.parse(String(body?.desde ?? ""));
      const h = Date.parse(String(body?.hasta ?? ""));
      if (Number.isNaN(d) || Number.isNaN(h) || d > h) throw new Error();
      if (h - d > MAX_DIAS * 24 * 60 * 60 * 1000) throw new Error();
      desde = new Date(d).toISOString();
      hasta = new Date(h).toISOString();
      desdeDia = diaAR(desde);
      hastaDia = diaAR(hasta);
    }
  } catch {
    return NextResponse.json({ error: "Período inválido" }, { status: 400 });
  }

  try {
    const db = getSupabaseAdmin();
    const corte = new Date().toISOString();
    const [registros, capas] = await Promise.all([
      recolectar(db, plantId, desde, hasta, corte),
      capasDePlanta(db, plantId),
    ]);
    const { hash, cantidad } = hashRegistros(registros);
    const resumen = resumir(registros, desdeDia, hastaDia, capas);
    const { data, error } = await db
      .from("issued_documents")
      .insert({
        plant_id: plantId,
        kind,
        period_from: desde,
        period_to: hasta,
        issued_by: member.user.id,
        issued_by_name: member.displayName,
        issued_at: corte,
        content_hash: hash,
        record_count: cantidad,
        summary: { ...resumen, hashVersion: HASH_VERSION },
      })
      .select("*")
      .single();
    if (error || !data) throw error ?? new Error("sin datos");
    return NextResponse.json(data);
  } catch (e) {
    console.error("documentos:", e);
    return NextResponse.json({ error: "No se pudo emitir el documento" }, { status: 500 });
  }
}
