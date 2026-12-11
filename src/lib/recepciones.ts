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

/** Límites de un parámetro: "4.8 a 5.6", "máx. 100 UFC/g", "mín. 26 %". */
export function limitesTexto(p: { min: number | null; max: number | null; unit: string | null }): string {
  const u = p.unit ? ` ${p.unit}` : "";
  if (p.min !== null && p.max !== null) return `${p.min} a ${p.max}${u}`;
  if (p.max !== null) return `máx. ${p.max}${u}`;
  return `mín. ${p.min}${u}`;
}

/** Valores del COA que no cumplen la especificación, como texto corto. */
export function coaFueraTexto(r: ReceptionLog): string {
  return (r.coa_values ?? [])
    .filter((v) => v.ok === false)
    .map((v) => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ""} (${limitesTexto(v)})`)
    .join("; ");
}

export function coaEstadoTexto(r: ReceptionLog): string {
  if (r.coa_status === "adjunto") return r.coa_out_of_spec ? "Adjunto, fuera de especificación" : "Adjunto";
  if (r.coa_status === "falta") return "Falta";
  return "No corresponde";
}
