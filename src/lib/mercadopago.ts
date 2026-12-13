// Cobro mensual por planta con Mercado Pago (suscripciones sin plan asociado, API /preapproval).
// Solo servidor. Sin MERCADOPAGO_ACCESS_TOKEN y PRECIO_PLANTA_ARS el cobro queda apagado.
// Precio de referencia decidido por Ramiro: USD 45 por planta por mes, sin costo de instalación
// (2026-12-12; antes USD 30). Mercado Pago
// cobra en pesos, así que el monto en ARS se fija a mano en PRECIO_PLANTA_ARS y se actualiza
// cuando haga falta (las suscripciones ya creadas mantienen su monto).
import { createHmac, timingSafeEqual } from "node:crypto";
import { envVar } from "@/lib/env";
import type { PlanEstado } from "@/lib/types";

const API = "https://api.mercadopago.com";
export const PRECIO_USD = 45;

export function precioPlantaArs(): number | null {
  const n = Number(envVar("PRECIO_PLANTA_ARS"));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export function cobroConfigurado(): boolean {
  return Boolean(envVar("MERCADOPAGO_ACCESS_TOKEN")) && precioPlantaArs() !== null;
}

export interface Suscripcion {
  id: string;
  status: string;
  init_point?: string;
  external_reference?: string;
  payer_email?: string;
  next_payment_date?: string;
  auto_recurring?: { transaction_amount?: number; currency_id?: string };
}

async function llamar<T>(ruta: string, init?: RequestInit): Promise<T> {
  const token = envVar("MERCADOPAGO_ACCESS_TOKEN");
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN");
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Mercado Pago ${res.status}: ${data?.message ?? "error"}`);
  return data as T;
}

/** Crea la suscripción en estado pendiente; el cliente paga en init_point. */
export function crearSuscripcion(p: {
  plantId: string;
  plantName: string;
  payerEmail: string;
  backUrl: string;
}): Promise<Suscripcion> {
  const monto = precioPlantaArs();
  if (monto === null) throw new Error("Falta PRECIO_PLANTA_ARS");
  return llamar<Suscripcion>("/preapproval", {
    method: "POST",
    body: JSON.stringify({
      reason: `Grapalia: ${p.plantName}`.slice(0, 120),
      external_reference: p.plantId,
      payer_email: p.payerEmail,
      back_url: p.backUrl,
      status: "pending",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: monto, currency_id: "ARS" },
    }),
  });
}

export function leerSuscripcion(id: string): Promise<Suscripcion> {
  return llamar<Suscripcion>(`/preapproval/${encodeURIComponent(id)}`);
}

export function estadoDesdeMp(status: string): PlanEstado | null {
  switch (status) {
    case "pending":
      return "pendiente";
    case "authorized":
      return "activa";
    case "paused":
      return "pausada";
    case "cancelled":
      return "cancelada";
    default:
      return null;
  }
}

/**
 * Verifica la firma x-signature de una notificación (ts=...,v1=...). El manifiesto es
 * "id:<data.id en minúsculas>;request-id:<x-request-id>;ts:<ts>;", omitiendo las partes que
 * no vienen. Devuelve false si falta MERCADOPAGO_WEBHOOK_SECRET.
 */
export function firmaValida(p: { xSignature: string | null; xRequestId: string | null; dataId: string | null }): boolean {
  const secreto = envVar("MERCADOPAGO_WEBHOOK_SECRET");
  if (!secreto || !p.xSignature) return false;
  let ts = "";
  let v1 = "";
  for (const parte of p.xSignature.split(",")) {
    const [k, v] = parte.split("=", 2).map((x) => x?.trim() ?? "");
    if (k === "ts") ts = v;
    if (k === "v1") v1 = v;
  }
  if (!ts || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  let manifiesto = "";
  if (p.dataId) manifiesto += `id:${p.dataId.toLowerCase()};`;
  if (p.xRequestId) manifiesto += `request-id:${p.xRequestId};`;
  manifiesto += `ts:${ts};`;
  const esperado = createHmac("sha256", secreto).update(manifiesto).digest();
  return timingSafeEqual(esperado, Buffer.from(v1, "hex"));
}
