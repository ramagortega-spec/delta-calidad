// Enlaces del portal de proveedores, desde el panel.
//  GET ?plantId=  → enlaces y COAs recibidos (cualquier miembro).
//  POST { accion: "crear", plantId, proveedor, contacto?, dias? } → devuelve el enlace una sola vez.
//  POST { accion: "revocar", plantId, id }. Ambos para DT o dueño.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import { hashToken, nuevoToken } from "@/lib/inspeccion";
import { portalProveedoresHabilitado } from "@/lib/flags";
import { DIAS_LINK_PROVEEDOR, DIAS_LINK_PROVEEDOR_DEFECTO } from "@/lib/proveedores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const plantId = new URL(req.url).searchParams.get("plantId") ?? "";
  if (!UUID.test(plantId)) return err("Falta la planta");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  const db = getSupabaseAdmin();
  const desde = new Date(Date.now() - 60 * 86400_000).toISOString();
  const [{ data: links }, { data: coas }] = await Promise.all([
    db
      .from("proveedor_links")
      .select("id, proveedor, contacto, created_by_name, created_at, expires_at, revoked_at")
      .eq("plant_id", plantId)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("coas_previos")
      .select("id, proveedor, producto, lote, vencimiento, fecha_entrega, created_at")
      .eq("plant_id", plantId)
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const ids = (coas ?? []).map((c) => c.id);
  const { data: usados } = ids.length
    ? await db.from("reception_logs").select("coa_previo_id, recorded_at").in("coa_previo_id", ids)
    : { data: [] as { coa_previo_id: string; recorded_at: string }[] };
  const usadoEn = new Map((usados ?? []).map((u) => [u.coa_previo_id as string, u.recorded_at as string]));
  return NextResponse.json({
    habilitado: portalProveedoresHabilitado(),
    links: links ?? [],
    coas: (coas ?? []).map((c) => ({ ...c, recibidoEn: usadoEn.get(c.id) ?? null })),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const plantId = clean(body?.plantId, 40);
  if (!body || !UUID.test(plantId)) return err("Pedido inválido");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);
  const db = getSupabaseAdmin();

  if (body.accion === "revocar") {
    const id = clean(body.id, 40);
    if (!UUID.test(id)) return err("Pedido inválido");
    const { data, error } = await db
      .from("proveedor_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("plant_id", plantId)
      .is("revoked_at", null)
      .select("id");
    if (error) return err("No se pudo revocar", 500);
    if (!data?.length) return err("No se encontró o ya estaba revocado", 404);
    return NextResponse.json({ ok: true });
  }

  if (body.accion !== "crear") return err("Acción desconocida");
  if (!portalProveedoresHabilitado()) return err("El portal de proveedores no está habilitado.", 403);
  const proveedor = clean(body.proveedor, 160);
  if (!proveedor) return err("Indicá el proveedor");
  const diasPedidos = Number(body.dias);
  const dias = (DIAS_LINK_PROVEEDOR as readonly number[]).includes(diasPedidos) ? diasPedidos : DIAS_LINK_PROVEEDOR_DEFECTO;
  const token = nuevoToken();
  const { data, error } = await db
    .from("proveedor_links")
    .insert({
      plant_id: plantId,
      proveedor,
      contacto: clean(body.contacto, 160) || null,
      token_hash: hashToken(token),
      created_by: member.user.id,
      created_by_name: member.displayName,
      expires_at: new Date(Date.now() + dias * 86400_000).toISOString(),
    })
    .select("id, expires_at")
    .single();
  if (error || !data) return err("No se pudo crear el enlace", 500);
  return NextResponse.json({ id: data.id, expiresAt: data.expires_at, url: `${new URL(req.url).origin}/p/${token}` });
}
