"use client";

// Plantas visibles para el usuario logueado (RLS: solo las suyas) y la planta elegida.
// Un DT con varias plantas cambia de planta desde la barra superior.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { MemberRole, Plant } from "@/lib/types";

const STORAGE_KEY = "delta.planta";

interface PlantContextValue {
  plants: Plant[];
  plant: Plant | null;
  role: MemberRole | null;
  canWrite: boolean;
  userEmail: string | null;
  displayName: string | null;
  loading: boolean;
  error: string | null;
  selectPlant: (slug: string) => void;
  signOut: () => Promise<void>;
}

const PlantContext = createContext<PlantContextValue | null>(null);

export function PlantProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [plants, setPlants] = useState<Plant[]>([]);
  const [roles, setRoles] = useState<Record<string, { role: MemberRole; name: string | null }>>({});
  const [slug, setSlug] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      setUserEmail(user.email ?? null);
      const [plantsRes, membersRes] = await Promise.all([
        supabase.from("plants").select("*").order("name", { ascending: true }),
        supabase.from("plant_members").select("plant_id, role, display_name").eq("user_id", user.id),
      ]);
      if (plantsRes.error || membersRes.error) {
        setError("No se pudieron leer tus plantas.");
        setLoading(false);
        return;
      }
      const list = (plantsRes.data ?? []) as Plant[];
      const roleMap: Record<string, { role: MemberRole; name: string | null }> = {};
      for (const m of membersRes.data ?? []) {
        roleMap[m.plant_id] = { role: m.role as MemberRole, name: m.display_name };
      }
      setPlants(list);
      setRoles(roleMap);
      const saved = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      setSlug(list.find((p) => p.slug === saved)?.slug ?? list[0]?.slug ?? null);
      if (list.length === 0) {
        setError("Tu usuario todavía no tiene plantas asignadas. Pedile acceso al administrador de Delta.");
      }
      setLoading(false);
    };
    load();
  }, [router]);

  const selectPlant = useCallback((next: string) => {
    setSlug(next);
    localStorage.setItem(STORAGE_KEY, next);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }, [router]);

  const plant = plants.find((p) => p.slug === slug) ?? null;
  const membership = plant ? roles[plant.id] : undefined;
  const role = membership?.role ?? null;

  return (
    <PlantContext.Provider
      value={{
        plants,
        plant,
        role,
        canWrite: role === "dt" || role === "dueno",
        userEmail,
        displayName: membership?.name || userEmail,
        loading,
        error,
        selectPlant,
        signOut,
      }}
    >
      {children}
    </PlantContext.Provider>
  );
}

export function usePlant(): PlantContextValue {
  const ctx = useContext(PlantContext);
  if (!ctx) throw new Error("usePlant debe usarse dentro de PlantProvider");
  return ctx;
}
