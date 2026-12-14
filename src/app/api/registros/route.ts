// Única vía de carga manual de registros desde el QR.
// Valida la firma del QR y el PIN del operario en el servidor, recalcula el rango con los
// datos del punto de control (no confía en el cliente) y escribe con service role.
// La lógica vive en src/lib/registros.ts y es la misma que usa la carga por foto.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { origenPin } from "@/lib/pin";
import { autenticar, CargaError, COA_MAX_BYTES, guardarLectura, type ArchivoCoa, type Lectura } from "@/lib/registros";
import { VENTANA_CORRECCION_MIN } from "@/lib/correccion-operario";

interface Body extends Lectura {
  plantSlug?: string;
  qrCode?: string;
  token?: string;
  pin?: string;
  /** Id del teléfono (lo genera el navegador): el bloqueo por PIN equivocados es por teléfono. */
  dispositivo?: string;
}

async function archivo(form: FormData, campo: string, nombre: string): Promise<ArchivoCoa | null> {
  const file = form.get(campo);
  if (!(file instanceof Blob) || file.size === 0) return null;
  if (file.size > COA_MAX_BYTES) throw new CargaError(`${nombre} es muy pesado (máx. 4 MB).`, 413);
  return { bytes: Buffer.from(await file.arrayBuffer()), mediaType: file.type };
}

/**
 * JSON, o multipart cuando trae un archivo: campo "data" (el mismo JSON) y campo "coa" (foto o
 * PDF del COA en la recepción) o "evidencia" (foto del POES).
 */
async function leer(
  req: Request
): Promise<{ body: Body | null; coa: ArchivoCoa | null; evidencia: ArchivoCoa | null }> {
  const tipo = req.headers.get("content-type") ?? "";
  if (!tipo.startsWith("multipart/form-data")) {
    return { body: (await req.json().catch(() => null)) as Body | null, coa: null, evidencia: null };
  }
  const form = await req.formData().catch(() => null);
  if (!form) return { body: null, coa: null, evidencia: null };
  let body: Body | null = null;
  try {
    body = JSON.parse(String(form.get("data") ?? "")) as Body;
  } catch {
    return { body: null, coa: null, evidencia: null };
  }
  return { body, coa: await archivo(form, "coa", "El COA"), evidencia: await archivo(form, "evidencia", "La foto") };
}

export async function POST(req: Request) {
  try {
    const { body, coa, evidencia } = await leer(req);
    if (!body) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
    const db = getSupabaseAdmin();
    const ctx = await autenticar(db, body, origenPin(req, body.dispositivo));
    if (coa && ctx.cp.control_type !== "reception") {
      throw new CargaError("Solo la recepción lleva COA adjunto.");
    }
    if (evidencia && ctx.cp.control_type !== "poes") {
      throw new CargaError("Solo el POES lleva foto de evidencia.");
    }
    const r = await guardarLectura(db, ctx, body, { origin: "qr" }, coa, evidencia);
    const ahora = Date.now();
    return NextResponse.json({
      ok: true,
      duplicado: r.duplicado === true,
      operatorName: ctx.operatorName,
      recordedAt: new Date(ahora).toISOString(),
      // Para el botón "Corregir": el operario puede corregir su registro hasta esta hora.
      registro: r.registro ?? null,
      corregibleHasta: r.registro ? new Date(ahora + VENTANA_CORRECCION_MIN * 60_000).toISOString() : null,
    });
  } catch (e) {
    if (e instanceof CargaError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("registros:", e);
    return NextResponse.json({ error: "No se pudo guardar el registro." }, { status: 500 });
  }
}
