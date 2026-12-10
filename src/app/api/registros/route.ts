// Única vía de carga manual de registros desde el QR.
// Valida la firma del QR y el PIN del operario en el servidor, recalcula el rango con los
// datos del punto de control (no confía en el cliente) y escribe con service role.
// La lógica vive en src/lib/registros.ts y es la misma que usa la carga por foto.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { autenticar, CargaError, guardarLectura, type Lectura } from "@/lib/registros";

interface Body extends Lectura {
  plantSlug?: string;
  qrCode?: string;
  token?: string;
  pin?: string;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });

  try {
    const db = getSupabaseAdmin();
    const ctx = await autenticar(db, body);
    await guardarLectura(db, ctx, body, { origin: "qr" });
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
