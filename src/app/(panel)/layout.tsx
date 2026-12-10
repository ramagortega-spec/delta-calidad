import { PlantProvider } from "@/components/PlantProvider";

// Todo lo que está bajo (panel) requiere login (ver src/middleware.ts) y muestra solo
// las plantas del usuario.
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return <PlantProvider>{children}</PlantProvider>;
}
