// Operarios de la planta: listar, dar de alta con PIN y desactivar.
// No se reactivan: otro operario activo podría tener el mismo PIN y la firma quedaría ambigua
// (los PIN se guardan con sal y no se pueden comparar). Si vuelve, se le crea un alta nueva.
// Los PIN se guardan solo como hash bcrypt (función create_operator); nunca se devuelven ni se
// registran en logs. Exige rol DT o dueño para escribir; cualquier miembro puede ver la lista.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const { data, error } = await getSupabaseAdmin()
    .from("operators")
    .select("id, name, active, created_at")
    .eq("plant_id", plantId)
    .order("active", { ascending: false })
    .order("name");
  if (error) return NextResponse.json({ error: "No se pudieron leer los operarios" }, { status: 500 });
  return NextResponse.json({ operarios: data ?? [] });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | { plantId?: string; id?: string; name?: string; pin?: string; active?: boolean }
    | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const db = getSupabaseAdmin();

  // Desactivar uno existente.
  const id = clean(body?.id, 64);
  if (id) {
    const { data, error } = await db
      .from("operators")
      .update({ active: false })
      .eq("id", id)
      .eq("plant_id", plantId)
      .select("id, name, active, created_at")
      .single();
    if (error || !data) return NextResponse.json({ error: "No se pudo actualizar el operario" }, { status: 500 });
    return NextResponse.json(data);
  }

  const name = clean(body?.name, 80);
  const pin = typeof body?.pin === "string" ? body.pin : "";
  if (!name) return NextResponse.json({ error: "Poné el nombre del operario" }, { status: 400 });
  if (!/^[0-9]{4,6}$/.test(pin)) return NextResponse.json({ error: "El PIN tiene que tener de 4 a 6 números" }, { status: 400 });
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
    return NextResponse.json({ error: "Ese PIN es muy fácil de adivinar. Elegí otro." }, { status: 400 });
  }

  const { data: plant } = await db.from("plants").select("slug").eq("id", plantId).single();
  if (!plant) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });
  const { error } = await db.rpc("create_operator", { p_plant_slug: plant.slug, p_name: name, p_pin: pin });
  if (error) {
    const repetido = /ya lo usa/i.test(error.message);
    return NextResponse.json(
      { error: repetido ? "Ese PIN ya lo usa otro operario de la planta. Elegí otro." : "No se pudo crear el operario" },
      { status: repetido ? 409 : 500 }
    );
  }
  return NextResponse.json({ ok: true });
}
