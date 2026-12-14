import type { MetadataRoute } from "next";

// Permite "Agregar a la pantalla de inicio" en el celular del operario y del DT.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Grapalia · Calidad alimentaria sin papel",
    short_name: "Grapalia",
    description: "Registros de BPM, POES, temperaturas y desvíos con carga por QR.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#047857",
    lang: "es-AR",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
