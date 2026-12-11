// Delta: service worker de la pantalla del operario. Guarda una copia de las pantallas de QR ya
// abiertas (y sus datos) para que se puedan abrir y cargar sin señal; lo cargado queda en la
// cola del teléfono y se sube al volver la señal. No toca el panel ni las demás APIs.
const CACHE = "delta-operario-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("delta-operario-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function primeroRed(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    const copia = await cache.match(request);
    if (copia) return copia;
    throw e;
  }
}

async function primeroCache(request) {
  const cache = await caches.open(CACHE);
  const copia = await cache.match(request);
  if (copia) return copia;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(primeroCache(req));
  } else if ((req.mode === "navigate" && url.pathname.startsWith("/c/")) || url.pathname === "/api/qr-context") {
    event.respondWith(primeroRed(req));
  }
});
