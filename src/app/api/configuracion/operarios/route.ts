// Operarios de la planta: listar, dar de alta con PIN, cambiarle el PIN y desactivar.
// Cambiar el PIN (si lo olvidó o lo compartió) mantiene el mismo operario y su historial; queda la
// fecha y quién lo cambió (función cambiar_pin_operario, migración 20261219_pin_por_telefono.sql).
// No se reactivan: otro operario activo podría tener el mismo PIN y la firma quedaría ambigua
// (los PIN se guardan con sal y no se pueden comparar). Si vuelve, se le crea un alta nueva.
// Los PIN se guardan solo como hash bcrypt (función create_operator); nunca se devuelven ni se
// registran en logs. Exige rol DT o dueño para escribir; cualquier miembro puede ver la lista.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { faltaFuncion } from "@/lib/pin";

/** PIN válido y no trivial. Devuelve el error o null. */
function errorPin(pin: string): string | null {
  if (!/^[0-9]{4,6}$/.test(pin)) return "El PIN tiene que tener de 4 a 6 números";
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
    return "Ese PIN es muy fácil de adivinar. Elegí otro.";
  }
  return null;
}

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const leer = (cols: string) =>
    getSupabaseAdmin()
      .from("operators")
      .select(cols)
      .eq("plant_id", plantId)
      .order("active", { ascending: false })
      .order("name");
  let { data, error } = await leer("id, name, active, created_at, pin_changed_at");
  // Sin la migración 20261219 todavía no existe pin_changed_at.
  if (error) ({ data, error } = await leer("id, name, active, created_at"));
  if (error) return NextResponse.json({ error: "No se pudieron leer los operarios" }, { status: 500 });
  return NextResponse.json({ operarios: data ?? [] });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | { plantId?: string; id?: string; name?: string; pin?: string; active?: boolean; accion?: string }
    | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const db = getSupabaseAdmin();

  const id = clean(body?.id, 64);

  // Cambiar el PIN de un operario activo: sigue siendo el mismo operario, con su historial.
  if (id && body?.accion === "cambiar_pin") {
    const pin = typeof body?.pin === "string" ? body.pin : "";
    const malo = errorPin(pin);
    if (malo) return NextResponse.json({ error: malo }, { status: 400 });
    const { error } = await db.rpc("cambiar_pin_operario", {
      p_plant_id: plantId,
      p_operator_id: id,
      p_pin: pin,
      p_user: member.user.id,
    });
    if (error) {
      if (faltaFuncion(error)) {
        return NextResponse.json(
          { error: "Para cambiar el PIN falta aplicar la migración 20261219_pin_por_telefono.sql en Supabase." },
          { status: 501 }
        );
      }
      if (/ya lo usa/i.test(error.message)) {
        return NextResponse.json({ error: "Ese PIN ya lo usa otro operario de la planta. Elegí otro." }, { status: 409 });
      }
      if (/no encontrado|desactivado/i.test(error.message)) {
        return NextResponse.json({ error: "El operario no existe o está desactivado." }, { status: 404 });
      }
      return NextResponse.json({ error: "No se pudo cambiar el PIN" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // Desactivar uno existente.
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
  const malo = errorPin(pin);
  if (malo) return NextResponse.json({ error: malo }, { status: 400 });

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
