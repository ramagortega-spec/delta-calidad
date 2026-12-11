// Envío de avisos por correo con la API de Resend (https://resend.com/docs/api-reference/emails/send-email).
// Se llama con fetch, sin agregar dependencias. Solo servidor.
// Variables (solo servidor, nunca con prefijo NEXT_PUBLIC_):
//   AVISOS_CORREO_HABILITADOS=true   interruptor del canal; sin esto no se encola ni se envía por correo
//   RESEND_API_KEY                   clave de API de Resend (empieza con re_)
//   AVISOS_CORREO_REMITENTE          remitente, por ejemplo "Delta <avisos@tudominio.com.ar>".
//                                    Con onboarding@resend.dev solo llega al correo de la cuenta de Resend.
//   AVISOS_CORREO_RESPONDER_A        opcional, a dónde van las respuestas (por ejemplo tu correo)

import { envFlag, envVar } from "@/lib/env";

export function correoHabilitado(): boolean {
  return (
    envFlag("AVISOS_CORREO_HABILITADOS") &&
    Boolean(envVar("RESEND_API_KEY")) &&
    Boolean(envVar("AVISOS_CORREO_REMITENTE"))
  );
}

/** Correo en minúsculas y sin espacios, o null si no parece un correo. */
export function normalizarCorreo(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const e = input.trim().toLowerCase();
  if (e.length > 254) return null;
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
}

export interface CorreoResultado {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export async function enviarCorreo(params: {
  to: string;
  asunto: string;
  texto: string;
  html: string;
  /** Evita duplicados si se reintenta un envío que Resend ya aceptó (vale 24 h). */
  claveIdempotencia?: string;
}): Promise<CorreoResultado> {
  const key = envVar("RESEND_API_KEY");
  const from = envVar("AVISOS_CORREO_REMITENTE");
  if (!key || !from) return { ok: false, error: "Faltan RESEND_API_KEY o AVISOS_CORREO_REMITENTE" };
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (params.claveIdempotencia) headers["Idempotency-Key"] = params.claveIdempotencia.slice(0, 256);
  const body: Record<string, unknown> = {
    from,
    to: [params.to],
    subject: params.asunto,
    text: params.texto,
    html: params.html,
  };
  if (envVar("AVISOS_CORREO_RESPONDER_A")) body.reply_to = envVar("AVISOS_CORREO_RESPONDER_A");
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as
      | { id?: string; message?: string; name?: string }
      | null;
    if (!res.ok) {
      const msg = json?.message ?? `HTTP ${res.status}`;
      const nombre = json?.name ? ` (${json.name})` : "";
      return { ok: false, error: `${msg}${nombre}`.slice(0, 500) };
    }
    return { ok: true, messageId: json?.id };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : "Error de red").slice(0, 500) };
  }
}
