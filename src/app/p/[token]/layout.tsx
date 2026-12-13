import type { Metadata } from "next";

// El token va en la URL: que no lo indexen ni lo pasen como referer a otros sitios.
export const metadata: Metadata = {
  title: "Grapalia · Portal de proveedores",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
