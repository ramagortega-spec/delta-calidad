// Comentarios de los usuarios (problemas, ideas). Se guardan en la tabla comentarios y, si el
// correo está encendido, se avisan por correo. Solo servidor.
// Variables:
//   COMENTARIOS_ADMIN_EMAILS  correos (separados por coma) que pueden leerlos en /comentarios
//   COMENTARIOS_CORREO        a dónde avisar cada comentario nuevo (si falta, CONTACTO_EMAIL)
import type { SupabaseClient } from "@supabase/supabase-js";
import { envVar } from "@/lib/env";
import { correoSimple, urlDelta } from "@/lib/avisos-texto";
import { correoHabilitado, enviarCorreo, normalizarCorreo } from "@/lib/correo";

export const TIPOS_COMENTARIO = ["problema", "idea", "otro"] as const;
export type TipoComentario = (typeof TIPOS_COMENTARIO)[number];

export interface Comentario {
  id: string;
  plant_id: string | null;
  user_id: string | null;
  autor: string | null;
  email: string | null;
  origen: "panel" | "operario";
  tipo: TipoComentario;
  mensaje: string;
  pagina: string | null;
  created_at: string;
}

export const ETIQUETA_TIPO: Record<TipoComentario, string> = {
  problema: "Algo no anda",
  idea: "Idea o pedido",
  otro: "Otro",
};

/** ¿Este correo puede leer los comentarios? */
export function esAdminComentarios(email: string | null | undefined): boolean {
  const e = normalizarCorreo(email);
  if (!e) return false;
  return (envVar("COMENTARIOS_ADMIN_EMAILS") ?? "")
    .split(",")
    .map((x) => normalizarCorreo(x))
    .includes(e);
}

export function faltaTablaComentarios(error: { code?: string } | null | undefined): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/** Avisa por correo un comentario nuevo. No falla nunca: si no se puede, queda solo en la base. */
export async function avisarComentario(c: Omit<Comentario, "id" | "created_at">, planta: string | null): Promise<void> {
  if (!correoHabilitado()) return;
  const to = normalizarCorreo(envVar("COMENTARIOS_CORREO")) ?? normalizarCorreo(envVar("CONTACTO_EMAIL"));
  if (!to) return;
  const base = urlDelta();
  const quien = [c.autor, c.email].filter(Boolean).join(", ") || (c.origen === "operario" ? "un operario" : "un usuario");
  const msg = correoSimple(
    `Grapalia: comentario nuevo (${ETIQUETA_TIPO[c.tipo]}) de ${planta ?? "un usuario"}`,
    [
      `${ETIQUETA_TIPO[c.tipo]}, de ${quien}${planta ? ` en ${planta}` : ""}${c.origen === "operario" ? " (pantalla del operario)" : ""}.`,
      c.mensaje,
      ...(c.pagina ? [`Página: ${c.pagina}`] : []),
    ],
    base ? { url: `${base}/comentarios`, texto: "Ver todos los comentarios" } : null,
    "Te llega porque figurás como destinatario de los comentarios de Grapalia (COMENTARIOS_CORREO)."
  );
  const r = await enviarCorreo({ to, ...msg }).catch(() => null);
  if (r && !r.ok) console.error("Aviso de comentario", r.error);
}

/** Cuántos comentarios entraron en la última hora con este filtro (para limitar abusos). */
export async function comentariosRecientes(
  db: SupabaseClient,
  campo: "user_id" | "plant_id",
  valor: string
): Promise<number> {
  const unaHora = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db
    .from("comentarios")
    .select("id", { count: "exact", head: true })
    .eq(campo, valor)
    .gte("created_at", unaHora);
  return count ?? 0;
}
