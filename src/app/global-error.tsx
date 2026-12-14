"use client";

// Último recurso si falla el layout raíz. Lleva su propio <html> y estilos mínimos en línea.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es-AR">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f8fafc", color: "#0f172a", margin: 0 }}>
        <main style={{ maxWidth: 380, margin: "15vh auto", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20 }}>Grapalia no pudo cargar</h1>
          <p style={{ fontSize: 14, color: "#475569" }}>No se perdió nada de lo ya guardado. Probá de nuevo en un momento.</p>
          <button
            onClick={reset}
            style={{ marginTop: 16, background: "#059669", color: "#fff", border: 0, borderRadius: 8, padding: "10px 16px", fontWeight: 600 }}
          >
            Probar de nuevo
          </button>
        </main>
      </body>
    </html>
  );
}
