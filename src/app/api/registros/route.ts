// Única vía de carga manual de registros desde el QR.
// Valida la firma del QR y el PIN del operario en el servidor, recalcula el rango con los
// datos del punto de control (no confía en el cliente) y escribe con service role.
// La lógica vive en src/lib/registros.ts y es la misma que usa la carga por foto.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { autenticar, CargaError, COA_MAX_BYTES, guardarLectura, type ArchivoCoa, type Lectura } from "@/lib/registros";

interface Body extends Lectura {
  plantSlug?: string;
  qrCode?: string;
  token?: string;
  pin?: string;
}

/**
 * JSON, o multipart cuando la recepción trae el COA: campo "data" (el mismo JSON) y campo
 * "coa" (foto o PDF).
 */
async function leer(req: Request): Promise<{ body: Body | null; coa: ArchivoCoa | null }> {
  const tipo = req.headers.get("content-type") ?? "";
  if (!tipo.startsWith("multipart/form-data")) {
    return { body: (await req.json().catch(() => null)) as Body | null, coa: null };
  }
  const form = await req.formData().catch(() => null);
  if (!form) return { body: null, coa: null };
  let body: Body | null = null;
  try {
    body = JSON.parse(String(form.get("data") ?? "")) as Body;
  } catch {
    return { body: null, coa: null };
  }
  const file = form.get("coa");
  if (!(file instanceof Blob) || file.size === 0) return { body, coa: null };
  if (file.size > COA_MAX_BYTES) throw new CargaError("El COA es muy pesado (máx. 4 MB).", 413);
  return { body, coa: { bytes: Buffer.from(await file.arrayBuffer()), mediaType: file.type } };
}

export async function POST(req: Request) {
  try {
    const { body, coa } = await leer(req);
    if (!body) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
    const db = getSupabaseAdmin();
    const ctx = await autenticar(db, body);
    if (coa && ctx.cp.control_type !== "reception") {
      throw new CargaError("Solo la recepción lleva COA adjunto.");
    }
    await guardarLectura(db, ctx, body, { origin: "qr" }, coa);
    return NextResponse.json({
      ok: true,
      operatorName: ctx.operatorName,
      recordedAt: new Date().toISOString(),
    });
  } catch (e) {
    if (e instanceof CargaError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("registros:", e);
    return NextResponse.json({ error: "No se pudo guardar el registro." }, { status: 500 });
  }
}
