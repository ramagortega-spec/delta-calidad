// Copia semanal fuera de Supabase: además del bucket "respaldos", sube la misma exportación,
// comprimida (.json.gz), a un repositorio PRIVADO de GitHub de Ramiro. El plan gratis de Supabase
// no hace respaldos propios: si el proyecto se pierde o se pausa más de un año, esta copia queda.
// Guarda los registros y la lista de archivos con su SHA-256, no las fotos ni los PDF.
//
// Apagado salvo que estén las dos variables:
//   RESPALDO_GITHUB_REPO  = "usuario/repositorio" (privado)
//   RESPALDO_GITHUB_TOKEN = token fine-grained con permiso Contents: Read and write solo en ese repo
// Solo servidor.
import { gzipSync } from "node:zlib";
import { envVar } from "@/lib/env";

const API = "https://api.github.com";
// La API de contenidos de GitHub rechaza archivos grandes; por encima de esto se avisa en el cron.
const MAX_GZ = 9 * 1024 * 1024;

function config(): { repo: string; token: string } | null {
  const repo = envVar("RESPALDO_GITHUB_REPO");
  const token = envVar("RESPALDO_GITHUB_TOKEN");
  if (!repo || !token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  return { repo, token };
}

export function respaldoExternoConfigurado(): boolean {
  return config() !== null;
}

function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "delta-calidad-respaldo",
  };
}

/**
 * Sube `json` como `<carpeta>/<fecha>.json.gz` al repositorio privado. Si el archivo ya existe
 * (el cron corrió dos veces el mismo día) lo reemplaza.
 */
export async function subirRespaldoExterno(carpeta: string, fecha: string, json: string): Promise<void> {
  const c = config();
  if (!c) return;
  const gz = gzipSync(Buffer.from(json));
  if (gz.length > MAX_GZ) throw new Error(`la copia comprimida pesa ${gz.length} bytes, más de lo que acepta GitHub`);
  const ruta = `${carpeta.replace(/[^\w.-]/g, "_")}/${fecha}.json.gz`;
  const url = `${API}/repos/${c.repo}/contents/${ruta}`;

  // Si ya existe, GitHub pide su sha para reemplazarlo.
  let sha: string | undefined;
  const previo = await fetch(url, { headers: headers(c.token), cache: "no-store" });
  if (previo.ok) sha = ((await previo.json()) as { sha?: string }).sha;
  else if (previo.status !== 404) throw new Error(`GitHub respondió ${previo.status} al buscar ${ruta}`);

  const res = await fetch(url, {
    method: "PUT",
    headers: { ...headers(c.token), "Content-Type": "application/json" },
    body: JSON.stringify({ message: `Copia semanal ${carpeta} ${fecha}`, content: gz.toString("base64"), sha }),
  });
  if (!res.ok) throw new Error(`GitHub respondió ${res.status} al subir ${ruta}`);
}
