// Ingreso directo para termómetros Shelly H&T (y cualquier equipo que solo sepa llamar a una URL).
// Los Shelly no mandan cabeceras ni JSON: llaman por GET a una dirección fija, así que el token del
// sensor va en la URL.
//   Gen1 (Shelly H&T): Configuración > Acciones > "Report sensor values" con
//     https://<app>/api/sensores/shelly?t=<token>       (el equipo agrega ?hum=..&temp=..&id=..)
//   Gen2/Gen3/Plus (H&T Gen3, Plus H&T): Acciones/Webhooks, evento "temperatura cambió", con
//     https://<app>/api/sensores/shelly?t=<token>&temp=${ev.tC}
// La temperatura tiene que estar en °C. La humedad se ignora. El token en la URL queda en los
// registros del equipo y del servidor: si se filtra, se revoca en Ajustes > Sensores.
import { NextResponse } from "next/server";
import { plantaSoloLectura } from "@/lib/plan-acceso-servidor";
import { sensoresHabilitados } from "@/lib/flags";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { guardarLecturasSensor, sensorVigente, SensorError } from "@/lib/sensores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;
const err = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  if (!sensoresHabilitados()) return err("La API de sensores no está habilitada.", 403);
  const q = new URL(req.url).searchParams;
  const token = q.get("t") ?? q.get("token") ?? "";
  if (!TOKEN.test(token)) return err("Falta el token del sensor (?t=...).", 401);
  const crudo = q.get("temp") ?? q.get("tC") ?? q.get("temperatura");
  if (crudo === null || crudo.trim() === "") return err("Falta la temperatura (?temp=...).", 400);
  const temperatura = Number(crudo.replace(",", "."));

  const db = getSupabaseAdmin();
  const sensor = await sensorVigente(db, token);
  if (!sensor) return err("Token inválido o revocado.", 401);
  if (await plantaSoloLectura(db, sensor.plant_id)) {
    return err("La planta está en solo lectura (terminó la prueba gratis): no se guardan lecturas.", 402);
  }
  try {
    const r = await guardarLecturasSensor(db, sensor, [{ temperatura }]);
    return NextResponse.json(r, { status: r.guardadas ? 200 : 400, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof SensorError) return err(e.message, e.status);
    console.error("sensores/shelly:", e);
    return err("Error interno.", 500);
  }
}
