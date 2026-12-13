// Achica las fotos en el teléfono antes de subirlas, para que el plan gratis de Supabase (1 GB de
// archivos) alcance para varias plantas. Solo en el navegador. Los PDF y lo que no sea imagen pasan
// tal cual. Si algo falla, sube el archivo original: nunca se pierde un registro por la compresión.
//
// Interruptor: NEXT_PUBLIC_FOTOS_LIVIANAS=false vuelve a la compresión anterior (2000 px, JPEG 0,85,
// unos 400 a 800 KB por foto). Encendido por defecto. Se lee al compilar: cambiarlo pide redeploy.

export type PerfilFoto = "evidencia" | "documento";

interface Perfil {
  /** Lado mayor inicial, en píxeles. */
  lado: number;
  /** Lado mayor mínimo: por debajo de esto no se achica más aunque pase del objetivo. */
  ladoMinimo: number;
  /** Peso buscado, en bytes. */
  objetivo: number;
}

// "documento" (COA, planilla) conserva más resolución para que se lea la letra chica.
const PERFILES: Record<PerfilFoto, Perfil> = {
  evidencia: { lado: 1280, ladoMinimo: 960, objetivo: 100_000 },
  documento: { lado: 1600, ladoMinimo: 1200, objetivo: 150_000 },
};

// Calidades JPEG que se prueban en orden. 0,5 es el piso: más abajo se ven bloques en el texto.
const CALIDADES = [0.72, 0.62, 0.52];

export function fotosLivianasHabilitadas(): boolean {
  return (process.env.NEXT_PUBLIC_FOTOS_LIVIANAS ?? "").trim().toLowerCase() !== "false";
}

function aJpeg(bmp: ImageBitmap, lado: number, calidad: number): Promise<Blob | null> {
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  const ctx = canvas.getContext("2d")!;
  // Fondo blanco: una PNG con transparencia no queda negra al pasar a JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, "image/jpeg", calidad));
}

/** Devuelve la foto en JPEG, lo más cerca posible del peso del perfil sin bajar de su lado mínimo. */
export async function comprimirFoto(file: File, perfil: PerfilFoto): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (!fotosLivianasHabilitadas()) return (await aJpeg(bmp, 2000, 0.85)) ?? file;

    const p = PERFILES[perfil];
    let mejor: Blob | null = null;
    for (let lado = p.lado; lado >= p.ladoMinimo; lado = Math.round(lado * 0.8)) {
      for (const calidad of CALIDADES) {
        const blob = await aJpeg(bmp, lado, calidad);
        if (!blob) continue;
        if (!mejor || blob.size < mejor.size) mejor = blob;
        if (blob.size <= p.objetivo) return blob;
      }
    }
    // No llegó al objetivo sin perder legibilidad: queda la versión más liviana que probó.
    if (mejor && mejor.size < file.size) return mejor;
    return file;
  } catch {
    return file;
  }
}
