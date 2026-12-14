import type { DatosBpm, TipoBpm } from "@/lib/bpm";

export type ControlType = "temperature" | "poes" | "capa" | "reception" | TipoBpm;
export type Frequency = "diaria" | "semanal" | "mensual";
export type CapaSeverity = "baja" | "media" | "alta" | "critica";
export type RecordOrigin = "qr" | "foto" | "sensor"; // "sensor": solo temperaturas (fase 3)
export type CapaStatus = "abierta" | "en_curso" | "cerrada";
export type MemberRole = "dt" | "dueno" | "lectura";

export interface AmendmentFields {
  operator_id?: string | null;
  amends_id?: string | null;
  amendment_reason?: string | null;
  amended_by?: string | null;
}

export interface Plant {
  id: string;
  slug: string;
  name: string;
  industry: string;
  location: string | null;
  technical_director: string | null;
  rne: string | null;
  created_at: string;
  rubro?: string | null;
  plan_estado?: PlanEstado;
  prueba_hasta?: string | null;
}

export type PlanEstado = "manual" | "prueba" | "pendiente" | "activa" | "pausada" | "cancelada";

export interface Checkpoint {
  id: string;
  plant_id: string;
  qr_code: string;
  name: string;
  control_type: ControlType;
  min_temp: number | null;
  max_temp: number | null;
  checklist_items: string[];
  /** Registros esperados por período (el período lo define frequency). */
  daily_target: number;
  frequency?: Frequency;
  active: boolean;
  created_at?: string;
}

export interface TemperatureLog extends AmendmentFields {
  id: string;
  /** Hora del teléfono si se cargó sin conexión (recorded_at es la llegada al servidor). */
  hora_telefono?: string | null;
  plant_id: string;
  checkpoint_id: string;
  recorded_temp: number;
  min_allowed: number | null;
  max_allowed: number | null;
  is_out_of_range: boolean;
  operator_name: string;
  notes: string | null;
  corrective_action: string | null;
  recorded_at: string;
  origin?: RecordOrigin;
  paper_recorded_at?: string | null;
  paper_operator_name?: string | null;
}

export interface PoesCheckItem {
  item: string;
  ok: boolean;
}

export interface PoesLog extends AmendmentFields {
  id: string;
  /** Hora del teléfono si se cargó sin conexión (recorded_at es la llegada al servidor). */
  hora_telefono?: string | null;
  /** Foto de evidencia (bucket privado 'evidencias') y su SHA-256. */
  evidencia_path?: string | null;
  evidencia_sha256?: string | null;
  plant_id: string;
  checkpoint_id: string;
  shift: string;
  items_checked: PoesCheckItem[];
  all_passed: boolean;
  sanitizer_used: string | null;
  operator_name: string;
  notes: string | null;
  recorded_at: string;
  origin?: RecordOrigin;
  paper_recorded_at?: string | null;
  paper_operator_name?: string | null;
}

export interface Capa {
  id: string;
  plant_id: string;
  checkpoint_id: string | null;
  source: "manual" | "temperature_alert" | "poes_alert" | "reception_alert" | "bpm_alert";
  severity: CapaSeverity;
  title: string;
  description: string;
  root_cause: string | null;
  corrective_action: string | null;
  responsible: string;
  status: CapaStatus;
  reported_by: string;
  due_date: string | null;
  closed_at: string | null;
  created_at: string;
  origin?: RecordOrigin;
}

export interface ReceptionLog {
  id: string;
  /** Hora del teléfono si se cargó sin conexión (recorded_at es la llegada al servidor). */
  hora_telefono?: string | null;
  plant_id: string;
  checkpoint_id: string;
  operator_id: string | null;
  operator_name: string;
  supplier: string;
  product: string;
  lot: string | null;
  expiry_date: string | null;
  quantity: string | null;
  recorded_temp: number | null;
  min_allowed: number | null;
  max_allowed: number | null;
  temp_out_of_range: boolean;
  transport_ok: boolean;
  packaging_ok: boolean;
  label_ok: boolean;
  accepted: boolean;
  rejection_reason: string | null;
  notes: string | null;
  recorded_at: string;
  spec_id?: string | null;
  coa_status?: CoaStatus;
  coa_path?: string | null;
  coa_sha256?: string | null;
  coa_media_type?: string | null;
  coa_values?: CoaValue[] | null;
  coa_out_of_spec?: boolean;
  expired_on_arrival?: boolean;
}

export type CoaStatus = "adjunto" | "falta" | "no_aplica";

export interface SpecParameter {
  name: string;
  unit: string | null;
  min: number | null;
  max: number | null;
}

/** Valor del COA contra la especificación vigente al recibir (copia, no referencia). */
export interface CoaValue extends SpecParameter {
  value: number | null;
  ok: boolean | null;
}

export interface MaterialSpec {
  id: string;
  plant_id: string;
  product: string;
  supplier: string | null;
  coa_required: boolean;
  parameters: SpecParameter[];
  active: boolean;
  updated_by_name: string | null;
  /** Ficha técnica o especificación del proveedor (desde la migración 20261230). */
  archivo_path?: string | null;
  archivo_sha256?: string | null;
  archivo_nombre?: string | null;
  created_at: string;
  updated_at: string;
}

export type DtActivityKind =
  | "visita"
  | "capacitacion"
  | "auditoria_interna"
  | "revision_registros"
  | "reunion"
  | "tramite"
  | "otro";

export interface DtActivity {
  id: string;
  plant_id: string;
  user_id: string | null;
  author_name: string;
  activity_date: string;
  kind: DtActivityKind;
  description: string;
  created_at: string;
}

export type DocumentKind = "informe_dt" | "carpeta";

export interface IssuedDocument {
  id: string;
  plant_id: string;
  kind: DocumentKind;
  period_from: string;
  period_to: string;
  issued_by: string | null;
  issued_by_name: string;
  issued_at: string;
  content_hash: string;
  record_count: number;
  summary: Record<string, unknown>;
}

/** Firma de un asistente a una capacitación: con PIN (operator_id) o anotado sin PIN. */
export interface FirmaBpm {
  operator_id: string | null;
  name: string;
}

/** Registro BPM (plagas, agua, calibración, capacitación, alérgenos, carnets). */
export interface BpmLog {
  id: string;
  /** Hora del teléfono si se cargó sin conexión (recorded_at es la llegada al servidor). */
  hora_telefono?: string | null;
  plant_id: string;
  checkpoint_id: string;
  control_type: TipoBpm;
  operator_id: string | null;
  operator_name: string;
  data: DatosBpm;
  min_allowed: number | null;
  max_allowed: number | null;
  conforme: boolean;
  fallas: string[];
  resumen: string;
  firmas: FirmaBpm[];
  notes: string | null;
  recorded_at: string;
}
