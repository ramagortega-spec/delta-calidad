// API para sensores y data loggers de temperatura.
//   POST /api/sensores/lecturas
//   Authorization: Bearer <token del sensor>
//   { "lecturas": [{ "temperatura": 3.8, "medidoEn": "2026-12-11T10:00:00Z", "id": "<uuid>" }] }
// También acepta una sola lectura sin la lista. "medidoEn" e "id" son opcionales: "id" evita
// duplicados si el equipo reintenta. Responde cuántas se guardaron y cuáles se rechazaron.
import { plantaSoloLectura } from "@/lib/plan-acceso-servidor";
import { NextResponse } from "next/server";
import { sensoresHabilitados } from "@/lib/flags";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { guardarLecturasSensor, sensorVigente, SensorError, tokenDeCabecera } from "@/lib/sensores";

export const runtime = "nodejs";

const err = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  if (!sensoresHabilitados()) return err("La API de sensores no está habilitada.", 403);
  const token = tokenDeCabecera(req);
  if (!token) return err("Falta el token del sensor (Authorization: Bearer ...).", 401);
  const db = getSupabaseAdmin();
  const sensor = await sensorVigente(db, token);
  if (!sensor) return err("Token inválido o revocado.", 401);
  if (await plantaSoloLectura(db, sensor.plant_id)) {
    return err("La planta está en solo lectura (terminó la prueba gratis): no se guardan lecturas.", 402);
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err("El cuerpo tiene que ser JSON.", 400);
  const lecturas = Array.isArray(body.lecturas) ? body.lecturas : [body];
  try {
    return NextResponse.json(await guardarLecturasSensor(db, sensor, lecturas));
  } catch (e) {
    if (e instanceof SensorError) return err(e.message, e.status);
    console.error("sensores/lecturas:", e);
    return err("Error interno.", 500);
  }
}
