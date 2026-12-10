// Cliente de Supabase con la sesión del usuario (cookies). Para Route Handlers.
// Respeta RLS: solo ve las plantas de las que el usuario es miembro.
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { MemberRole } from "@/lib/types";

export async function getSupabaseServer(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Llamado desde un contexto sin escritura de cookies: el middleware renueva la sesión.
          }
        },
      },
    }
  );
}

export interface Membership {
  user: User;
  role: MemberRole;
  displayName: string;
  db: SupabaseClient;
}

/** Devuelve el usuario y su rol en la planta, o null si no tiene sesión o no es miembro. */
export async function getMembership(plantId: string): Promise<Membership | null> {
  const db = await getSupabaseServer();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return null;
  const { data } = await db
    .from("plant_members")
    .select("role, display_name")
    .eq("plant_id", plantId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return null;
  return {
    user,
    role: data.role as MemberRole,
    displayName: data.display_name || user.email || "Usuario",
    db,
  };
}

export const canWrite = (role: MemberRole) => role === "dt" || role === "dueno";
