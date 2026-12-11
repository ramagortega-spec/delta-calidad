// Cola de registros guardados en el teléfono cuando no hay señal (solo navegador).
// Cada registro lleva un id de envío (el servidor no lo duplica si se reintenta) y la hora del
// teléfono. Se sube solo al volver la señal o al abrir cualquier QR de Delta. Incluye el PIN
// del operario hasta que se sube: si el servidor lo rechaza, se borra el PIN y queda el error; el
// operario puede reintentarlo con su PIN sin volver a cargar la lectura.

const CLAVE = "delta.cola-sin-conexion";
const CLAVE_DISPOSITIVO = "delta.dispositivo";
const MAX = 50;

export interface Pendiente {
  envioId: string;
  horaTelefono: string;
  etiqueta: string;
  payload: Record<string, unknown>;
  error?: string;
  /** Código HTTP del rechazo: 410 (más de 72 horas en el teléfono) no se puede reintentar. */
  codigo?: number;
}

/**
 * Id al azar de este teléfono, guardado en el navegador. El servidor lo usa (junto con la IP, como
 * huella) para que los PIN equivocados bloqueen solo este teléfono y no a toda la planta.
 */
export function idDispositivo(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem(CLAVE_DISPOSITIVO);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CLAVE_DISPOSITIVO, id);
    }
    return id;
  } catch {
    return "";
  }
}

export function leerCola(): Pendiente[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(v) ? (v as Pendiente[]) : [];
  } catch {
    return [];
  }
}

function guardar(cola: Pendiente[]) {
  localStorage.setItem(CLAVE, JSON.stringify(cola));
}

export function encolar(p: Pendiente): void {
  const cola = leerCola();
  if (cola.length >= MAX) throw new Error("El teléfono ya tiene muchos registros sin subir. Buscá señal y subilos.");
  guardar([...cola, p]);
}

export function descartar(envioId: string): void {
  guardar(leerCola().filter((p) => p.envioId !== envioId));
}

/**
 * Un registro rechazado (por ejemplo, PIN equivocado al cargarlo sin señal) vuelve a la cola con un
 * PIN nuevo. Conserva el id de envío y la hora del teléfono: la lectura no se pierde.
 */
export function reintentarConPin(envioId: string, pin: string): void {
  guardar(
    leerCola().map((x) =>
      x.envioId === envioId ? { ...x, payload: { ...x.payload, pin }, error: undefined, codigo: undefined } : x
    )
  );
}

/** true si el error es de red (sin señal), no una respuesta del servidor. */
export function esErrorDeRed(e: unknown): boolean {
  return e instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false);
}

let subiendo = false;

/** Sube lo pendiente en orden. Se corta al primer error de red. */
export async function subirCola(): Promise<{ subidos: number; quedan: number }> {
  if (subiendo) return { subidos: 0, quedan: leerCola().length };
  subiendo = true;
  let subidos = 0;
  try {
    for (const p of leerCola()) {
      if (p.error) continue;
      let res: Response;
      try {
        res = await fetch("/api/registros", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...p.payload,
            dispositivo: idDispositivo(),
            envioId: p.envioId,
            horaTelefono: p.horaTelefono,
          }),
        });
      } catch {
        break;
      }
      if (res.ok) {
        descartar(p.envioId);
        subidos++;
        continue;
      }
      if (res.status >= 500 || res.status === 429) break;
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      // Rechazado (PIN incorrecto, QR viejo, etc.): se borra el PIN y queda el aviso.
      guardar(
        leerCola().map((x) =>
          x.envioId === p.envioId
            ? { ...x, payload: { ...x.payload, pin: undefined }, error: data.error ?? "No se pudo subir", codigo: res.status }
            : x
        )
      );
    }
  } finally {
    subiendo = false;
  }
  return { subidos, quedan: leerCola().length };
}

const CLAVE_INFORME = "delta.cola-informe";

/**
 * Le cuenta al servidor cuántos registros esperan en este teléfono para esta planta, así el DT lo
 * ve en el tablero (por ejemplo, registros rechazados que esperan el PIN). Solo se manda si cambió
 * algo o pasaron 6 horas. Sin señal falla en silencio y se reintenta la próxima vez.
 */
export async function informarCola(ctx: { plantSlug: string; qrCode: string; token: string }): Promise<void> {
  if (typeof window === "undefined" || !ctx.token) return;
  const deEstaPlanta = leerCola().filter((p) => p.payload.plantSlug === ctx.plantSlug);
  const pendientes = deEstaPlanta.filter((p) => !p.error).length;
  const rechazados = deEstaPlanta.length - pendientes;
  const masViejo = deEstaPlanta.map((p) => p.horaTelefono).sort()[0] ?? null;
  const firma = `${ctx.plantSlug}|${pendientes}|${rechazados}|${masViejo ?? ""}`;
  try {
    const previo = JSON.parse(localStorage.getItem(CLAVE_INFORME) ?? "{}") as { firma?: string; cuando?: number };
    if (previo.firma === firma && Date.now() - (previo.cuando ?? 0) < 6 * 60 * 60 * 1000) return;
    const res = await fetch("/api/cola-estado", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ctx, dispositivo: idDispositivo(), pendientes, rechazados, masViejo }),
    });
    if (res.ok) localStorage.setItem(CLAVE_INFORME, JSON.stringify({ firma, cuando: Date.now() }));
  } catch {
    // Sin señal o sin almacenamiento: no pasa nada, se informa la próxima vez.
  }
}
