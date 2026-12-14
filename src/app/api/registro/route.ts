// Alta de prueba gratis desde la web, sin SQL: crea el usuario, la planta con sus puntos de
// control según el rubro, y le da acceso como DT o dueño. Apagada salvo
// PRUEBA_GRATIS_HABILITADA=true. Límites contra abusos: 5 intentos por hora por IP y un tope
// diario global (ALTAS_MAX_DIA, 40 por defecto). La IP y el email se guardan solo como hash.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { clean } from "@/lib/registros";
import { envVar } from "@/lib/env";
import { pruebaDias, pruebaGratisHabilitada, pruebaPlantaDemo } from "@/lib/flags";
import { codigoQr, conMeta } from "@/lib/puntos";
import { esRubro, plantilla, RUBROS } from "@/lib/plantillas";
import { LEGAL_VERSION } from "@/lib/legal";
import type { MemberRole } from "@/lib/types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POR_HORA_IP = 5;

function hash(valor: string): string {
  const secreto = envVar("QR_SIGNING_SECRET");
  return secreto
    ? createHmac("sha256", secreto).update(`alta:${valor}`).digest("hex")
    : createHash("sha256").update(`alta:${valor}`).digest("hex");
}

function slugBase(nombre: string): string {
  const s = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "planta";
}

function maxPorDia(): number {
  const n = Math.round(Number(envVar("ALTAS_MAX_DIA") ?? 40));
  return Number.isFinite(n) && n > 0 ? n : 40;
}

export async function POST(req: Request) {
  if (!pruebaGratisHabilitada()) {
    return NextResponse.json({ error: "El alta desde la web no está habilitada todavía." }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  // Campo trampa: las personas no lo ven, los robots lo completan.
  if (clean(body?.sitio, 200)) return NextResponse.json({ error: "No se pudo crear la cuenta" }, { status: 400 });

  const nombre = clean(body?.nombre, 120);
  const email = clean(body?.email, 200).toLowerCase();
  const password = typeof body?.password === "string" ? body.password : "";
  const planta = clean(body?.planta, 120);
  const ubicacion = clean(body?.ubicacion, 120);
  const rubro = body?.rubro;
  const rol: MemberRole = body?.rol === "dueno" ? "dueno" : "dt";

  if (!nombre) return NextResponse.json({ error: "Poné tu nombre" }, { status: 400 });
  if (!EMAIL.test(email)) return NextResponse.json({ error: "Revisá el email" }, { status: 400 });
  if (password.length < 10 || password.length > 72) {
    return NextResponse.json({ error: "La contraseña tiene que tener entre 10 y 72 caracteres" }, { status: 400 });
  }
  if (!planta) return NextResponse.json({ error: "Poné el nombre de la planta" }, { status: 400 });
  if (!esRubro(rubro)) return NextResponse.json({ error: "Elegí el rubro" }, { status: 400 });
  if (body?.acepta !== true) {
    return NextResponse.json({ error: "Para crear la cuenta tenés que aceptar los Términos y la Política de privacidad" }, { status: 400 });
  }
  // Constancia de aceptación: versión del texto y hora del servidor.
  const terminos = { terminos_version: LEGAL_VERSION, terminos_aceptados_en: new Date().toISOString() };

  const db = getSupabaseAdmin();

  // Límites contra abusos.
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "sin-ip";
  const ipHash = hash(ip);
  const haceUnaHora = new Date(Date.now() - 3600_000).toISOString();
  const haceUnDia = new Date(Date.now() - 86400_000).toISOString();
  const [{ count: porIp }, { count: hoy }] = await Promise.all([
    db.from("altas_intentos").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", haceUnaHora),
    db.from("altas_intentos").select("id", { count: "exact", head: true }).eq("ok", true).gte("created_at", haceUnDia),
  ]);
  if ((porIp ?? 0) >= POR_HORA_IP) {
    return NextResponse.json({ error: "Demasiados intentos. Probá de nuevo en una hora." }, { status: 429 });
  }
  if ((hoy ?? 0) >= maxPorDia()) {
    return NextResponse.json(
      { error: "Hoy ya se abrieron muchas cuentas de prueba. Probá de nuevo mañana o escribinos y te damos de alta a mano." },
      { status: 429 }
    );
  }
  const { data: intento } = await db
    .from("altas_intentos")
    .insert({ ip_hash: ipHash, email_hash: hash(email), ok: false })
    .select("id")
    .single();

  // 1. Usuario. Si el email ya existe, no se toca: que ingrese con su contraseña.
  const { data: creado, error: userErr } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: nombre, origen: "prueba", ...terminos },
  });
  if (userErr || !creado?.user) {
    const existe = userErr?.status === 422 || /already|registered|exists/i.test(userErr?.message ?? "");
    if (!existe) console.error("registro: createUser", userErr?.message);
    return NextResponse.json(
      {
        error: existe
          ? "Ese email ya tiene usuario en Grapalia. Ingresá con tu contraseña."
          : "No se pudo crear el usuario. Probá de nuevo.",
      },
      { status: existe ? 409 : 500 }
    );
  }
  const userId = creado.user.id;

  // 2. Planta, acceso y puntos de control. Si algo falla, se deshace lo creado.
  const pruebaHasta = new Date(Date.now() + pruebaDias() * 86400_000).toISOString();
  const slug = `${slugBase(planta)}-${randomBytes(3).toString("hex")}`;
  let plantId: string | null = null;
  try {
    const { data: p, error: pErr } = await db
      .from("plants")
      .insert({
        slug,
        name: planta,
        location: ubicacion || null,
        technical_director: rol === "dt" ? nombre : null,
        rubro,
        plan_estado: "prueba",
        prueba_hasta: pruebaHasta,
        plan_actualizado: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (pErr || !p) throw new Error(`planta: ${pErr?.message}`);
    plantId = p.id as string;

    const { error: mErr } = await db
      .from("plant_members")
      .insert({ plant_id: plantId, user_id: userId, role: rol, display_name: nombre });
    if (mErr) throw new Error(`miembro: ${mErr.message}`);

    const usados = new Set<string>();
    const filas = plantilla(rubro).map((pt) => {
      const base = codigoQr(pt.tipo, pt.name);
      let codigo = base;
      for (let n = 2; usados.has(codigo); n++) codigo = `${base}-${n}`;
      usados.add(codigo);
      const meta = conMeta(pt.tipo);
      return {
        plant_id: plantId,
        qr_code: codigo,
        name: pt.name,
        control_type: pt.tipo,
        min_temp: pt.min ?? null,
        max_temp: pt.max ?? null,
        checklist_items: pt.items ?? [],
        daily_target: meta ? Math.max(1, pt.target ?? 1) : 0,
        frequency: pt.frequency ?? "diaria",
        active: true,
      };
    });
    const { error: cErr } = await db.from("checkpoints").insert(filas);
    if (cErr) throw new Error(`puntos: ${cErr.message}`);
  } catch (e) {
    console.error("registro:", e instanceof Error ? e.message : e);
    if (plantId) {
      await db.from("checkpoints").delete().eq("plant_id", plantId);
      await db.from("plant_members").delete().eq("plant_id", plantId);
      await db.from("plants").delete().eq("id", plantId);
    }
    await db.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: "No se pudo crear la planta. Probá de nuevo." }, { status: 500 });
  }

  // 3. Planta de ejemplo (solo lectura), si está configurada. Si falla, no frena el alta.
  const demo = pruebaPlantaDemo();
  if (demo) {
    const { data: d } = await db.from("plants").select("id").eq("slug", demo).maybeSingle();
    if (d) {
      const { error } = await db
        .from("plant_members")
        .insert({ plant_id: d.id, user_id: userId, role: "lectura", display_name: nombre });
      if (error) console.error("registro: demo", error.message);
    }
  }

  await db.from("plan_eventos").insert({
    plant_id: plantId,
    origen: "alta",
    estado: "prueba",
    detalle: {
      rubro,
      rol,
      prueba_hasta: pruebaHasta,
      rubro_nombre: RUBROS.find((r) => r.id === rubro)?.nombre,
      ...terminos,
    },
  });
  if (intento?.id) await db.from("altas_intentos").update({ ok: true }).eq("id", intento.id);

  return NextResponse.json({ ok: true, slug, pruebaHasta });
}
