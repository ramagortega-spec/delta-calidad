// Filas del CSV de auditoría: registros BPM, POES, temperaturas, recepciones, CAPAs y bitácora del DT.
// Las usan la descarga de la pantalla Auditoría (navegador) y el enlace privado para planillas
// (/api/planilla, servidor), así las dos salidas tienen siempre las mismas columnas.
import { formatDateAR, formatDateTimeAR, momentoControl } from "@/lib/format";
import { coaEstadoTexto, coaFueraTexto, fallasRecepcion } from "@/lib/recepciones";
import { BPM } from "@/lib/bpm";
import { cambiosTexto, estaAnulado, recepcionVigente, type Correccion } from "@/lib/correcciones";
import type { BpmLog, Capa, DtActivity, PoesLog, ReceptionLog, TemperatureLog } from "@/lib/types";

export type FilaCsv = (string | number | null)[];

export interface DatosAuditoria {
  /** Originales (sin enmiendas), ordenados por momento del control. */
  tempLogs: TemperatureLog[];
  /** id original → última enmienda. */
  tempAmend: Map<string, TemperatureLog>;
  poesLogs: PoesLog[];
  poesAmend: Map<string, PoesLog>;
  recepciones: ReceptionLog[];
  capas: Capa[];
  bpmLogs: BpmLog[];
  actividades: DtActivity[];
  /** id del registro → sus correcciones en orden. */
  correcciones: Map<string, Correccion[]>;
  /** id del punto de control → nombre. */
  cpMap: Map<string, string>;
}

export function filasAuditoria(d: DatosAuditoria): FilaCsv[] {
  const { tempLogs, tempAmend, poesLogs, poesAmend, recepciones, capas, bpmLogs, actividades, correcciones, cpMap } = d;
  const correccionesCsv = (id: string) =>
    (correcciones.get(id) ?? [])
      .map((c) => `${formatDateTimeAR(c.created_at)} ${c.anula ? "ANULADO" : cambiosTexto(c)}: ${c.reason} (${c.created_by_name})`)
      .join(" | ");
  const filas: FilaCsv[] = [
    ["Tipo", "Fecha y hora", "Punto de control", "Valor", "Resultado", "Detalle", "Operario", "Enmienda"],
  ];
  for (const orig of tempLogs) {
    const a = tempAmend.get(orig.id);
    const t = a ?? orig;
    filas.push([
      "Temperatura",
      formatDateTimeAR(momentoControl(orig)),
      cpMap.get(orig.checkpoint_id) ?? "",
      `${t.recorded_temp} °C (${t.min_allowed} a ${t.max_allowed})`,
      t.is_out_of_range ? "Fuera de rango" : "OK",
      t.corrective_action || t.notes || "",
      orig.operator_name,
      a ? `${formatDateTimeAR(a.recorded_at)} ${a.amendment_reason ?? ""} (orig. ${orig.recorded_temp} °C)` : "",
    ]);
  }
  for (const orig of poesLogs) {
    const a = poesAmend.get(orig.id);
    const p = a ?? orig;
    const fallas = p.items_checked.filter((i) => !i.ok).map((i) => i.item).join("; ");
    filas.push([
      "POES",
      formatDateTimeAR(momentoControl(orig)),
      cpMap.get(orig.checkpoint_id) ?? "",
      `${p.items_checked.filter((i) => i.ok).length}/${p.items_checked.length} ítems`,
      p.all_passed ? "OK" : "Con observaciones",
      [p.shift, p.sanitizer_used, fallas && `No conforme: ${fallas}`, p.notes].filter(Boolean).join(" · "),
      orig.operator_name,
      a ? `${formatDateTimeAR(a.recorded_at)} ${a.amendment_reason ?? ""}` : "",
    ]);
  }
  for (const orig of recepciones) {
    const r = recepcionVigente(orig, correcciones.get(orig.id));
    filas.push([
      "Recepción",
      formatDateTimeAR(r.recorded_at),
      cpMap.get(r.checkpoint_id) ?? "",
      `${r.product} · ${r.supplier} · lote ${r.lot ?? "-"} · vence ${r.expiry_date ?? "-"}${r.recorded_temp !== null ? ` · ${r.recorded_temp} °C` : ""}`,
      estaAnulado(correcciones.get(orig.id)) ? "Anulada" : r.accepted ? "Aceptada" : "Rechazada",
      [
        `COA: ${coaEstadoTexto(r)}${r.coa_sha256 ? ` (SHA-256 ${r.coa_sha256})` : ""}`,
        coaFueraTexto(r) && `Fuera de especificación: ${coaFueraTexto(r)}`,
        ...fallasRecepcion(r)
          .filter((f) => !f.startsWith("COA"))
          .map((f) => (f === "llegó vencido" ? f : `${f} no conforme`)),
        r.rejection_reason,
        r.notes,
      ].filter(Boolean).join(" · "),
      r.operator_name,
      correccionesCsv(orig.id),
    ]);
  }
  for (const c of capas) {
    filas.push([
      "Desvío / CAPA",
      formatDateTimeAR(c.created_at),
      c.checkpoint_id ? cpMap.get(c.checkpoint_id) ?? "" : "",
      c.severity,
      c.status.replace("_", " "),
      [c.title, c.description, c.root_cause && `Causa raíz: ${c.root_cause}`, c.corrective_action && `AC: ${c.corrective_action}`, c.closed_at && `Cerrada: ${formatDateAR(c.closed_at)}`].filter(Boolean).join(" · "),
      c.reported_by,
      "",
    ]);
  }
  for (const b of bpmLogs) {
    filas.push([
      BPM[b.control_type]?.nombre ?? b.control_type,
      formatDateTimeAR(b.recorded_at),
      cpMap.get(b.checkpoint_id) ?? "",
      b.resumen,
      estaAnulado(correcciones.get(b.id)) ? "Anulado" : b.conforme ? "Conforme" : "No conforme",
      [
        b.fallas.length ? `No conforme: ${b.fallas.join("; ")}` : "",
        b.firmas?.length ? `Asistentes: ${b.firmas.map((f) => f.name).join(", ")}` : "",
        b.notes,
      ].filter(Boolean).join(" · "),
      b.operator_name,
      correccionesCsv(b.id),
    ]);
  }
  for (const a of actividades) {
    filas.push(["Bitácora DT", a.activity_date, "", a.kind, "", a.description, a.author_name, ""]);
  }
  return filas;
}
