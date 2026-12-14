// Corrección del operario dentro de la ventana (ver src/lib/correccion-operario.ts).
// POST { plantSlug, qrCode, token, pin, dispositivo, tabla, id, motivo, ...datos }
// Valida el QR y el PIN como la carga, y además que el registro sea de ese mismo operario, de ese
// punto de control y que no hayan pasado los minutos de la ventana (hora del servidor).
//  - Temperatura: nueva lectura (enmienda que apunta al original). Si queda fuera de rango y el
//    original no lo estaba, abre el desvío como una carga normal.
//  - POES: los ítems de nuevo (enmienda).
//  - Recepción: lote, vencimiento, cantidad, temperatura, decisión y motivo de rechazo (corrección).
//  - Recepción o registro BPM: anular ("lo cargué por error") para volver a cargarlo bien.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { origenPin } from "@/lib/pin";
import { autenticar, CargaError, clean, type TablaRegistro } from "@/lib/registros";
import { programarAvisoDesvio } from "@/lib/avisos";
import {
  CAMPOS_RECEPCION,
  faltaTablaCorrecciones,
  recepcionVigente,
  traerCorrecciones,
  valorRecepcion,
  type CampoCorregido,
} from "@/lib/correcciones";
import { MAX_CORRECCIONES_OPERARIO, PREFIJO_MOTIVO, VENTANA_CORRECCION_MIN } from "@/lib/correccion-operario";
import type { PoesLog, ReceptionLog, TemperatureLog } from "@/lib/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLAS: TablaRegistro[] = ["temperature_logs", "poes_logs", "reception_logs", "bpm_logs"];
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return fail("Pedido inválido");
    const tabla = body.tabla as TablaRegistro;
    const id = clean(body.id, 40);
    if (!TABLAS.includes(tabla) || !UUID.test(id)) return fail("Pedido inválido");
    const motivoOperario = clean(body.motivo, 300);
    if (motivoOperario.length < 3) return fail("Contá en pocas palabras qué estaba mal.");
    const motivo = `${PREFIJO_MOTIVO}: ${motivoOperario}`;

    const db = getSupabaseAdmin();
    const ctx = await autenticar(db, body, origenPin(req, typeof body.dispositivo === "string" ? body.dispositivo : undefined));

    const { data: original } = await db.from(tabla).select("*").eq("id", id).maybeSingle();
    if (!original || original.plant_id !== ctx.plant.id || original.checkpoint_id !== ctx.cp.id) {
      return fail("No se encontró el registro.", 404);
    }
    if (original.operator_id !== ctx.operatorId) {
      return fail("Solo quien cargó el registro puede corregirlo. Pedile al encargado de calidad que lo enmiende.", 403);
    }
    if (original.amends_id) return fail("Corregí el registro original.");
    const minutos = (Date.now() - Date.parse(original.recorded_at as string)) / 60_000;
    if (!(minutos <= VENTANA_CORRECCION_MIN)) {
      return fail(
        `Pasaron más de ${VENTANA_CORRECCION_MIN} minutos: ya no se puede corregir desde el QR. Avisale al encargado de calidad para que lo enmiende con el motivo.`,
        410
      );
    }
    const firma = `${ctx.operatorName} (corrección)`;
    const anular = body.anular === true;

    // Temperatura y POES: enmienda (registro nuevo que apunta al original).
    if (tabla === "temperature_logs" || tabla === "poes_logs") {
      if (anular) return fail("Las temperaturas y los POES se corrigen con el valor correcto.");
      const { count } = await db.from(tabla).select("id", { count: "exact", head: true }).eq("amends_id", id);
      if ((count ?? 0) >= MAX_CORRECCIONES_OPERARIO) return fail("Ya corregiste este registro varias veces. Avisale al encargado de calidad.", 429);
      const notes = clean(body.notes) || null;

      if (tabla === "temperature_logs") {
        const o = original as TemperatureLog;
        const temp = Number(String(body.recordedTemp ?? "").replace(",", "."));
        if (!Number.isFinite(temp) || temp < -60 || temp > 150) return fail("Ingresá una temperatura válida.");
        if (temp === Number(o.recorded_temp)) return fail("Es la misma temperatura que ya estaba cargada.");
        const out = (o.min_allowed !== null && temp < o.min_allowed) || (o.max_allowed !== null && temp > o.max_allowed);
        const corrective = clean(body.correctiveAction);
        if (out && !corrective) return fail("Queda fuera de rango: indicá la acción correctiva.");
        const { error } = await db.from("temperature_logs").insert({
          plant_id: o.plant_id,
          checkpoint_id: o.checkpoint_id,
          recorded_temp: temp,
          min_allowed: o.min_allowed,
          max_allowed: o.max_allowed,
          is_out_of_range: out,
          operator_id: ctx.operatorId,
          operator_name: firma,
          notes,
          corrective_action: out ? corrective : null,
          amends_id: o.id,
          amendment_reason: motivo,
        });
        if (error) return fail("No se pudo guardar la corrección.", 500);
        // Si la corrección deja la lectura fuera de rango y el original no lo estaba, se abre el
        // desvío igual que en una carga normal (corregir no sirve para esconder un desvío).
        if (out && !o.is_out_of_range) {
          const { data: capa } = await db
            .from("capas")
            .insert({
              plant_id: o.plant_id,
              checkpoint_id: o.checkpoint_id,
              source: "temperature_alert",
              severity: "alta",
              title: `Temperatura fuera de rango en ${ctx.cp.name} (${temp} °C)`,
              description: `Corrección del operario: ${o.recorded_temp} °C → ${temp} °C (rango ${o.min_allowed} a ${o.max_allowed} °C). ${motivoOperario}`,
              corrective_action: corrective,
              responsible: ctx.plant.technical_director || "Encargado de Calidad",
              status: "abierta",
              reported_by: ctx.operatorName,
              reported_by_operator_id: ctx.operatorId,
            })
            .select("id")
            .single();
          if (capa) programarAvisoDesvio(capa.id);
        }
        return NextResponse.json({ ok: true, texto: `Temperatura corregida: ${o.recorded_temp} °C → ${temp} °C.` });
      }

      const o = original as PoesLog;
      const checked = Array.isArray(body.checked) ? body.checked : [];
      const items = o.items_checked.map((it, i) => ({ item: it.item, ok: checked[i] === true }));
      if (items.every((it, i) => it.ok === o.items_checked[i].ok)) return fail("No cambiaste ningún ítem.");
      const { error } = await db.from("poes_logs").insert({
        plant_id: o.plant_id,
        checkpoint_id: o.checkpoint_id,
        shift: o.shift,
        items_checked: items,
        all_passed: items.every((i) => i.ok),
        sanitizer_used: o.sanitizer_used,
        operator_id: ctx.operatorId,
        operator_name: firma,
        notes,
        amends_id: o.id,
        amendment_reason: motivo,
      });
      if (error) return fail("No se pudo guardar la corrección.", 500);
      return NextResponse.json({ ok: true, texto: "POES corregido." });
    }

    // Recepción y BPM: corrección aparte (record_corrections).
    const previas = await traerCorrecciones(db, tabla, [id]);
    if (previas.some((c) => c.anula)) return fail("Este registro ya está anulado.");
    if (previas.length >= MAX_CORRECCIONES_OPERARIO) return fail("Ya corregiste este registro varias veces. Avisale al encargado de calidad.", 429);
    const campos: CampoCorregido[] = [];
    if (!anular) {
      if (tabla !== "reception_logs") {
        return fail("Si te equivocaste en este registro, anulalo y cargalo de nuevo.");
      }
      const vigente = recepcionVigente(original as ReceptionLog, previas) as unknown as Record<string, unknown>;
      const valores = (body.valores ?? {}) as Record<string, unknown>;
      try {
        for (const { campo, etiqueta } of CAMPOS_RECEPCION) {
          if (!(campo in valores)) continue;
          const despues = valorRecepcion(campo, valores[campo]);
          const antes = (vigente[campo] ?? null) as CampoCorregido["antes"];
          if (despues !== antes) campos.push({ campo, etiqueta, antes, despues });
        }
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Datos inválidos");
      }
      const decision = campos.find((c) => c.campo === "accepted")?.despues ?? vigente.accepted;
      const motivoRechazo = campos.find((c) => c.campo === "rejection_reason")?.despues ?? vigente.rejection_reason;
      if (decision === false && !motivoRechazo) return fail("Si se rechaza, indicá el motivo del rechazo.");
      if (campos.length === 0) return fail("No cambiaste ningún dato.");
    }
    const { error } = await db.from("record_corrections").insert({
      plant_id: ctx.plant.id,
      source: tabla,
      record_id: id,
      anula: anular,
      campos,
      reason: motivo,
      created_by: null,
      created_by_name: firma,
    });
    if (error) {
      if (faltaTablaCorrecciones(error)) return fail("Las correcciones todavía no están activadas en esta planta. Avisale al encargado.", 501);
      return fail("No se pudo guardar la corrección.", 500);
    }
    return NextResponse.json({
      ok: true,
      texto: anular ? "Registro anulado. Ya podés cargarlo de nuevo." : `Recepción corregida: ${campos.map((c) => c.etiqueta).join(", ")}.`,
      anulado: anular,
    });
  } catch (e) {
    if (e instanceof CargaError) return fail(e.message, e.status);
    console.error("corregir:", e);
    return fail("No se pudo guardar la corrección.", 500);
  }
}
