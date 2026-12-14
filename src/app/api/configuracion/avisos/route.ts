// Destinatarios de los avisos por correo y WhatsApp de una planta: listar, dar de alta, editar,
// desactivar y mandar un mensaje de prueba. Cualquier miembro ve la lista y los últimos
// avisos; escribir exige rol DT o dueño.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean, SEVERITIES } from "@/lib/registros";
import { canalesHabilitados, enviarAviso, porCanal } from "@/lib/avisos";
import { normalizarCorreo } from "@/lib/correo";
import { PLANTILLAS, normalizarTelefono } from "@/lib/whatsapp";
import type { CapaSeverity } from "@/lib/types";

const COLS = "id, name, email, phone, desvios, severidad_minima, recordatorio, active, created_at";

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const db = getSupabaseAdmin();
  const [dest, ultimos] = await Promise.all([
    db.from("avisos_destinatarios").select(COLS).eq("plant_id", plantId).order("active", { ascending: false }).order("name"),
    db
      .from("avisos_enviados")
      .select("id, destinatario_id, canal, kind, status, error, created_at, sent_at")
      .eq("plant_id", plantId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (dest.error) console.error("Leer destinatarios de avisos", dest.error.code, dest.error.message);
  if (dest.error) return NextResponse.json({ error: "No se pudieron leer los destinatarios" }, { status: 500 });
  return NextResponse.json({
    canales: canalesHabilitados(),
    destinatarios: dest.data ?? [],
    ultimos: ultimos.data ?? [],
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    plantId?: string;
    accion?: "guardar" | "desactivar" | "probar";
    id?: string;
    name?: string;
    email?: string;
    phone?: string;
    desvios?: boolean;
    severidadMinima?: string;
    recordatorio?: boolean;
  } | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const db = getSupabaseAdmin();
  const id = clean(body?.id, 64);

  if (body?.accion === "desactivar") {
    if (!id) return NextResponse.json({ error: "Falta el destinatario" }, { status: 400 });
    const { error } = await db.from("avisos_destinatarios").update({ active: false }).eq("id", id).eq("plant_id", plantId);
    if (error) {
      console.error("Desactivar destinatario de avisos", error.code, error.message);
      return NextResponse.json({ error: "No se pudo desactivar" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (body?.accion === "probar") {
    const { data: d } = await db
      .from("avisos_destinatarios")
      .select("email, phone")
      .eq("id", id)
      .eq("plant_id", plantId)
      .eq("active", true)
      .maybeSingle();
    if (!d) return NextResponse.json({ error: "Destinatario no encontrado" }, { status: 404 });
    const destinos = porCanal(d);
    if (destinos.length === 0) {
      return NextResponse.json(
        { error: "No hay un canal de avisos configurado en el servidor para el correo o el número de este destinatario" },
        { status: 409 }
      );
    }
    const { data: plant } = await db.from("plants").select("name").eq("id", plantId).single();
    const params = [plant?.name ?? "la planta", "baja", "Mensaje de prueba de los avisos de Grapalia"];
    const fallas: string[] = [];
    const enviados: string[] = [];
    for (const { canal, destino } of destinos) {
      const r = await enviarAviso({ canal, kind: "desvio", destino, template: PLANTILLAS.desvio(), params });
      const nombre = canal === "correo" ? "El correo" : "WhatsApp";
      if (r.ok) enviados.push(canal);
      else fallas.push(`${nombre} no aceptó el mensaje: ${r.error}`);
    }
    if (enviados.length === 0) return NextResponse.json({ error: fallas.join(". ") }, { status: 502 });
    return NextResponse.json({ ok: true, enviados, fallas });
  }

  const name = clean(body?.name, 80);
  const emailTxt = typeof body?.email === "string" ? body.email.trim() : "";
  const phoneTxt = typeof body?.phone === "string" ? body.phone.trim() : "";
  const email = emailTxt ? normalizarCorreo(emailTxt) : null;
  const phone = phoneTxt ? normalizarTelefono(phoneTxt) : null;
  if (!name) return NextResponse.json({ error: "Poné el nombre" }, { status: 400 });
  if (!emailTxt && !phoneTxt) return NextResponse.json({ error: "Poné un correo, un WhatsApp o los dos" }, { status: 400 });
  if (emailTxt && !email) return NextResponse.json({ error: "Revisá el correo" }, { status: 400 });
  if (phoneTxt && !phone) {
    return NextResponse.json(
      { error: "Revisá el número: con código de país y sin 0 ni 15 (por ejemplo 5491123456789)" },
      { status: 400 }
    );
  }
  const sev = clean(body?.severidadMinima, 10) as CapaSeverity;
  const fila = {
    name,
    email,
    phone,
    desvios: body?.desvios !== false,
    severidad_minima: SEVERITIES.includes(sev) ? sev : "baja",
    recordatorio: body?.recordatorio !== false,
  };
  const q = id
    ? db.from("avisos_destinatarios").update(fila).eq("id", id).eq("plant_id", plantId).eq("active", true)
    : db.from("avisos_destinatarios").insert({ ...fila, plant_id: plantId, created_by: member.user.id });
  const { data, error } = await q.select(COLS).single();
  if (error || !data) {
    console.error("Guardar destinatario de avisos", error?.code, error?.message, error?.details, error?.hint);
    const repetido = error?.code === "23505";
    return NextResponse.json(
      { error: repetido ? "Ese correo o ese número ya recibe avisos de esta planta" : "No se pudo guardar el destinatario" },
      { status: repetido ? 409 : 500 }
    );
  }
  return NextResponse.json(data);
}
