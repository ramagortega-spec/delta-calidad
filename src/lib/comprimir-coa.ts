import { comprimirFoto } from "@/lib/comprimir-foto";

/** Fotos del COA: perfil "documento" (ver comprimir-foto.ts). Los PDF pasan tal cual. Solo en el navegador. */
export function comprimirCoa(file: File): Promise<Blob> {
  return comprimirFoto(file, "documento");
}
