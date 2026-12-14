// Plan HACCP liviano. Todo POST con { accion, plantId, ... }, solo DT o dueño:
//  - "guardar": agrega o edita un peligro (con las respuestas al árbol del Codex y, si es PCC,
//    su límite, monitoreo, punto de control, acción correctiva y verificación).
//  - "quitar": saca un peligro del plan (no se borra: queda con activo = false).
//  - "plantilla": agrega los peligros sugeridos para un rubro (el DT los revisa).
//  - "aprobar": guarda una versión fija del plan con su SHA-256 y quién la aprobó.
// Sin la migración 20261226 responde que falta aplicarla.
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { bloqueoPlan } from "@/lib/plan-acceso-servidor";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { canWrite, getMembership } from "@/lib/supabase-server";
import { clean } from "@/lib/registros";
import {
  arbol,
  contenidoPlan,
  textoEstable,
  plantillaHaccp,
  respuestasUsadas,
  RUBROS_HACCP,
  type PeligroHaccp,
  type RubroHaccp,
  type TipoPeligro,
} from "@/lib/haccp";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS: TipoPeligro[] = ["biologico", "quimico", "fisico", "alergeno"];
const MAX_PELIGROS = 200;
const FALTA_MIGRACION = "Falta aplicar la migración 20261226_plan_haccp.sql en Supabase.";

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const sinTabla = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const bool = (v: unknown) => (v === true ? true : v === false ? false : null);
const nivel = (v: unknown) => {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 ? n : null;
};
const texto = (v: unknown, max = 500) => clean(v, max) || null;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err("Pedido inválido");
  const plantId = clean(body.plantId, 40);
  if (!UUID.test(plantId)) return err("Falta la planta");
  const member = await getMembership(plantId);
  if (!member) return err("No tenés acceso a esta planta", 403);
  if (!canWrite(member.role)) return err("Tu usuario es de solo lectura", 403);
  const db = getSupabaseAdmin();
  {
    const bloqueo = await bloqueoPlan(db, plantId);
    if (bloqueo) return bloqueo;
  }
  const autor = { actualizado_por: member.user.id, actualizado_por_nombre: member.displayName };
  const accion = body.accion;

  if (accion === "guardar") {
    const p = (body.peligro ?? {}) as Record<string, unknown>;
    const id = clean(p.id, 40);
    const etapa = clean(p.etapa, 120);
    const peligro = clean(p.peligro, 300);
    const tipo = TIPOS.includes(p.tipo as TipoPeligro) ? (p.tipo as TipoPeligro) : null;
    const severidad = nivel(p.severidad);
    const probabilidad = nivel(p.probabilidad);
    if (!etapa || !peligro || !tipo || !severidad || !probabilidad)
      return err("Completá etapa, tipo de peligro, peligro, severidad y probabilidad");
    const r = respuestasUsadas({ p1: bool(p.p1), p2: bool(p.p2), p3: bool(p.p3), p4: bool(p.p4) });
    const esPcc = arbol(r).pcc === true;
    const checkpointId = clean(p.checkpointId, 40);
    if (checkpointId && !UUID.test(checkpointId)) return err("Punto de control inválido");
    if (esPcc && checkpointId) {
      const { data: cp } = await db.from("checkpoints").select("id").eq("id", checkpointId).eq("plant_id", plantId).maybeSingle();
      if (!cp) return err("El punto de control no es de esta planta");
    }
    const orden = Number.isFinite(Number(p.orden)) ? Math.max(0, Math.min(9999, Math.round(Number(p.orden)))) : 0;
    const fila = {
      producto: clean(p.producto, 120),
      etapa,
      orden,
      tipo,
      peligro,
      severidad,
      probabilidad,
      medida_control: texto(p.medidaControl),
      ...r,
      es_pcc: esPcc,
      // Lo propio del PCC se guarda solo si el árbol dice que es PCC.
      pcc_codigo: esPcc ? clean(p.pccCodigo, 20) || null : null,
      limite_critico: esPcc ? texto(p.limiteCritico) : null,
      checkpoint_id: esPcc && checkpointId ? checkpointId : null,
      monitoreo: esPcc ? texto(p.monitoreo) : null,
      accion_correctiva: esPcc ? texto(p.accionCorrectiva) : null,
      verificacion: esPcc ? texto(p.verificacion) : null,
      ...autor,
    };
    if (esPcc && !fila.limite_critico) return err("Un PCC necesita su límite crítico");

    if (id) {
      if (!UUID.test(id)) return err("Pedido inválido");
      const { data, error } = await db
        .from("haccp_peligros")
        .update(fila)
        .eq("id", id)
        .eq("plant_id", plantId)
        .eq("activo", true)
        .select("id");
      if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
      if (error) return err("No se pudo guardar el peligro", 500);
      if (!data?.length) return err("No se encontró el peligro", 404);
      return NextResponse.json({ id });
    }
    const { count, error: cErr } = await db
      .from("haccp_peligros")
      .select("id", { count: "exact", head: true })
      .eq("plant_id", plantId)
      .eq("activo", true);
    if (sinTabla(cErr)) return err(FALTA_MIGRACION, 409);
    if ((count ?? 0) >= MAX_PELIGROS) return err(`El plan admite hasta ${MAX_PELIGROS} peligros`);
    const { data, error } = await db.from("haccp_peligros").insert({ ...fila, plant_id: plantId }).select("id").single();
    if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
    if (error || !data) return err("No se pudo guardar el peligro", 500);
    return NextResponse.json({ id: data.id });
  }

  if (accion === "quitar") {
    const id = clean(body.id, 40);
    if (!UUID.test(id)) return err("Pedido inválido");
    const { data, error } = await db
      .from("haccp_peligros")
      .update({ activo: false, ...autor })
      .eq("id", id)
      .eq("plant_id", plantId)
      .eq("activo", true)
      .select("id");
    if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
    if (error) return err("No se pudo quitar", 500);
    if (!data?.length) return err("No se encontró o ya estaba quitado", 404);
    return NextResponse.json({ ok: true });
  }

  if (accion === "plantilla") {
    const rubro = RUBROS_HACCP.some((r) => r.id === body.rubro) ? (body.rubro as RubroHaccp) : null;
    if (!rubro) return err("Elegí un rubro");
    const producto = clean(body.producto, 120);
    const { data: existentes, error: eErr } = await db
      .from("haccp_peligros")
      .select("orden")
      .eq("plant_id", plantId)
      .eq("activo", true);
    if (sinTabla(eErr)) return err(FALTA_MIGRACION, 409);
    const base = Math.max(0, ...(existentes ?? []).map((e) => Number(e.orden) || 0));
    // El DT puede elegir qué peligros de la plantilla agregar (índices); sin lista, se agregan todos.
    const completa = plantillaHaccp(rubro);
    const elegidos = Array.isArray(body.indices)
      ? new Set((body.indices as unknown[]).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < completa.length))
      : null;
    const plantilla = elegidos ? completa.filter((_, i) => elegidos.has(i)) : completa;
    if (plantilla.length === 0) return err("Elegí al menos un peligro de la plantilla");
    if ((existentes ?? []).length + plantilla.length > MAX_PELIGROS) return err(`El plan admite hasta ${MAX_PELIGROS} peligros`);
    // Las etapas mantienen su orden: cada etapa nueva suma 10.
    const ordenEtapa = new Map<string, number>();
    for (const x of plantilla) if (!ordenEtapa.has(x.etapa)) ordenEtapa.set(x.etapa, base + 10 * (ordenEtapa.size + 1));
    const filas = plantilla.map((x) => {
      const r = respuestasUsadas(x.respuestas ?? { p1: null, p2: null, p3: null, p4: null });
      const esPcc = arbol(r).pcc === true;
      return {
        plant_id: plantId,
        producto,
        etapa: x.etapa,
        orden: ordenEtapa.get(x.etapa) ?? base,
        tipo: x.tipo,
        peligro: x.peligro,
        severidad: x.severidad,
        probabilidad: x.probabilidad,
        medida_control: x.medida,
        ...r,
        es_pcc: esPcc,
        pcc_codigo: null,
        limite_critico: esPcc ? x.limite ?? "A definir por el DT" : null,
        checkpoint_id: null,
        monitoreo: esPcc ? x.monitoreo ?? null : null,
        accion_correctiva: esPcc ? x.accion ?? null : null,
        verificacion: esPcc ? x.verificacion ?? null : null,
        ...autor,
      };
    });
    // Numerar los PCC nuevos después de los que ya hay.
    const { count: pccPrevios } = await db
      .from("haccp_peligros")
      .select("id", { count: "exact", head: true })
      .eq("plant_id", plantId)
      .eq("activo", true)
      .eq("es_pcc", true);
    let n = pccPrevios ?? 0;
    for (const f of filas) if (f.es_pcc) (f as { pcc_codigo: string | null }).pcc_codigo = `PCC ${++n}`;
    const { error } = await db.from("haccp_peligros").insert(filas);
    if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
    if (error) return err("No se pudo cargar la plantilla", 500);
    return NextResponse.json({ agregados: filas.length });
  }

  if (accion === "aprobar") {
    const { data: peligros, error } = await db.from("haccp_peligros").select("*").eq("plant_id", plantId).eq("activo", true);
    if (sinTabla(error)) return err(FALTA_MIGRACION, 409);
    if (error) return err("No se pudo leer el plan", 500);
    const contenido = contenidoPlan((peligros ?? []) as PeligroHaccp[]);
    if (contenido.length === 0) return err("El plan no tiene peligros cargados");
    const sinResponder = contenido.filter((p) => p.severidad * p.probabilidad >= 4 && arbol(p).pcc === null);
    if (sinResponder.length)
      return err(`Faltan respuestas del árbol de decisión en ${sinResponder.length} peligro${sinResponder.length === 1 ? "" : "s"} significativo${sinResponder.length === 1 ? "" : "s"}`);
    const pcc = contenido.filter((p) => p.es_pcc);
    const sinLimite = pcc.filter((p) => !p.limite_critico);
    if (sinLimite.length) return err("Hay PCC sin límite crítico");
    const sha256 = createHash("sha256").update(textoEstable(contenido)).digest("hex");
    const { data: ultima } = await db
      .from("haccp_versiones")
      .select("version, sha256")
      .eq("plant_id", plantId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (ultima?.sha256 === sha256) return err(`El plan no cambió desde la versión ${ultima.version}`);
    const version = (ultima?.version ?? 0) + 1;
    const { data, error: iErr } = await db
      .from("haccp_versiones")
      .insert({
        plant_id: plantId,
        version,
        contenido,
        sha256,
        peligros: contenido.length,
        pcc: pcc.length,
        notas: texto(body.notas, 1000),
        aprobado_por: member.user.id,
        aprobado_por_nombre: member.displayName,
      })
      .select("id")
      .single();
    if (iErr?.code === "23505") return err("Otra persona aprobó una versión recién. Actualizá la página.", 409);
    if (sinTabla(iErr)) return err(FALTA_MIGRACION, 409);
    if (iErr || !data) return err("No se pudo aprobar el plan", 500);
    return NextResponse.json({ id: data.id, version });
  }

  return err("Acción desconocida");
}
