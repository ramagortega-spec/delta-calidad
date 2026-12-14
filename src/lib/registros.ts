// Lógica compartida de carga de registros (QR manual y foto de planilla). Solo servidor.
// Un único lugar decide: quién firma (QR + PIN), qué es fuera de rango (datos del punto de
// control, nunca del cliente) y cuándo se abre una CAPA de alerta.
import { MENSAJE_SOLO_LECTURA_OPERARIO, plantaSoloLectura } from "@/lib/plan-acceso-servidor";
import { cartelReemplazado, MENSAJE_CARTEL_REEMPLAZADO } from "@/lib/puntos";
import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyQr } from "@/lib/qr-token";
import { createHash, randomUUID } from "node:crypto";
import { diaAR } from "@/lib/agenda";
import { limitesTexto } from "@/lib/recepciones";
import { programarAvisoDesvio } from "@/lib/avisos";
import { pccDelPunto } from "@/lib/haccp";
import { MENSAJE_PIN_INCORRECTO, mensajeBloqueo, verificarPin } from "@/lib/pin";
import { BPM, BpmError, esBpm, evaluarBpm, type EvaluacionBpm } from "@/lib/bpm";
import type { CapaSeverity, Checkpoint, CoaStatus, CoaValue, FirmaBpm, MaterialSpec } from "@/lib/types";

export const SEVERITIES: CapaSeverity[] = ["baja", "media", "alta", "critica"];
export const clean = (s: unknown, max = 1000) => (typeof s === "string" ? s.trim().slice(0, max) : "");

/**
 * Si el punto de control monitorea un PCC del plan HACCP, la CAPA del desvío sube a crítica y
 * nombra el PCC y su límite crítico. Sin plan o sin la migración, la CAPA queda como siempre.
 */
async function conPcc(
  db: SupabaseClient,
  plantId: string,
  cpId: string,
  capa: { severity: CapaSeverity; title: string; description: string }
) {
  const pcc = await pccDelPunto(db, plantId, cpId).catch(() => null);
  if (!pcc) return capa;
  return {
    severity: "critica" as CapaSeverity,
    title: `${pcc.codigo}: ${capa.title}`.slice(0, 300),
    description: `${capa.description} Desvío de un punto crítico de control del plan HACCP (${pcc.codigo}, ${pcc.etapa}): límite crítico ${pcc.limite}.`.trim(),
  };
}

export class CargaError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface Contexto {
  plant: { id: string; technical_director: string | null };
  cp: Checkpoint;
  operatorId: string;
  operatorName: string;
  /** Huella del teléfono que carga (para el bloqueo de PIN por teléfono). */
  origen?: string;
}

/** Valida firma del QR, planta, punto de control activo y PIN del operario. */
export async function autenticar(
  db: SupabaseClient,
  input: { plantSlug?: unknown; qrCode?: unknown; token?: unknown; pin?: unknown },
  origen?: string
): Promise<Contexto> {
  const plantSlug = clean(input.plantSlug, 100);
  const qrCode = clean(input.qrCode, 100);
  const token = typeof input.token === "string" ? input.token : null;
  if (!verifyQr(plantSlug, qrCode, token)) {
    throw new CargaError("Este QR no es válido. Pedí al encargado un cartel nuevo.", 403);
  }
  const pin = clean(input.pin, 6);
  if (!/^[0-9]{4,6}$/.test(pin)) throw new CargaError("Ingresá tu PIN de 4 a 6 dígitos.");

  const { data: plant } = await db
    .from("plants")
    .select("id, technical_director")
    .eq("slug", plantSlug)
    .single();
  if (!plant) throw new CargaError("Planta no encontrada.", 404);
  if (await plantaSoloLectura(db, plant.id)) throw new CargaError(MENSAJE_SOLO_LECTURA_OPERARIO, 402);

  const { data: cpData } = await db
    .from("checkpoints")
    .select("*")
    .eq("plant_id", plant.id)
    .eq("qr_code", qrCode)
    .eq("active", true)
    .single();
  if (!cpData) {
    if (await cartelReemplazado(db, plant.id, qrCode)) throw new CargaError(MENSAJE_CARTEL_REEMPLAZADO, 410);
    throw new CargaError(
      "Este punto de control fue dado de baja o cambió de código. Avisale al encargado de calidad para que retire o cambie el cartel.",
      404
    );
  }

  const op = await verificarPin(db, plant.id, pin, origen);
  if (!op) throw new CargaError("No se pudo validar el PIN. Probá de nuevo en un momento.", 500);
  if (op.locked) throw new CargaError(mensajeBloqueo(op.bloqueo), 429);
  if (!op.operatorId) throw new CargaError(MENSAJE_PIN_INCORRECTO, 401);

  return {
    plant,
    cp: cpData as Checkpoint,
    operatorId: op.operatorId,
    operatorName: op.operatorName ?? "",
    origen,
  };
}

/** Origen del dato. 'foto' exige el id de la importación (imagen + extracción guardadas). */
export interface Origen {
  origin: "qr" | "foto";
  photoImportId?: string;
  /** Fecha/hora escrita en la planilla de papel (declarada, no reemplaza la hora del servidor). */
  paperRecordedAt?: string | null;
  /** Quién firmó en el papel, si figura. */
  paperOperatorName?: string | null;
}

export interface Lectura {
  recordedTemp?: unknown;
  shift?: unknown;
  checked?: unknown;
  sanitizer?: unknown;
  capaTitle?: unknown;
  capaDescription?: unknown;
  capaSeverity?: unknown;
  capaResponsible?: unknown;
  notes?: unknown;
  correctiveAction?: unknown;
  autoCreateCapa?: unknown;
  // Recepción de materias primas
  supplier?: unknown;
  product?: unknown;
  lot?: unknown;
  expiryDate?: unknown;
  quantity?: unknown;
  transportOk?: unknown;
  packagingOk?: unknown;
  labelOk?: unknown;
  accepted?: unknown;
  rejectionReason?: unknown;
  specId?: unknown;
  /** 'falta' o 'no_aplica'; 'adjunto' lo decide el servidor si llega el archivo. */
  coaStatus?: unknown;
  /** Valores del COA en el orden de los parámetros de la especificación. */
  coaValues?: unknown;
  /** COA que el proveedor subió antes desde su portal (en vez de adjuntar el archivo). */
  coaPrevioId?: unknown;
  // Registros BPM (plagas, agua, calibración, capacitación, alérgenos, carnets)
  /** Valores del formulario, con las claves definidas en src/lib/bpm.ts. */
  bpm?: unknown;
  /** Capacitación: PIN de cada asistente que firma. */
  asistentesPins?: unknown;
  /** Capacitación: asistentes sin PIN, uno por línea. */
  asistentesSinPin?: unknown;
  // Carga sin conexión
  /** UUID que genera el teléfono: si el envío se reintenta, no se duplica. */
  envioId?: unknown;
  /** Hora del teléfono al guardar sin conexión (ISO). */
  horaTelefono?: unknown;
}

const MAX_ASISTENTES = 60;

function evaluar(ctx: Contexto, l: Lectura): EvaluacionBpm {
  const tipo = ctx.cp.control_type;
  if (!esBpm(tipo)) throw new Error("No es un registro BPM");
  try {
    return evaluarBpm(tipo, l.bpm, ctx.cp);
  } catch (e) {
    if (e instanceof BpmError) throw new CargaError(e.message);
    throw e;
  }
}

/** Valida el PIN de cada asistente (sin repetir) y arma la lista de firmas. */
async function firmasAsistentes(db: SupabaseClient, ctx: Contexto, l: Lectura): Promise<FirmaBpm[]> {
  const pins = Array.isArray(l.asistentesPins) ? l.asistentesPins.map((p) => clean(p, 6)).filter(Boolean) : [];
  const sinPin = clean(l.asistentesSinPin, 4000)
    .split(/\r?\n/)
    .map((n) => n.trim().slice(0, 120))
    .filter(Boolean);
  if (pins.length + sinPin.length > MAX_ASISTENTES) throw new CargaError(`Máximo ${MAX_ASISTENTES} asistentes por registro.`);
  if (pins.length + sinPin.length === 0) throw new CargaError("Agregá al menos un asistente.");
  const firmas: FirmaBpm[] = [];
  const vistos = new Set<string>();
  for (const pin of pins) {
    if (!/^[0-9]{4,6}$/.test(pin)) throw new CargaError("Cada PIN de asistente tiene que tener de 4 a 6 dígitos.");
    const op = await verificarPin(db, ctx.plant.id, pin, ctx.origen);
    if (!op) throw new CargaError("No se pudo validar el PIN de un asistente.", 500);
    if (op.locked) throw new CargaError(mensajeBloqueo(op.bloqueo), 429);
    if (!op.operatorId) throw new CargaError("Uno de los PIN de asistentes es incorrecto. Revisalos.", 401);
    if (vistos.has(op.operatorId)) continue;
    vistos.add(op.operatorId);
    firmas.push({ operator_id: op.operatorId, name: op.operatorName ?? "" });
  }
  for (const name of sinPin) firmas.push({ operator_id: null, name });
  return firmas;
}

/** Archivo del COA (foto o PDF) recibido junto con la recepción. */
export interface ArchivoCoa {
  bytes: Buffer;
  mediaType: string;
}

export const COA_TIPOS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
// Vercel corta los cuerpos de más de 4,5 MB; las fotos se achican en el teléfono.
export const COA_MAX_BYTES = 4 * 1024 * 1024;

/** Fotos de evidencia (POES y cierre de desvíos): solo imágenes. */
export const EVIDENCIA_TIPOS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Sube una foto de evidencia al bucket privado y devuelve sus columnas (ruta, SHA-256, tipo). */
export async function subirEvidencia(
  db: SupabaseClient,
  plantId: string,
  f: ArchivoCoa
): Promise<{ evidencia_path: string; evidencia_sha256: string; evidencia_media_type: string }> {
  const ext = EVIDENCIA_TIPOS[f.mediaType];
  if (!ext) throw new CargaError("La foto tiene que ser JPG, PNG o WEBP.");
  if (f.bytes.length > COA_MAX_BYTES) throw new CargaError("La foto es muy pesada (máx. 4 MB).", 413);
  const sha = createHash("sha256").update(f.bytes).digest("hex");
  const path = `${plantId}/${diaAR(new Date()).slice(0, 7)}/${randomUUID()}.${ext}`;
  const { error } = await db.storage.from("evidencias").upload(path, f.bytes, { contentType: f.mediaType, upsert: false });
  if (error) throw new CargaError("No se pudo guardar la foto. Probá de nuevo.", 500);
  return { evidencia_path: path, evidencia_sha256: sha, evidencia_media_type: f.mediaType };
}

/** Compara los valores del COA con los parámetros de la especificación. */
export function compararCoa(spec: MaterialSpec | null, valores: unknown): CoaValue[] {
  if (!spec || spec.parameters.length === 0) return [];
  const vals = Array.isArray(valores) ? valores : [];
  return spec.parameters.map((p, i) => {
    const raw = vals[i];
    const n = raw === null || raw === undefined || raw === "" ? null : Number(String(raw).replace(",", "."));
    if (n !== null && !Number.isFinite(n)) throw new CargaError(`Valor inválido para ${p.name}.`);
    const ok = n === null ? null : (p.min === null || n >= p.min) && (p.max === null || n <= p.max);
    return { name: p.name, unit: p.unit, min: p.min, max: p.max, value: n, ok };
  });
}

export type TablaRegistro = "temperature_logs" | "poes_logs" | "reception_logs" | "bpm_logs";

export interface Resultado {
  outOfRange: boolean;
  capaCreated: boolean;
  /** Registro guardado (para que el operario lo pueda corregir dentro de la ventana). */
  registro?: { tabla: TablaRegistro; id: string };
  /** El registro ya había llegado (reintento de una carga sin conexión): no se guardó de nuevo. */
  duplicado?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Carga sin conexión: cuánto puede esperar un registro en el teléfono antes de subir. */
export const SIN_CONEXION_MAX_HORAS = 72;

/** Columnas de una carga hecha sin conexión: id de envío (evita duplicados) y hora del teléfono. */
function envioCols(l: Lectura): { envio_id?: string; hora_telefono?: string } {
  const cols: { envio_id?: string; hora_telefono?: string } = {};
  const id = clean(l.envioId, 64);
  if (UUID.test(id)) cols.envio_id = id.toLowerCase();
  const hora = typeof l.horaTelefono === "string" ? new Date(l.horaTelefono) : null;
  if (hora && !Number.isNaN(hora.getTime())) {
    const atraso = Date.now() - hora.getTime();
    if (atraso > SIN_CONEXION_MAX_HORAS * 3600_000) {
      throw new CargaError(
        `Este registro quedó guardado en el teléfono más de ${SIN_CONEXION_MAX_HORAS} horas. Cargalo de nuevo o avisale al encargado.`,
        410
      );
    }
    // Solo se guarda si el registro esperó en el teléfono (más de 1 minuto) y la hora es creíble.
    if (atraso > 60_000) cols.hora_telefono = hora.toISOString();
  }
  return cols;
}

/** true si el insert falló porque ese envío ya estaba guardado. */
function yaGuardado(error: { code?: string; message?: string } | null, envio: { envio_id?: string }): boolean {
  return Boolean(envio.envio_id && error?.code === "23505" && /envio/.test(error.message ?? ""));
}

const DUPLICADO: Resultado = { outOfRange: false, capaCreated: false, duplicado: true };

function origenCols(o: Origen) {
  if (o.origin === "foto" && !o.photoImportId) throw new Error("Falta photoImportId para origen foto");
  return o.origin === "foto"
    ? {
        origin: "foto",
        photo_import_id: o.photoImportId,
        paper_recorded_at: o.paperRecordedAt ?? null,
        paper_operator_name: o.paperOperatorName ?? null,
      }
    : {};
}

function cuandoTexto(o: Origen) {
  if (o.origin !== "foto" || !o.paperRecordedAt) return "";
  const f = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(o.paperRecordedAt));
  return ` Según planilla en papel del ${f} (cargada desde foto).`;
}

/** Valida y guarda un registro. Lanza CargaError ante datos inválidos (antes de escribir). */
export async function validarLectura(ctx: Contexto, l: Lectura): Promise<void> {
  const { cp } = ctx;
  if (cp.control_type === "temperature") {
    const temp = Number(l.recordedTemp);
    if (l.recordedTemp === null || l.recordedTemp === "" || !Number.isFinite(temp) || temp < -60 || temp > 150) {
      throw new CargaError("Ingresá una temperatura válida.");
    }
    const out = (cp.min_temp !== null && temp < cp.min_temp) || (cp.max_temp !== null && temp > cp.max_temp);
    if (out && !clean(l.correctiveAction)) {
      throw new CargaError("La temperatura está fuera de rango: indicá la acción correctiva inmediata.");
    }
  } else if (cp.control_type === "reception") {
    if (!clean(l.specId, 64) && (!clean(l.supplier, 200) || !clean(l.product, 200))) {
      throw new CargaError("Completá proveedor y producto.");
    }
    const exp = clean(l.expiryDate, 10);
    if (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) throw new CargaError("Fecha de vencimiento inválida.");
    const conRango = cp.min_temp !== null || cp.max_temp !== null;
    const hayTemp = !(l.recordedTemp === null || l.recordedTemp === undefined || l.recordedTemp === "");
    if (conRango && !hayTemp) throw new CargaError("Ingresá la temperatura de la mercadería al recibir.");
    if (hayTemp) {
      const temp = Number(l.recordedTemp);
      if (!Number.isFinite(temp) || temp < -60 || temp > 150) throw new CargaError("Ingresá una temperatura válida.");
    }
    for (const k of ["transportOk", "packagingOk", "labelOk", "accepted"] as const) {
      if (typeof l[k] !== "boolean") throw new CargaError("Respondé todas las verificaciones de la recepción.");
    }
    if (l.accepted === false && !clean(l.rejectionReason)) {
      throw new CargaError("Indicá el motivo del rechazo.");
    }
  } else if (cp.control_type === "capa") {
    if (!clean(l.capaTitle, 200) || !clean(l.capaDescription, 2000)) {
      throw new CargaError("Completá el título y la descripción del desvío.");
    }
  } else if (esBpm(cp.control_type)) {
    evaluar(ctx, l);
  }
}

export async function guardarLectura(
  db: SupabaseClient,
  ctx: Contexto,
  l: Lectura,
  origen: Origen = { origin: "qr" },
  coa?: ArchivoCoa | null,
  evidencia?: ArchivoCoa | null
): Promise<Resultado> {
  await validarLectura(ctx, l);
  const envio = origen.origin === "qr" ? envioCols(l) : {};
  const { plant, cp, operatorId, operatorName } = ctx;
  const notes = clean(l.notes) || null;
  const corrective = clean(l.correctiveAction);
  const responsible = plant.technical_director || "Encargado de Calidad";
  const autoCapa = l.autoCreateCapa !== false;
  const extra = origenCols(origen);
  const capaExtra = origen.origin === "foto" ? { origin: "foto", photo_import_id: origen.photoImportId } : {};
  const cuando = cuandoTexto(origen);

  if (cp.control_type === "temperature") {
    const temp = Number(l.recordedTemp);
    const out = (cp.min_temp !== null && temp < cp.min_temp) || (cp.max_temp !== null && temp > cp.max_temp);
    const { data: fila, error } = await db.from("temperature_logs").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      recorded_temp: temp,
      min_allowed: cp.min_temp,
      max_allowed: cp.max_temp,
      is_out_of_range: out,
      operator_id: operatorId,
      operator_name: operatorName,
      notes,
      corrective_action: out ? corrective : null,
      ...extra,
      ...envio,
    }).select("id").single();
    if (yaGuardado(error, envio)) return DUPLICADO;
    if (error) throw new CargaError("No se pudo guardar el registro.", 500);
    let capaCreated = false;
    if (out && autoCapa) {
      const { data: capaRow, error: capaErr } = await db.from("capas").insert({
        plant_id: plant.id,
        checkpoint_id: cp.id,
        source: "temperature_alert",
        ...(await conPcc(db, plant.id, cp.id, {
          severity: "alta",
          title: `Temperatura fuera de rango en ${cp.name} (${temp} °C)`,
          description: `Lectura registrada: ${temp} °C (rango permitido: ${cp.min_temp} a ${cp.max_temp} °C).${cuando} ${notes ?? ""}`.trim(),
        })),
        corrective_action: corrective,
        responsible,
        status: "abierta",
        reported_by: operatorName,
        reported_by_operator_id: operatorId,
        ...capaExtra,
      }).select("id").single();
      capaCreated = !capaErr;
      if (!capaErr) programarAvisoDesvio(capaRow?.id);
    }
    return { outOfRange: out, capaCreated, registro: fila ? { tabla: "temperature_logs", id: fila.id as string } : undefined };
  }

  if (cp.control_type === "poes") {
    const checked = Array.isArray(l.checked) ? l.checked : [];
    const items = cp.checklist_items.map((item, i) => ({ item, ok: checked[i] === true }));
    const allPassed = items.every((i) => i.ok);
    const shift = clean(l.shift, 60) || "Sin turno";
    const evidenciaCols = evidencia ? await subirEvidencia(db, plant.id, evidencia) : {};
    const { data: fila, error } = await db.from("poes_logs").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      shift,
      items_checked: items,
      all_passed: allPassed,
      sanitizer_used: clean(l.sanitizer, 200) || null,
      operator_id: operatorId,
      operator_name: operatorName,
      notes,
      ...extra,
      ...envio,
      ...evidenciaCols,
    }).select("id").single();
    if (yaGuardado(error, envio)) return DUPLICADO;
    if (error) throw new CargaError("No se pudo guardar el registro.", 500);
    let capaCreated = false;
    if (!allPassed && autoCapa) {
      const failed = items.filter((i) => !i.ok).map((i) => i.item).join("; ");
      const { data: capaRow, error: capaErr } = await db.from("capas").insert({
        plant_id: plant.id,
        checkpoint_id: cp.id,
        source: "poes_alert",
        ...(await conPcc(db, plant.id, cp.id, {
          severity: "media",
          title: `Desvío POES en ${cp.name} (${shift})`,
          description: `Ítems no conformes: ${failed}.${cuando} ${notes ?? ""}`.trim(),
        })),
        corrective_action: corrective || "Re-limpieza y verificación inmediata",
        responsible,
        status: "abierta",
        reported_by: operatorName,
        reported_by_operator_id: operatorId,
        ...capaExtra,
      }).select("id").single();
      capaCreated = !capaErr;
      if (!capaErr) programarAvisoDesvio(capaRow?.id);
    }
    return { outOfRange: !allPassed, capaCreated, registro: fila ? { tabla: "poes_logs", id: fila.id as string } : undefined };
  }

  if (cp.control_type === "reception") {
    if (origen.origin !== "qr") throw new CargaError("La recepción solo se carga desde el QR.");

    // Especificación elegida (de esta planta y activa): define si el COA es obligatorio y
    // contra qué límites se comparan sus valores.
    let spec: MaterialSpec | null = null;
    const specId = clean(l.specId, 64);
    if (specId) {
      const { data } = await db
        .from("material_specs")
        .select("*")
        .eq("id", specId)
        .eq("plant_id", plant.id)
        .eq("active", true)
        .maybeSingle();
      if (!data) throw new CargaError("La especificación elegida no existe o está desactivada.");
      spec = data as MaterialSpec;
    }
    // COA enviado antes por el proveedor: se usa su archivo (ya guardado, con su hash).
    let previo: { id: string; path: string; sha256: string; media_type: string } | null = null;
    const previoId = clean(l.coaPrevioId, 64);
    if (previoId && !coa) {
      const { data } = await db
        .from("coas_previos")
        .select("id, path, sha256, media_type")
        .eq("id", previoId)
        .eq("plant_id", plant.id)
        .maybeSingle();
      if (!data) throw new CargaError("El COA del proveedor no existe.");
      previo = data;
    }
    const conCoa = Boolean(coa || previo);
    let coaStatus: CoaStatus = conCoa ? "adjunto" : l.coaStatus === "falta" ? "falta" : "no_aplica";
    if (!conCoa && spec?.coa_required) coaStatus = "falta";
    if (coa && !COA_TIPOS[coa.mediaType]) throw new CargaError("El COA tiene que ser una foto (JPG, PNG, WEBP) o un PDF.");
    if (coa && coa.bytes.length > COA_MAX_BYTES) throw new CargaError("El COA es muy pesado (máx. 4 MB).", 413);
    const coaValues = conCoa ? compararCoa(spec, l.coaValues) : [];
    if (conCoa && coaValues.some((v) => v.value === null)) {
      throw new CargaError("Copiá del certificado todos los valores que pide la especificación.");
    }
    const coaOutOfSpec = coaValues.some((v) => v.ok === false);
    const expiry = clean(l.expiryDate, 10);
    const expiredOnArrival = Boolean(expiry) && expiry < diaAR(new Date());
    const hayTemp = !(l.recordedTemp === null || l.recordedTemp === undefined || l.recordedTemp === "");
    const temp = hayTemp ? Number(l.recordedTemp) : null;
    const tempOut =
      temp !== null && ((cp.min_temp !== null && temp < cp.min_temp) || (cp.max_temp !== null && temp > cp.max_temp));
    const accepted = l.accepted === true;
    const checks = {
      transport_ok: l.transportOk === true,
      packaging_ok: l.packagingOk === true,
      label_ok: l.labelOk === true,
    };
    const supplier = clean(l.supplier, 200) || spec?.supplier || "";
    const product = spec?.product ?? clean(l.product, 200);
    if (!supplier || !product) throw new CargaError("Completá proveedor y producto.");

    let coaCols = {};
    if (coa) {
      const sha = createHash("sha256").update(coa.bytes).digest("hex");
      const path = `${plant.id}/${diaAR(new Date()).slice(0, 7)}/${randomUUID()}.${COA_TIPOS[coa.mediaType]}`;
      const { error: upErr } = await db.storage
        .from("coas")
        .upload(path, coa.bytes, { contentType: coa.mediaType, upsert: false });
      if (upErr) throw new CargaError("No se pudo guardar el COA. Probá de nuevo.", 500);
      coaCols = { coa_path: path, coa_sha256: sha, coa_media_type: coa.mediaType };
    } else if (previo) {
      coaCols = { coa_path: previo.path, coa_sha256: previo.sha256, coa_media_type: previo.media_type, coa_previo_id: previo.id };
    }
    const lot = clean(l.lot, 100) || null;
    const rejection = accepted ? null : clean(l.rejectionReason);
    const { data: fila, error } = await db.from("reception_logs").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      operator_id: operatorId,
      operator_name: operatorName,
      supplier,
      product,
      lot,
      expiry_date: clean(l.expiryDate, 10) || null,
      quantity: clean(l.quantity, 100) || null,
      recorded_temp: temp,
      min_allowed: cp.min_temp,
      max_allowed: cp.max_temp,
      temp_out_of_range: tempOut,
      ...checks,
      accepted,
      rejection_reason: rejection,
      notes,
      spec_id: spec?.id ?? null,
      coa_status: coaStatus,
      coa_values: coaValues.length ? coaValues : null,
      coa_out_of_spec: coaOutOfSpec,
      expired_on_arrival: expiredOnArrival,
      ...coaCols,
      ...envio,
    }).select("id").single();
    if (yaGuardado(error, envio)) return DUPLICADO;
    if (error?.code === "23505" && /coa_previo/.test(error.message)) {
      throw new CargaError("Ese COA del proveedor ya se usó en otra recepción.", 409);
    }
    if (error) throw new CargaError("No se pudo guardar la recepción.", 500);

    const fallas = [
      !checks.transport_ok && "transporte",
      !checks.packaging_ok && "envase",
      !checks.label_ok && "rótulo",
      tempOut && `temperatura ${temp} °C (rango ${cp.min_temp} a ${cp.max_temp} °C)`,
      expiredOnArrival && `producto vencido (${expiry})`,
      coaStatus === "falta" && spec?.coa_required && "falta el COA",
      ...coaValues
        .filter((v) => v.ok === false)
        .map((v) => `COA fuera de especificación: ${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ""} (${limitesTexto(v)})`),
    ].filter(Boolean) as string[];
    const conObs = !accepted || fallas.length > 0;
    let capaCreated = false;
    if (conObs && autoCapa) {
      const { data: capaRow, error: capaErr } = await db.from("capas").insert({
        plant_id: plant.id,
        checkpoint_id: cp.id,
        source: "reception_alert",
        severity: accepted ? "media" : "alta",
        title: `${accepted ? "Recepción con observaciones" : "Recepción rechazada"}: ${product} (${supplier})`,
        description: [
          lot ? `Lote ${lot}.` : "",
          fallas.length ? `No conforme: ${fallas.join(", ")}.` : "",
          rejection ? `Motivo del rechazo: ${rejection}.` : "",
          notes ?? "",
        ]
          .filter(Boolean)
          .join(" "),
        corrective_action: accepted ? "Aceptada con observaciones; avisar al proveedor" : "Mercadería rechazada y devuelta al proveedor",
        responsible,
        status: "abierta",
        reported_by: operatorName,
        reported_by_operator_id: operatorId,
      }).select("id").single();
      capaCreated = !capaErr;
      if (!capaErr) programarAvisoDesvio(capaRow?.id);
    }
    return { outOfRange: conObs, capaCreated, registro: fila ? { tabla: "reception_logs", id: fila.id as string } : undefined };
  }

  if (esBpm(cp.control_type)) {
    if (origen.origin !== "qr") throw new CargaError("Este registro solo se carga desde el QR.");
    const tipo = cp.control_type;
    const def = BPM[tipo];
    const ev = evaluar(ctx, l);
    const firmas = def.firmas ? await firmasAsistentes(db, ctx, l) : [];
    const { data: fila, error } = await db.from("bpm_logs").insert({
      plant_id: plant.id,
      checkpoint_id: cp.id,
      control_type: tipo,
      operator_id: operatorId,
      operator_name: operatorName,
      data: ev.datos,
      min_allowed: cp.min_temp,
      max_allowed: cp.max_temp,
      conforme: ev.conforme,
      fallas: ev.fallas,
      resumen: ev.resumen,
      firmas,
      notes,
      ...envio,
    }).select("id").single();
    if (yaGuardado(error, envio)) return DUPLICADO;
    if (error) throw new CargaError("No se pudo guardar el registro.", 500);
    let capaCreated = false;
    if (!ev.conforme && def.abreCapa && autoCapa) {
      const { data: capaRow, error: capaErr } = await db.from("capas").insert({
        plant_id: plant.id,
        checkpoint_id: cp.id,
        source: "bpm_alert",
        ...(await conPcc(db, plant.id, cp.id, {
          severity: ev.severidad,
          title: `${def.nombre} no conforme en ${cp.name}`,
          description: `${ev.resumen}. No conforme: ${ev.fallas.join("; ")}. ${notes ?? ""}`.trim(),
        })),
        corrective_action: corrective || null,
        responsible,
        status: "abierta",
        reported_by: operatorName,
        reported_by_operator_id: operatorId,
      }).select("id").single();
      capaCreated = !capaErr;
      if (!capaErr) programarAvisoDesvio(capaRow?.id);
    }
    return { outOfRange: !ev.conforme, capaCreated, registro: fila ? { tabla: "bpm_logs", id: fila.id as string } : undefined };
  }

  // Reporte de desvío / CAPA
  const severity = SEVERITIES.includes(l.capaSeverity as CapaSeverity) ? (l.capaSeverity as CapaSeverity) : "media";
  const { data: capaManual, error } = await db.from("capas").insert({
    plant_id: plant.id,
    checkpoint_id: cp.id,
    source: "manual",
    severity,
    title: clean(l.capaTitle, 200),
    description: `${clean(l.capaDescription, 2000)}${cuando}`.trim(),
    corrective_action: corrective || null,
    responsible: clean(l.capaResponsible, 120) || responsible,
    status: "abierta",
    reported_by: origen.paperOperatorName ? `${origen.paperOperatorName} (planilla) / ${operatorName}` : operatorName,
    reported_by_operator_id: operatorId,
    ...capaExtra,
  }).select("id").single();
  if (error) throw new CargaError("No se pudo guardar el desvío.", 500);
  programarAvisoDesvio(capaManual?.id);
  return { outOfRange: false, capaCreated: true };
}

/**
 * Convierte fecha (YYYY-MM-DD) y hora (HH:MM) escritas en la planilla a ISO, en hora argentina
 * (UTC-3, sin horario de verano). Rechaza fechas futuras o de más de 1 año atrás.
 */
export function fechaPapel(date: unknown, time: unknown): string | null {
  const d = clean(date, 10);
  if (!d) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new CargaError(`Fecha inválida: "${d}". Usá el formato AAAA-MM-DD.`);
  const t = clean(time, 5) || "00:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new CargaError(`Hora inválida: "${t}". Usá HH:MM.`);
  const ms = Date.parse(`${d}T${t}:00-03:00`);
  if (Number.isNaN(ms)) throw new CargaError(`Fecha inválida: "${d}".`);
  if (ms > Date.now() + 60 * 60 * 1000) throw new CargaError(`La fecha ${d} ${t} está en el futuro.`);
  if (ms < Date.now() - 366 * 24 * 60 * 60 * 1000) throw new CargaError(`La fecha ${d} tiene más de un año.`);
  return new Date(ms).toISOString();
}
