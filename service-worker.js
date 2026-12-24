// Viviendia: funciona como app instalada y abre aunque no haya conexión (con los últimos datos guardados).
const CACHE = "viviendia-v28";
const SHELL = ["./", "./index.html", "./pro.js", "./pro.css", "./chart.js", "./popups.js", "./vista3d.js", "./mapa-plus.js", "./zona-informe.js", "./presentacion.js", "./ortofotos.js", "./suelo.js", "./hoja.js", "./i18n.js", "./traducir.js", "./hipoteca.js", "./portal.js", "./inmueble.js", "./mercado.js", "./comparar.js", "./afinidad.js", "./calidad.js", "./icons.js", "./config.js", "./vendor/qrcode.js",
  "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png", "./offline.html"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Fotos de anuncios (Supabase Storage): en directo y, sin conexión, la copia guardada con «Usar sin conexión»
  if (url.origin !== self.location.origin && url.pathname.includes("/storage/v1/object/public/")) {
    e.respondWith(fetch(req).catch(async () => (await caches.match(req)) || Response.error()));
    return;
  }
  // Resto de servicios externos (Catastro, mapas, Supabase…): siempre en directo, sin pasar por aquí
  if (url.origin !== self.location.origin) return;
  // Archivos propios: primero la red (para tener siempre la última versión) y, sin conexión, la copia guardada
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && !url.pathname.includes("/data/alquiler/")) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req, { ignoreSearch: req.mode === "navigate" })) || (req.mode === "navigate" ? caches.match("./offline.html") : Response.error()))
  );
});
