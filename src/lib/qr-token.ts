// Firma HMAC de cada QR: impide armar URLs de carga a mano a partir del slug y el código.
// Solo servidor.
import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string {
  const s = process.env.QR_SIGNING_SECRET;
  if (!s || s.length < 32) {
    throw new Error("QR_SIGNING_SECRET falta o tiene menos de 32 caracteres");
  }
  return s;
}

export function signQr(plantSlug: string, qrCode: string): string {
  return createHmac("sha256", secret())
    .update(`${plantSlug}:${qrCode}`)
    .digest("base64url")
    .slice(0, 22);
}

export function verifyQr(plantSlug: string, qrCode: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(signQr(plantSlug, qrCode));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
