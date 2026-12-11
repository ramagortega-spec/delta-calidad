// Correcciones de recepciones y registros BPM (DT o dueño). No modifica el registro: guarda aparte
// qué dato cambia (antes y después) o que el registro se anula, con motivo obligatorio y firma.
// Para temperaturas y POES sigue estando /api/enmiendas.
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import {
  CAMPOS_RECEPCION,
  faltaTablaCorrecciones,
  recepcionVigente,
  traerCorrecciones,
  type CampoCorregido,
  type FuenteCorreccion,
} from "@/lib/correcciones";
import type { BpmLog, ReceptionLog } from "@/lib/types";

interface Body {
  tipo?: "recepcion" | "bpm";
  registroId?: string;
  anula?: boolean;
  motivo?: string;
  /** Recepción: valores nuevos (solo los que cambian). */
  valores?: Record<string, unknown>;
  /** BPM: qué dato estaba mal y cuál es el correcto. */
  detalle?: string;
}

const clean = (s: unknown, max = 500) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Normaliza el valor nuevo de un campo de recepción; lanza un error con el mensaje para el DT. */
function valorRecepcion(campo: string, v: unknown): string | number | boolean | null {
  switch (campo) {
    case "lot":
    case "quantity":
    case "rejection_reason":
      return clean(v, 200) || null;
    case "expiry_date": {
      const s = clean(v, 10);
      if (!s) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) {
        throw new Error("Fecha de vencimiento inválida.");
      }
      return s;
    }
    case "recorded_temp": {
      if (v === null || v === "" || v === undefined) return null;
      const n = Number(String(v).replace(",", "."));
      if (!Number.isFinite(n) || n < -60 || n > 150) throw new Error("Ingresá una temperatura válida.");
      return n;
    }
    case "accepted":
      if (typeof v !== "boolean") throw new Error("Elegí si la recepción se acepta o se rechaza.");
      return v;
    default:
      throw new Error("Campo no corregible.");
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || (body.tipo !== "recepcion" && body.tipo !== "bpm") || !UUID.test(body.registroId ?? "")) {
    return fail("Pedido inválido");
  }
  const motivo = clean(body.motivo);
  if (motivo.length < 5) return fail("Escribí el motivo de la corrección.");
  const anula = body.anula === true;
  const source: FuenteCorreccion = body.tipo === "recepcion" ? "reception_logs" : "bpm_logs";

  const db = getSupabaseAdmin();
  const { data: original } = await db.from(source).select("*").eq("id", body.registroId!).maybeSingle();
  if (!original) return fail("Registro no encontrado.", 404);
  const member = await getMembership(original.plant_id as string);
  if (!member) return fail("No tenés acceso a esta planta.", 403);
  if (!canWrite(member.role)) return fail("Tu usuario es de solo lectura.", 403);
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), original.plant_id as string);
    if (bloqueo) return bloqueo;
  }

  const previas = await traerCorrecciones(db, source, [original.id as string]);
  if (previas.some((c) => c.anula)) return fail("Este registro ya está anulado.");

  const campos: CampoCorregido[] = [];
  if (!anula) {
    try {
      if (source === "reception_logs") {
        const vigente = recepcionVigente(original as ReceptionLog, previas) as unknown as Record<string, unknown>;
        const valores = body.valores ?? {};
        for (const { campo, etiqueta } of CAMPOS_RECEPCION) {
          if (!(campo in valores)) continue;
          const despues = valorRecepcion(campo, valores[campo]);
          const antes = (vigente[campo] ?? null) as CampoCorregido["antes"];
          if (despues !== antes) campos.push({ campo, etiqueta, antes, despues });
        }
        const decision = campos.find((c) => c.campo === "accepted")?.despues ?? vigente.accepted;
        const motivoRechazo =
          campos.find((c) => c.campo === "rejection_reason")?.despues ?? vigente.rejection_reason;
        if (decision === false && !motivoRechazo) throw new Error("Si se rechaza, indicá el motivo del rechazo.");
      } else {
        const detalle = clean(body.detalle, 1000);
        if (detalle.length < 3) throw new Error("Escribí qué dato estaba mal y cuál es el correcto.");
        campos.push({ campo: "detalle", etiqueta: "Dato corregido", antes: (original as BpmLog).resumen, despues: detalle });
      }
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Datos inválidos");
    }
    if (campos.length === 0) return fail("No cambiaste ningún dato.");
  }

  const { data, error } = await db
    .from("record_corrections")
    .insert({
      plant_id: original.plant_id,
      source,
      record_id: original.id,
      anula,
      campos,
      reason: motivo,
      created_by: member.user.id,
      created_by_name: member.displayName,
    })
    .select("*")
    .single();
  if (error) {
    if (faltaTablaCorrecciones(error)) {
      return fail("Falta aplicar la migración 20261220_mejoras_continuas.sql en Supabase.", 501);
    }
    console.error("correcciones:", error.message);
    return fail("No se pudo guardar la corrección.", 500);
  }
  return NextResponse.json({ correccion: data });
}
