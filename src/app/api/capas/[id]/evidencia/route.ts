// Fotos de evidencia de un desvío (por ejemplo, al cerrarlo): GET lista, POST sube una foto
// (multipart: "foto" y "nota"). Se guarda su SHA-256 y no se pueden borrar. DT o dueño.
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean, COA_MAX_BYTES, EVIDENCIA_TIPOS } from "@/lib/registros";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_POR_DESVIO = 10;

async function capaDe(id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await getSupabaseAdmin().from("capas").select("id, plant_id").eq("id", id).maybeSingle();
  return data as { id: string; plant_id: string } | null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const capa = await capaDe(id);
  if (!capa) return NextResponse.json({ error: "Desvío no encontrado" }, { status: 404 });
  const member = await getMembership(capa.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  const { data } = await getSupabaseAdmin()
    .from("capa_evidencias")
    .select("id, sha256, nota, subida_por_nombre, created_at")
    .eq("capa_id", id)
    .order("created_at");
  return NextResponse.json({ fotos: data ?? [] });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const capa = await capaDe(id);
  if (!capa) return NextResponse.json({ error: "Desvío no encontrado" }, { status: 404 });
  const member = await getMembership(capa.plant_id);
  if (!member) return NextResponse.json({ error: "No tenés acceso a esta planta" }, { status: 403 });
  if (!canWrite(member.role)) return NextResponse.json({ error: "Tu usuario es de solo lectura" }, { status: 403 });
  {
    const bloqueo = await bloqueoPlan(getSupabaseAdmin(), capa.plant_id);
    if (bloqueo) return bloqueo;
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("foto");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "Elegí una foto" }, { status: 400 });
  const ext = EVIDENCIA_TIPOS[file.type];
  if (!ext) return NextResponse.json({ error: "La foto tiene que ser JPG, PNG o WEBP" }, { status: 400 });
  if (file.size > COA_MAX_BYTES) return NextResponse.json({ error: "La foto es muy pesada (máx. 4 MB)" }, { status: 413 });

  const db = getSupabaseAdmin();
  const { count } = await db.from("capa_evidencias").select("id", { count: "exact", head: true }).eq("capa_id", id);
  if ((count ?? 0) >= MAX_POR_DESVIO) {
    return NextResponse.json({ error: `Cada desvío admite hasta ${MAX_POR_DESVIO} fotos` }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const sha = createHash("sha256").update(bytes).digest("hex");
  const path = `${capa.plant_id}/capas/${id}/${randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage.from("evidencias").upload(path, bytes, { contentType: file.type, upsert: false });
  if (upErr) return NextResponse.json({ error: "No se pudo guardar la foto" }, { status: 500 });
  const { data, error } = await db
    .from("capa_evidencias")
    .insert({
      plant_id: capa.plant_id,
      capa_id: id,
      path,
      sha256: sha,
      media_type: file.type,
      nota: clean(form?.get("nota"), 300) || null,
      subida_por: member.user.id,
      subida_por_nombre: member.displayName,
    })
    .select("id, sha256, nota, subida_por_nombre, created_at")
    .single();
  if (error || !data) {
    await db.storage.from("evidencias").remove([path]);
    return NextResponse.json({ error: "No se pudo guardar la foto" }, { status: 500 });
  }
  return NextResponse.json(data);
}
