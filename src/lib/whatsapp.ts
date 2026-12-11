// Envío de plantillas por la WhatsApp Business Cloud API de Meta. Solo servidor.
// Los avisos de Delta salen de Delta hacia el DT o el dueño, así que siempre son plantillas
// (categoría utility) aprobadas en el Administrador de WhatsApp de Meta.
// Variables (solo servidor, nunca con prefijo NEXT_PUBLIC_):
//   AVISOS_WHATSAPP_HABILITADOS=true   interruptor general; sin esto no se encola ni se envía nada
//   WHATSAPP_ACCESS_TOKEN              token permanente de un usuario del sistema de Meta
//   WHATSAPP_PHONE_NUMBER_ID           id del número de Delta (no es el número de teléfono)
//   WHATSAPP_API_VERSION               opcional, por defecto v23.0
//   WHATSAPP_IDIOMA                    opcional, idioma de las plantillas, por defecto es_AR
//   WHATSAPP_PLANTILLA_DESVIO          opcional, por defecto delta_desvio
//   WHATSAPP_PLANTILLA_RECORDATORIO    opcional, por defecto delta_recordatorio

import { envFlag, envVar } from "@/lib/env";

export function whatsappHabilitado(): boolean {
  return (
    envFlag("AVISOS_WHATSAPP_HABILITADOS") &&
    Boolean(envVar("WHATSAPP_ACCESS_TOKEN")) &&
    Boolean(envVar("WHATSAPP_PHONE_NUMBER_ID"))
  );
}

export const PLANTILLAS = {
  desvio: () => envVar("WHATSAPP_PLANTILLA_DESVIO") || "delta_desvio",
  recordatorio: () => envVar("WHATSAPP_PLANTILLA_RECORDATORIO") || "delta_recordatorio",
  /** CAPAs vencidas: [planta, lista]. Sin plantilla aprobada en Meta solo se avisa por correo. */
  capas: () => envVar("WHATSAPP_PLANTILLA_CAPAS") || null,
};

/**
 * Normaliza un número a solo dígitos en formato internacional. Acepta "+54 9 11 2345-6789".
 * No adivina el 9 de los celulares argentinos: se pide en la pantalla de Ajustes.
 */
export function normalizarTelefono(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const d = input.replace(/[\s\-().+]/g, "");
  return /^[1-9][0-9]{9,14}$/.test(d) ? d : null;
}

/**
 * Meta rechaza parámetros con saltos de línea, tabulaciones o más de 4 espacios seguidos.
 * También los acorta para que el mensaje no supere el límite del cuerpo.
 */
export function limpiarParametro(s: string, max = 300): string {
  const t = s.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  if (!t) return "-";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export interface EnvioResultado {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export async function enviarPlantilla(params: {
  to: string;
  template: string;
  parametros: string[];
}): Promise<EnvioResultado> {
  const token = envVar("WHATSAPP_ACCESS_TOKEN");
  const phoneId = envVar("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) return { ok: false, error: "Faltan WHATSAPP_ACCESS_TOKEN o WHATSAPP_PHONE_NUMBER_ID" };
  const version = envVar("WHATSAPP_API_VERSION") || "v23.0";
  const url = `https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneId)}/messages`;
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: params.to,
    type: "template",
    template: {
      name: params.template,
      language: { code: envVar("WHATSAPP_IDIOMA") || "es_AR" },
      components: params.parametros.length
        ? [
            {
              type: "body",
              parameters: params.parametros.map((text) => ({ type: "text", text: limpiarParametro(text) })),
            },
          ]
        : [],
    },
  };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as
      | { messages?: { id?: string }[]; error?: { message?: string; code?: number } }
      | null;
    if (!res.ok) {
      const msg = json?.error?.message ?? `HTTP ${res.status}`;
      const code = json?.error?.code ? ` (código ${json.error.code})` : "";
      return { ok: false, error: `${msg}${code}`.slice(0, 500) };
    }
    return { ok: true, messageId: json?.messages?.[0]?.id };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : "Error de red").slice(0, 500) };
  }
}
