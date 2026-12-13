// Comentarios de los usuarios.
// POST: desde el panel (con sesión; plantId opcional) o desde la pantalla del operario (QR firmado,
//       sin PIN). Guarda en la tabla comentarios y avisa por correo si está encendido. Se acepta
//       aunque la planta esté en solo lectura.
// GET:  lista para el dueño de Delta (correos de COMENTARIOS_ADMIN_EMAILS).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMembership, getSupabaseServer } from "@/lib/supabase-server";
import { verifyQr } from "@/lib/qr-token";
import { clean } from "@/lib/registros";
import {
  avisarComentario,
  comentariosRecientes,
  esAdminComentarios,
  faltaTablaComentarios,
  TIPOS_COMENTARIO,
  type Comentario,
  type TipoComentario,
} from "@/lib/comentarios";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const SIN_TABLA = "Los comentarios todavía no están habilitados. Escribinos por el contacto de la página de inicio.";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Pedido inválido");
  const mensaje = clean(body.mensaje, 4000);
  if (mensaje.length < 5) return fail("Contanos un poco más (al menos 5 letras).");
  const tipo: TipoComentario = TIPOS_COMENTARIO.includes(body.tipo as TipoComentario)
    ? (body.tipo as TipoComentario)
    : "otro";
  const pagina = clean(body.pagina, 200) || null;
  const db = getSupabaseAdmin();

  let fila: Omit<Comentario, "id" | "created_at">;
  let planta: string | null = null;

  if (typeof body.plantSlug === "string") {
    // Pantalla del operario: sin sesión, con el QR firmado del cartel.
    const plantSlug = clean(body.plantSlug, 100);
    const qrCode = clean(body.qrCode, 100);
    if (!verifyQr(plantSlug, qrCode, typeof body.token === "string" ? body.token : null)) {
      return fail("Este QR no es válido.", 403);
    }
    const { data: plant } = await db.from("plants").select("id, name").eq("slug", plantSlug).maybeSingle();
    if (!plant) return fail("Planta no encontrada.", 404);
    if ((await comentariosRecientes(db, "plant_id", plant.id)) >= 20) {
      return fail("Llegaron muchos comentarios de esta planta en la última hora. Probá más tarde.", 429);
    }
    planta = plant.name;
    fila = {
      plant_id: plant.id,
      user_id: null,
      autor: clean(body.nombre, 80) || null,
      email: null,
      origen: "operario",
      tipo,
      mensaje,
      pagina,
    };
  } else {
    const supa = await getSupabaseServer();
    const {
      data: { user },
    } = await supa.auth.getUser();
    if (!user) return fail("Iniciá sesión para mandar un comentario.", 401);
    if ((await comentariosRecientes(db, "user_id", user.id)) >= 10) {
      return fail("Mandaste muchos comentarios en la última hora. Probá más tarde.", 429);
    }
    const plantId = clean(body.plantId, 40);
    let plant_id: string | null = null;
    let autor: string | null = null;
    if (UUID.test(plantId)) {
      const member = await getMembership(plantId);
      if (member) {
        plant_id = plantId;
        autor = member.displayName;
        const { data: p } = await db.from("plants").select("name").eq("id", plantId).maybeSingle();
        planta = (p?.name as string | undefined) ?? null;
      }
    }
    fila = { plant_id, user_id: user.id, autor, email: user.email ?? null, origen: "panel", tipo, mensaje, pagina };
  }

  const { error } = await db.from("comentarios").insert(fila);
  if (error) {
    if (faltaTablaComentarios(error)) return fail(SIN_TABLA, 501);
    console.error("comentarios:", error.message);
    return fail("No se pudo guardar el comentario. Probá de nuevo.", 500);
  }
  await avisarComentario(fila, planta);
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const supa = await getSupabaseServer();
  const {
    data: { user },
  } = await supa.auth.getUser();
  if (!user) return fail("Iniciá sesión.", 401);
  if (!esAdminComentarios(user.email)) return fail("No tenés acceso a los comentarios.", 403);
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("comentarios")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) {
    if (faltaTablaComentarios(error)) return fail("Falta aplicar la migración 20261221_fin_prueba_y_comentarios.sql.", 501);
    return fail("No se pudieron leer los comentarios.", 500);
  }
  const ids = [...new Set((data ?? []).map((c) => c.plant_id).filter(Boolean))] as string[];
  const nombres: Record<string, string> = {};
  if (ids.length) {
    const { data: ps } = await db.from("plants").select("id, name").in("id", ids);
    for (const p of ps ?? []) nombres[p.id as string] = p.name as string;
  }
  return NextResponse.json({
    comentarios: (data ?? []).map((c) => ({ ...c, planta: c.plant_id ? (nombres[c.plant_id] ?? null) : null })),
  });
}
