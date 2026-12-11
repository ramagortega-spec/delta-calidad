// Paso 2 de la carga por foto: el operario revisó (y si hizo falta corrigió) las filas que
// transcribió la IA y las confirma con su PIN. Recién acá se crean los registros, con
// origin = 'foto', referencia a la foto guardada y las mismas reglas y alertas que la carga manual.
import { NextResponse } from "next/server";
import { cargaFotoHabilitada, MENSAJE_FOTO_APAGADA } from "@/lib/flags";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { origenPin } from "@/lib/pin";
import {
  autenticar,
  CargaError,
  clean,
  fechaPapel,
  guardarLectura,
  validarLectura,
  type Lectura,
  type Resultado,
} from "@/lib/registros";

export const runtime = "nodejs";

const MAX_FILAS = 100;
const VIGENCIA_MS = 24 * 60 * 60 * 1000;

interface Fila extends Lectura {
  paperDate?: string | null;
  paperTime?: string | null;
  paperOperatorName?: string | null;
}

interface Body {
  plantSlug?: string;
  qrCode?: string;
  token?: string;
  pin?: string;
  dispositivo?: string;
  importId?: string;
  rows?: Fila[];
}

export async function POST(req: Request) {
  if (!cargaFotoHabilitada()) return NextResponse.json({ error: MENSAJE_FOTO_APAGADA }, { status: 403 });
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });

  try {
    const db = getSupabaseAdmin();
    const ctx = await autenticar(db, body, origenPin(req, body.dispositivo));

    const importId = clean(body.importId, 40);
    if (!/^[0-9a-f-]{36}$/i.test(importId)) throw new CargaError("Foto no encontrada.", 404);
    const { data: imp } = await db
      .from("photo_imports")
      .select("id, plant_id, checkpoint_id, status, created_at")
      .eq("id", importId)
      .single();
    if (!imp || imp.plant_id !== ctx.plant.id || imp.checkpoint_id !== ctx.cp.id) {
      throw new CargaError("Foto no encontrada.", 404);
    }
    if (imp.status !== "pendiente") throw new CargaError("Esta foto ya fue confirmada o descartada.", 409);
    if (Date.now() - Date.parse(imp.created_at) > VIGENCIA_MS) {
      throw new CargaError("La foto venció (más de 24 h). Sacala de nuevo.", 410);
    }

    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) throw new CargaError("No hay filas para guardar.");
    if (rows.length > MAX_FILAS) throw new CargaError(`Máximo ${MAX_FILAS} filas por foto.`);

    // 1) Validar TODO antes de escribir nada.
    const preparadas = [] as { fila: Fila; paperRecordedAt: string | null }[];
    for (const [i, fila] of rows.entries()) {
      try {
        const paperRecordedAt = fechaPapel(fila.paperDate, fila.paperTime);
        if (!paperRecordedAt) throw new CargaError("Falta la fecha de la planilla.");
        await validarLectura(ctx, fila);
        preparadas.push({ fila, paperRecordedAt });
      } catch (e) {
        if (e instanceof CargaError) throw new CargaError(`Fila ${i + 1}: ${e.message}`, e.status);
        throw e;
      }
    }

    // 2) Tomar la foto de forma atómica (evita doble confirmación).
    const { data: claimed } = await db
      .from("photo_imports")
      .update({ status: "confirmando", confirmed_by_operator_id: ctx.operatorId })
      .eq("id", importId)
      .eq("status", "pendiente")
      .select("id");
    if (!claimed || claimed.length === 0) throw new CargaError("Esta foto ya se está confirmando.", 409);

    // 3) Guardar con las mismas reglas que la carga manual (fuera de rango + CAPA automática).
    const resultados: Resultado[] = [];
    let fallo: string | null = null;
    for (const { fila, paperRecordedAt } of preparadas) {
      try {
        resultados.push(
          await guardarLectura(
            db,
            ctx,
            { ...fila, autoCreateCapa: true },
            {
              origin: "foto",
              photoImportId: importId,
              paperRecordedAt,
              paperOperatorName: clean(fila.paperOperatorName, 120) || null,
            }
          )
        );
      } catch (e) {
        fallo = e instanceof Error ? e.message : "error";
        break;
      }
    }

    await db
      .from("photo_imports")
      .update({
        status: fallo ? "confirmada_parcial" : "confirmada",
        confirmed_rows: rows,
        records_created: resultados.length,
        error_message: fallo,
      })
      .eq("id", importId);

    if (fallo) {
      return NextResponse.json(
        { error: `Se guardaron ${resultados.length} de ${rows.length} filas. Avisá al encargado.`, saved: resultados.length },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      operatorName: ctx.operatorName,
      saved: resultados.length,
      outOfRange: resultados.filter((r) => r.outOfRange).length,
      capasCreated: resultados.filter((r) => r.capaCreated).length,
    });
  } catch (e) {
    if (e instanceof CargaError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("planillas/confirmar:", e);
    return NextResponse.json({ error: "No se pudo guardar." }, { status: 500 });
  }
}
