import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Delta — Calidad Alimentaria sin Papel",
  description:
    "Registros digitales de BPM, POES, temperaturas y CAPAs con carga móvil por QR y paquete de auditoría PDF.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
