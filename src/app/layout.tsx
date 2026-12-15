import type { Metadata, Viewport } from "next";
import { DM_Mono, Instrument_Sans } from "next/font/google";
import "./globals.css";

// Tipografía de Grapalia: Instrument Sans, la misma del logo y de la web (elegida el 12/12).
// next/font la sirve desde el propio sitio, sin pedirle nada a Google en cada visita.
// Fuente variable (peso y ancho), como en la página de inicio: permite los pesos intermedios del sistema.
const marca = Instrument_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--fuente-marca", display: "swap" });
// DM Mono para PIN, códigos, lotes y hashes (la misma pareja de la página de inicio).
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--fuente-mono", display: "swap" });

// Dirección pública del sitio para los enlaces de vista previa (WhatsApp, LinkedIn, correo).
// En Vercel se toma sola del dominio de producción; NEXT_PUBLIC_SITE_URL la fija a mano.
function sitio(): URL {
  const propio = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  try {
    if (propio) return new URL(propio);
    if (vercel) return new URL(`https://${vercel}`);
  } catch {
    // Valor inválido: se usa el de desarrollo.
  }
  return new URL("http://localhost:3000");
}

const descripcion =
  "Registros de BPM, POES, temperaturas, recepciones y desvíos con carga por QR desde el celular, y una carpeta lista para el inspector, verificable por QR.";

export const metadata: Metadata = {
  metadataBase: sitio(),
  title: { default: "Grapalia · Calidad alimentaria sin papel", template: "%s · Grapalia" },
  description: descripcion,
  applicationName: "Grapalia",
  openGraph: {
    type: "website",
    locale: "es_AR",
    siteName: "Grapalia",
    title: "Grapalia · Calidad alimentaria sin papel",
    description: descripcion,
  },
  appleWebApp: { capable: true, title: "Grapalia", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#047857",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-AR" className={`${marca.variable} ${mono.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
