export type ControlType = "temperature" | "poes" | "capa";
export type CapaSeverity = "baja" | "media" | "alta" | "critica";
export type RecordOrigin = "qr" | "foto";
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
}

export interface Checkpoint {
  id: string;
  plant_id: string;
  qr_code: string;
  name: string;
  control_type: ControlType;
  min_temp: number | null;
  max_temp: number | null;
  checklist_items: string[];
  daily_target: number;
  active: boolean;
}

export interface TemperatureLog extends AmendmentFields {
  id: string;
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
  source: "manual" | "temperature_alert" | "poes_alert";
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
