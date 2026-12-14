// Ajustes > IA de la planta: la clave de API propia de la planta y qué funciones de IA usa.
// Solo el DT o el dueño ven y cambian esto. La clave nunca vuelve al navegador (solo los últimos
// 4 caracteres) y nunca se registra en los logs. Anthropic le cobra el uso a la cuenta de la planta.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import {
  cifrarClave,
  claveValida,
  comprobarClave,
  estadoIa,
  IaPlantaError,
  servidorListoParaClaves,
} from "@/lib/ia-planta";

export const runtime = "nodejs";

const SOLO_RESPONSABLES = "Solo el DT o el dueño de la planta ven y cambian la IA.";

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: SOLO_RESPONSABLES }, { status: 403 });
  const estado = await estadoIa(getSupabaseAdmin(), plantId);
  return NextResponse.json({ ...estado, servidorListo: servidorListoParaClaves() });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    plantId?: string;
    accion?: "guardar" | "funciones" | "borrar";
    clave?: string;
    coa?: boolean;
    foto?: boolean;
  } | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: SOLO_RESPONSABLES }, { status: 403 });
  const db = getSupabaseAdmin();

  try {
    if (body?.accion === "borrar") {
      const { error } = await db.from("plant_ia").delete().eq("plant_id", plantId);
      if (error) throw new IaPlantaError("No se pudo quitar la clave.", 500);
      return NextResponse.json(await estadoIa(db, plantId));
    }

    if (body?.accion === "funciones") {
      const actual = await estadoIa(db, plantId);
      if (!actual.clave) throw new IaPlantaError("Primero cargá la clave de API de la planta.");
      const { error } = await db
        .from("plant_ia")
        .update({
          coa_habilitada: body.coa === true,
          foto_habilitada: body.foto === true,
          actualizado_por: member.user.id,
          actualizado_en: new Date().toISOString(),
        })
        .eq("plant_id", plantId);
      if (error) throw new IaPlantaError("No se pudo guardar.", 500);
      return NextResponse.json(await estadoIa(db, plantId));
    }

    if (body?.accion === "guardar") {
      const clave = typeof body.clave === "string" ? body.clave.trim() : "";
      if (!claveValida(clave)) {
        throw new IaPlantaError("Eso no parece una clave de API de Anthropic: empieza con sk-ant- y no lleva espacios.");
      }
      if (!servidorListoParaClaves()) {
        throw new IaPlantaError("El servidor todavía no está preparado para guardar claves de IA. Avisale a Grapalia.", 503);
      }
      await comprobarClave(clave);
      const fila = {
        plant_id: plantId,
        proveedor: "anthropic",
        clave_cifrada: cifrarClave(clave, plantId),
        ultimos: clave.slice(-4),
        coa_habilitada: body.coa === true,
        foto_habilitada: body.foto === true,
        actualizado_por: member.user.id,
        actualizado_en: new Date().toISOString(),
      };
      const { error } = await db.from("plant_ia").upsert(fila, { onConflict: "plant_id" });
      if (error) {
        const sinTabla = error.code === "42P01" || error.code === "PGRST205";
        throw new IaPlantaError(
          sinTabla ? "Falta preparar la base para la IA de la planta. Avisale a Grapalia." : "No se pudo guardar la clave.",
          sinTabla ? 503 : 500
        );
      }
      return NextResponse.json(await estadoIa(db, plantId));
    }

    return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  } catch (e) {
    if (e instanceof IaPlantaError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("configuracion/ia: error inesperado");
    return NextResponse.json({ error: "No se pudo guardar." }, { status: 500 });
  }
}
