// Usuarios del panel de una planta (DT, dueño, lectura). Reemplaza el alta por SQL.
// Alta: si el email no tiene usuario, se crea con una contraseña temporal que se muestra una
// sola vez a quien invita (no se guarda en ningún lado) y se le pide cambiarla al entrar.
// Si ya existe (por ejemplo, un DT con otras plantas), solo se le da acceso a esta.
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import type { MemberRole } from "@/lib/types";

const ROLES: MemberRole[] = ["dt", "dueno", "lectura"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 12 caracteres sin letras que se confunden (0/O, 1/l/I). */
function claveTemporal(): string {
  const abc = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 12; i++) s += abc[randomInt(abc.length)];
  return s;
}

export async function GET(req: Request) {
  const plantId = clean(new URL(req.url).searchParams.get("plantId"), 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const db = getSupabaseAdmin();
  // Solo lectura ve únicamente su propio usuario: los emails de los demás son del DT y el dueño.
  // (También evita que los usuarios de prueba que comparten la planta demo vean a los otros.)
  let consulta = db.from("plant_members").select("user_id, role, display_name").eq("plant_id", plantId);
  if (!canWrite(member.role)) consulta = consulta.eq("user_id", member.user.id);
  const { data, error } = await consulta;
  if (error) return NextResponse.json({ error: "No se pudieron leer los usuarios" }, { status: 500 });
  const usuarios = await Promise.all(
    (data ?? []).map(async (m) => {
      const { data: u } = await db.auth.admin.getUserById(m.user_id);
      return {
        userId: m.user_id as string,
        role: m.role as MemberRole,
        displayName: (m.display_name as string | null) ?? null,
        email: u?.user?.email ?? null,
        lastSignIn: u?.user?.last_sign_in_at ?? null,
        yo: m.user_id === member.user.id,
      };
    })
  );
  return NextResponse.json({ usuarios });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const plantId = clean(body?.plantId, 64);
  const member = plantId ? await getMembership(plantId) : null;
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  const db = getSupabaseAdmin();

  // Quitar acceso (no borra el usuario ni lo que firmó).
  const quitar = clean(body?.removeUserId, 64);
  if (quitar) {
    if (quitar === member.user.id) return NextResponse.json({ error: "No podés quitarte el acceso a vos mismo" }, { status: 400 });
    const { error } = await db.from("plant_members").delete().eq("plant_id", plantId).eq("user_id", quitar);
    if (error) return NextResponse.json({ error: "No se pudo quitar el acceso" }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const email = clean(body?.email, 200).toLowerCase();
  const role = body?.role as MemberRole;
  const displayName = clean(body?.displayName, 120);
  if (!EMAIL.test(email)) return NextResponse.json({ error: "Revisá el email" }, { status: 400 });
  if (!ROLES.includes(role)) return NextResponse.json({ error: "Elegí el rol" }, { status: 400 });

  const { data: plant } = await db.from("plants").select("slug").eq("id", plantId).single();
  if (!plant) return NextResponse.json({ error: "Planta no encontrada" }, { status: 404 });

  let temporal: string | null = claveTemporal();
  const { error: createErr } = await db.auth.admin.createUser({
    email,
    password: temporal,
    email_confirm: true,
    user_metadata: { must_change_password: true, display_name: displayName || null },
  });
  if (createErr) {
    // Ya tenía usuario: solo se le suma esta planta, con su contraseña de siempre.
    if (createErr.status === 422 || /already|registered|exists/i.test(createErr.message)) temporal = null;
    else {
      console.error("usuarios: createUser", createErr.message);
      return NextResponse.json({ error: "No se pudo crear el usuario" }, { status: 500 });
    }
  }
  const { error: addErr } = await db.rpc("add_plant_member", {
    p_plant_slug: plant.slug,
    p_email: email,
    p_role: role,
    p_display_name: displayName || null,
  });
  if (addErr) {
    console.error("usuarios: add_plant_member", addErr.message);
    return NextResponse.json({ error: "No se pudo dar acceso a la planta" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, temporal });
}
