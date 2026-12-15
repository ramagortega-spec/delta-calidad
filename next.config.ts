import type { NextConfig } from "next";

// Encabezados de seguridad para todas las páginas. La cámara queda permitida solo para el propio
// sitio (fotos de evidencia y del COA); ninguna página se puede mostrar dentro de otro sitio.
const seguridad = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // La página de inicio (src/app/inicio/route.ts) lee public/landing/index.html en el servidor.
  outputFileTracingIncludes: { "/inicio": ["./public/landing/index.html"] },
  async headers() {
    return [{ source: "/:path*", headers: seguridad }];
  },
};

export default nextConfig;
