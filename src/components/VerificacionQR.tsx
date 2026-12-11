"use client";

// Bloque de verificación de un documento emitido: QR a /v/<id>, hash y datos de emisión.
// Se imprime al pie del PDF (informe del DT o carpeta de inspección).
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { formatDateTimeAR } from "@/lib/format";
import type { IssuedDocument } from "@/lib/types";

export function VerificacionQR({ doc }: { doc: IssuedDocument }) {
  const [src, setSrc] = useState<string | null>(null);
  const url = typeof window !== "undefined" ? `${window.location.origin}/v/${doc.id}` : `/v/${doc.id}`;

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 240, errorCorrectionLevel: "M" })
      .then(setSrc)
      .catch(() => setSrc(null));
  }, [url]);

  return (
    <section className="print-break-inside-avoid mt-8 flex items-start gap-4 rounded-lg border border-slate-300 p-4 text-xs text-slate-700">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="QR de verificación" className="h-28 w-28 shrink-0" />
      ) : (
        <div className="h-28 w-28 shrink-0 bg-slate-100" />
      )}
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-semibold text-slate-900">Documento verificable</p>
        <p>
          Emitido el {formatDateTimeAR(doc.issued_at)} por {doc.issued_by_name}. Cubre {doc.record_count}{" "}
          registros, sellados con hora del servidor y sin posibilidad de edición.
        </p>
        <p>
          Escaneá el código o entrá a <span className="font-mono">{url}</span> para comprobar que los registros no
          fueron alterados desde la emisión.
        </p>
        <p className="break-all font-mono text-[10px] text-slate-500">SHA-256 {doc.content_hash}</p>
      </div>
    </section>
  );
}
