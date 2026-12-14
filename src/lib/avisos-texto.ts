// Partes puras de los avisos (sin base de datos): qué puntos recordar hoy y cómo listarlos.
import { diaAR, frecuencia } from "@/lib/agenda";
import { envVar } from "@/lib/env";
import type { Checkpoint } from "@/lib/types";

/** ¿Corresponde recordar hoy un punto de control con esta frecuencia? */
export function tocaRecordar(cp: Pick<Checkpoint, "frequency">, ahora: Date): boolean {
  const freq = frecuencia(cp);
  if (freq === "diaria") return true;
  const hoy = diaAR(ahora);
  if (freq === "semanal") {
    // De viernes a domingo (la semana va de lunes a domingo).
    const dow = new Date(`${hoy}T00:00:00Z`).getUTCDay();
    return dow === 5 || dow === 6 || dow === 0;
  }
  // Mensual: los últimos 5 días del mes.
  const [y, m] = hoy.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(hoy.slice(8, 10)) > ultimo - 5;
}

/** "Cámara 1 (2 registros), POES depósito (1 registro) y 3 más". Máximo ~280 caracteres. */
export function listaFaltantes(items: { cp: Pick<Checkpoint, "name">; faltan: number }[], soloNombre = false): string {
  const partes = items.map((x) =>
    soloNombre ? x.cp.name : `${x.cp.name} (${x.faltan} ${x.faltan === 1 ? "registro" : "registros"})`
  );
  const out: string[] = [];
  let largo = 0;
  for (const p of partes) {
    if (largo + p.length > 250) break;
    out.push(p);
    largo += p.length + 2;
  }
  const resto = partes.length - out.length;
  if (resto > 0) {
    const mas = soloNombre ? (resto === 1 ? "1 más" : `${resto} más`) : resto === 1 ? "punto más" : "puntos más";
    return soloNombre ? `${out.join(", ")} y ${mas}` : `${out.join(", ")} y ${resto} ${mas}`;
  }
  if (out.length === 1) return out[0];
  return `${out.slice(0, -1).join(", ")} y ${out[out.length - 1]}`;
}

/** Nombre para comparar: minúsculas, sin acentos ni espacios de más. */
export function normalizarNombre(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * ¿El destinatario es el responsable de la CAPA? El responsable es texto libre ("Juan Pérez",
 * "Juan"), así que alcanza con que un nombre contenga al otro (al menos 4 letras).
 */
export function esResponsable(destinatario: string, responsable: string): boolean {
  const a = normalizarNombre(destinatario);
  const b = normalizarNombre(responsable);
  if (a.length < 4 || b.length < 4) return a !== "" && a === b;
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * ¿Toca avisar hoy de las CAPAs vencidas? El día después de que vence alguna (para no esperar) y
 * todos los lunes mientras sigan vencidas (para no mandar lo mismo todos los días).
 */
export function tocaAvisarCapas(vencimientos: string[], hoy: string): boolean {
  const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const lunes = new Date(`${hoy}T00:00:00Z`).getUTCDay() === 1;
  return vencimientos.some((d) => d < hoy) && (lunes || vencimientos.includes(ayer));
}

/** "Temperatura cámara 2 (resp. Juan, venció el 05/12) y 2 más". Máximo ~280 caracteres. */
export function listaCapas(capas: { title: string; responsible: string; due_date: string }[]): string {
  const partes = capas.map(
    (c) => `${c.title.slice(0, 80)} (resp. ${c.responsible.slice(0, 40)}, venció el ${c.due_date.slice(8, 10)}/${c.due_date.slice(5, 7)})`
  );
  return listaFaltantes(partes.map((p) => ({ cp: { name: p }, faltan: 0 })), true);
}

function escaparHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Dirección pública de Delta para el enlace del correo, si se conoce. */
export function urlDelta(): string | null {
  const explicita = envVar("AVISOS_URL_DELTA");
  if (explicita && /^https:\/\//.test(explicita)) return explicita.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel}` : null;
}

/**
 * Asunto, texto y HTML del correo de un aviso. Usa los mismos parámetros que la plantilla
 * de WhatsApp: desvío [planta, severidad, detalle]; recordatorio [planta, faltantes].
 */
export function textoCorreo(
  kind: "desvio" | "recordatorio" | "capas_vencidas",
  params: string[],
  base: string | null = urlDelta()
): { asunto: string; texto: string; html: string } {
  const p = params.map((x) => (typeof x === "string" && x.trim() ? x.trim() : "-"));
  const [planta, segundo, tercero] = [p[0] ?? "la planta", p[1] ?? "-", p[2] ?? "-"];
  const enlace = base ? (kind === "recordatorio" ? `${base}/pendientes` : `${base}/`) : null;
  let asunto: string;
  let parrafos: string[];
  if (kind === "desvio") {
    asunto = `Grapalia: desvío nuevo en ${planta} (severidad ${segundo})`;
    parrafos = [
      `Hay un desvío nuevo en ${planta}, de severidad ${segundo}.`,
      `Detalle: ${tercero}.`,
      "Podés verlo y gestionarlo en el tablero de Grapalia.",
    ];
  } else if (kind === "capas_vencidas") {
    asunto = `Grapalia: CAPAs vencidas en ${planta}`;
    parrafos = [
      `En ${planta} hay acciones correctivas (CAPAs) con la fecha límite pasada: ${segundo}.`,
      "Podés cerrarlas o cambiarles la fecha en el tablero de Grapalia, en la pestaña CAPAs.",
    ];
  } else {
    asunto = `Grapalia: falta cargar registros en ${planta}`;
    parrafos = [
      `En ${planta} todavía falta cargar ${segundo}.`,
      "Los operarios pueden cargarlo desde el QR de cada punto de control.",
    ];
  }
  const pie = "Recibís este correo porque figurás como destinatario de los avisos de Grapalia de esta planta. Para dejar de recibirlos, pedile al DT que te quite en Ajustes.";
  const texto = [...parrafos, ...(enlace ? [enlace] : []), "", pie].join("\n\n").replace(/\n{3,}/g, "\n\n");
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">',
    ...parrafos.map((x) => `<p>${escaparHtml(x)}</p>`),
    ...(enlace ? [`<p><a href="${escaparHtml(enlace)}">Abrir Grapalia</a></p>`] : []),
    `<p style="font-size:12px;color:#6b7280">${escaparHtml(pie)}</p>`,
    "</div>",
  ].join("");
  return { asunto: asunto.slice(0, 200), texto, html };
}

/** Correo simple con el mismo formato que los avisos (párrafos, enlace opcional y pie). */
export function correoSimple(
  asunto: string,
  parrafos: string[],
  enlace: { url: string; texto: string } | null,
  pie: string
): { asunto: string; texto: string; html: string } {
  const texto = [...parrafos, ...(enlace ? [enlace.url] : []), "", pie].join("\n\n").replace(/\n{3,}/g, "\n\n");
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">',
    ...parrafos.map((x) => `<p>${escaparHtml(x)}</p>`),
    ...(enlace ? [`<p><a href="${escaparHtml(enlace.url)}">${escaparHtml(enlace.texto)}</a></p>`] : []),
    `<p style="font-size:12px;color:#6b7280">${escaparHtml(pie)}</p>`,
    "</div>",
  ].join("");
  return { asunto: asunto.slice(0, 200), texto, html };
}
