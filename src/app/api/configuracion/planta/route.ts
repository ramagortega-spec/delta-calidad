// Datos de la planta que salen en el encabezado del tablero, la carpeta y el informe.
// El slug no cambia: está en la URL de cada QR impreso.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });

  const name = clean(body?.name, 120);
  if (!name) return NextResponse.json({ error: "Poné el nombre de la planta" }, { status: 400 });
  const fila = {
    name,
    location: clean(body?.location, 160) || null,
    rne: clean(body?.rne, 40) || null,
    technical_director: clean(body?.technicalDirector, 120) || null,
  };
  const { data, error } = await getSupabaseAdmin().from("plants").update(fila).eq("id", plantId).select("*").single();
  if (error || !data) return NextResponse.json({ error: "No se pudieron guardar los datos de la planta" }, { status: 500 });
  return NextResponse.json(data);
}
