// Exportación a CSV. Por defecto, como la abre bien Excel en español: separador ";" y BOM UTF-8 para
// los acentos. El enlace que leen Google Sheets (IMPORTDATA) y Power Query va con ",", que es lo que
// esos lectores esperan por defecto.
type Celda = string | number | null | undefined;

export function aCsv(filas: Celda[][], opciones: { separador?: ";" | ","; bom?: boolean } = {}): string {
  const sep = opciones.separador ?? ";";
  const bom = opciones.bom ?? true;
  const especial = sep === ";" ? /[";\n\r]/ : /[",\n\r]/;
  const celda = (v: Celda) => {
    const s = v === null || v === undefined ? "" : String(v);
    return especial.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (bom ? "\uFEFF" : "") + filas.map((f) => f.map(celda).join(sep)).join("\r\n");
}

export function descargarCsv(nombre: string, filas: Celda[][]) {
  const blob = new Blob([aCsv(filas)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
