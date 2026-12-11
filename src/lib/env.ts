// Lectura tolerante de variables de entorno del servidor. Al cargarlas por consola (sobre todo en
// Windows) suelen quedar con un salto de línea, espacios o comillas de más, y "true\r\n" !== "true".
export function envVar(name: string): string | undefined {
  const raw = process.env[name];
  if (raw == null) return undefined;
  let v = raw.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    v = v.slice(1, -1).trim();
  }
  return v === "" ? undefined : v;
}

/** true solo si la variable dice "true" (sin importar mayúsculas, espacios ni comillas). */
export function envFlag(name: string): boolean {
  return envVar(name)?.toLowerCase() === "true";
}
