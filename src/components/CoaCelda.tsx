import type { ReceptionLog } from "@/lib/types";
import { coaFueraTexto } from "@/lib/recepciones";

/** Estado del COA de una recepción, con enlace al archivo cuando está adjunto. */
export default function CoaCelda({ r }: { r: ReceptionLog }) {
  if (r.coa_status === "adjunto") {
    const fuera = coaFueraTexto(r);
    return (
      <span className="text-xs">
        <a
          href={`/api/coa/${r.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className={`font-semibold underline ${r.coa_out_of_spec ? "text-red-700" : "text-emerald-700"}`}
          title={r.coa_sha256 ? `SHA-256 ${r.coa_sha256}` : undefined}
        >
          Ver COA
        </a>
        {fuera && <span className="block text-red-700">Fuera de espec.: {fuera}</span>}
        {r.coa_sha256 && <span className="block font-mono text-[10px] text-slate-400">{r.coa_sha256.slice(0, 12)}</span>}
      </span>
    );
  }
  if (r.coa_status === "falta") return <span className="text-xs font-semibold text-amber-700">Falta</span>;
  return <span className="text-xs text-slate-400">—</span>;
}
