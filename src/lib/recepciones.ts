import type { ReceptionLog } from "@/lib/types";

/** Observaciones de una recepción, en el orden en que se muestran en tablero, carpeta y CSV. */
export function fallasRecepcion(r: ReceptionLog): string[] {
  return [
    !r.transport_ok && "transporte",
    !r.packaging_ok && "envase",
    !r.label_ok && "rótulo",
    r.expired_on_arrival && "llegó vencido",
    r.coa_out_of_spec && "COA fuera de especificación",
  ].filter(Boolean) as string[];
}

/** Valores del COA que no cumplen la especificación, como texto corto. */
export function coaFueraTexto(r: ReceptionLog): string {
  return (r.coa_values ?? [])
    .filter((v) => v.ok === false)
    .map((v) => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ""} (${v.min ?? "—"} a ${v.max ?? "—"})`)
    .join("; ");
}

export function coaEstadoTexto(r: ReceptionLog): string {
  if (r.coa_status === "adjunto") return r.coa_out_of_spec ? "Adjunto, fuera de especificación" : "Adjunto";
  if (r.coa_status === "falta") return "Falta";
  return "No corresponde";
}
