import { PlantProvider } from "@/components/PlantProvider";

// Todo lo que está bajo (panel) requiere login (ver src/middleware.ts) y muestra solo
// las plantas del usuario.
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <PlantProvider>
      {/* En computadora el menú es una barra lateral fija de 16rem (ver Navbar). */}
      <div className="lg:pl-64 print:pl-0">{children}</div>
    </PlantProvider>
  );
}
