import type { Metadata } from "next";

// El QR lleva el token del punto en la URL: que no lo indexen.
export const metadata: Metadata = {
  title: "Carga por QR",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
