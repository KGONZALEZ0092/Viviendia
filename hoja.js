/* Viviendia · Vista rápida de un anuncio al tocar su precio en el mapa (móvil):
   media pantalla abajo con las fotos (deslizables), precio, título y datos clave.
   Tocar otro precio cambia el anuncio sin cerrar; «Ver anuncio» abre la ficha completa. */
(function () {
  "use strict";
  const VV = () => window.VV || {};
  const mob = () => window.matchMedia("(max-width: 768px)").matches;
  let cur = null;

  const el = document.createElement("section");
  el.id = "adSheet"; el.className = "ad-sheet"; el.hidden = true;
  el.setAttribute("aria-label", "Vista rápida del anuncio");
  el.innerHTML = `
    <div class="as-grip" aria-hidden="true"></div>
    <button type="button" class="as-close" aria-label="Cerrar">✕</button>
    <div class="as-photos" id="asPhotos"></div>
    <div class="as-count" id="asCount"></div>
    <div class="as-body">
      <div class="as-price" id="asPrice"></div>
      <h3 class="as-title ad-title" id="asTitle" data-no-i18n></h3>
      <div class="as-zone" id="asZone"></div>
      <div class="as-specs" id="asSpecs"></div>
      <div class="as-acts">
        <button type="button" class="as-nav" id="asPrev" aria-label="Anuncio anterior">‹</button>
        <button type="button" class="btn-accent as-open" id="asOpen">Ver anuncio</button>
        <button type="button" class="as-nav" id="asNext" aria-label="Anuncio siguiente">›</button>
      </div>
    </div>`;
  document.body.appendChild(el);

  const photoUrl = (p) => (typeof p === "string" ? p : p?.url || "");
  function visible() {
    const V = VV(); const map = V.map; if (!map || !V.getAllListings) return [];
    const b = map.getBounds();
    const pins = new Set([...document.querySelectorAll(".price-pin[data-pin-id]")].map((n) => n.dataset.pinId));
    return V.getAllListings().filter((x) => pins.has(x.id) && b.contains([x.lat, x.lng])).sort((a, c) => a.lng - c.lng);
  }

  function fill(item) {
    const V = VV(), esc = V.esc || ((s) => String(s ?? ""));
    cur = item;
    const photos = (item.photos || []).map(photoUrl).filter(Boolean);
    const ph = el.querySelector("#asPhotos");
    ph.innerHTML = (photos.length ? photos : ["img/anuncios/salon-1.jpg"]).map((u, i) => `<img src="${esc(u)}" alt="${esc(item.title || "")}" loading="${i ? "lazy" : "eager"}" />`).join("");
    ph.scrollLeft = 0;
    const n = Math.max(1, photos.length);
    el.querySelector("#asCount").textContent = n > 1 ? `1 / ${n}` : "";
    el.querySelector("#asPrice").textContent = V.formatPrice ? V.formatPrice(item) : item.price;
    el.querySelector("#asTitle").textContent = item.title || "";
    const loc = item.hideExactAddress ? item.zone : item.exactAddress || item.zone;
    el.querySelector("#asZone").textContent = loc ? `📍 ${loc}` : "";
    const sp = [];
    if (item.area) sp.push(`${V.fmtInt ? V.fmtInt(item.area) : item.area} m²`);
    if (item.rooms) sp.push(`${item.rooms} hab.`);
    if (item.baths) sp.push(`${item.baths} ${item.baths == 1 ? "baño" : "baños"}`);
    if (item.area && item.price && item.op !== "alquilar") sp.push(`${V.fmtInt ? V.fmtInt(Math.round(item.price / item.area)) : Math.round(item.price / item.area)} €/m²`);
    (item.extras || []).slice(0, 3).forEach((x) => sp.push(x));
    el.querySelector("#asSpecs").innerHTML = sp.map((s) => `<span>${esc(s)}</span>`).join("");
    document.querySelectorAll(".price-pin.sel").forEach((p) => p.classList.remove("sel"));
    document.querySelector(`.price-pin[data-pin-id="${CSS.escape(item.id)}"]`)?.classList.add("sel");
    const list = visible(); const i = list.findIndex((x) => x.id === item.id);
    el.querySelector("#asPrev").disabled = list.length < 2; el.querySelector("#asNext").disabled = list.length < 2;
    window.VVIcons?.apply?.(el);
  }

  function open(item) {
    if (!item) return;
    fill(item);
    el.hidden = false;
    document.body.classList.add("ad-sheet-on");
    requestAnimationFrame(() => el.classList.add("on"));
    // Que el precio tocado quede a la vista por encima de la hoja
    const map = VV().map;
    if (map) {
      const pt = map.latLngToContainerPoint([item.lat, item.lng]);
      const h = map.getSize().y, limit = h * 0.42;
      if (pt.y > limit) map.panBy([0, pt.y - limit * 0.75], { animate: true });
    }
  }
  function close() {
    el.classList.remove("on");
    document.body.classList.remove("ad-sheet-on");
    document.querySelectorAll(".price-pin.sel").forEach((p) => p.classList.remove("sel"));
    setTimeout(() => { if (!el.classList.contains("on")) el.hidden = true; }, 220);
    cur = null;
  }
  function step(d) {
    const list = visible(); if (list.length < 2 || !cur) return;
    let i = list.findIndex((x) => x.id === cur.id);
    i = ((i < 0 ? 0 : i + d) + list.length) % list.length;
    open(list[i]);
  }

  el.querySelector(".as-close").addEventListener("click", close);
  el.querySelector("#asOpen").addEventListener("click", () => { if (cur) { const id = cur.id; close(); VV().openListing?.(id); } });
  el.querySelector("#asPhotos").addEventListener("click", () => { if (cur) { const id = cur.id; close(); VV().openListing?.(id); } });
  el.querySelector("#asPrev").addEventListener("click", () => step(-1));
  el.querySelector("#asNext").addEventListener("click", () => step(1));
  el.querySelector("#asPhotos").addEventListener("scroll", (e) => {
    const ph = e.currentTarget, n = ph.children.length;
    if (n > 1) el.querySelector("#asCount").textContent = `${Math.round(ph.scrollLeft / ph.clientWidth) + 1} / ${n}`;
  }, { passive: true });
  // Deslizar la hoja hacia abajo la cierra
  let y0 = null;
  el.querySelector(".as-grip").addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener("touchend", (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 60) close(); y0 = null; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.hidden) close(); });
  // Al tocar el mapa (fuera de un precio) o salir del mapa de resultados, se cierra
  const wire = () => {
    const map = VV().map; if (!map) return setTimeout(wire, 300);
    map.on("click", () => { if (!el.hidden) close(); });
    // Los precios se vuelven a pintar al mover el mapa: se marca otra vez el elegido
    map.on("moveend zoomend", () => setTimeout(() => { if (cur) document.querySelector(`.price-pin[data-pin-id="${CSS.escape(cur.id)}"]`)?.classList.add("sel"); }, 60));
  };
  wire();
  new MutationObserver(() => {
    if (!el.hidden && (!document.body.classList.contains("search-map-active") || document.body.classList.contains("mode-data"))) close();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  const css = document.createElement("style");
  css.textContent = `
    .ad-sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1460; height: 52vh; max-height: 470px;
      background: var(--s-2); border-top: 1.5px solid var(--accent-border); border-radius: 22px 22px 0 0;
      box-shadow: 0 -12px 30px rgba(0,0,0,calc(.55 * var(--sh-k, 1))); display: flex; flex-direction: column; overflow: hidden;
      transform: translateY(105%); transition: transform .22s ease; padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 68px); }
    .ad-sheet.on { transform: translateY(0); }
    .ad-sheet[hidden] { display: none; }
    .as-grip { position: absolute; top: 6px; left: 50%; width: 42px; height: 5px; margin-left: -21px; border-radius: 9px; background: rgba(255,255,255,.75); z-index: 2; box-shadow: 0 0 4px rgba(0,0,0,.4); }
    .as-close { position: absolute; top: 10px; right: 10px; z-index: 2; width: 34px; height: 34px; border-radius: 50%; border: 0; background: rgba(0,0,0,.55); color: #fff; font-size: 15px; cursor: pointer; }
    .as-photos { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; flex: 1 1 auto; min-height: 120px; scrollbar-width: none; cursor: pointer; background: var(--s-4); }
    .as-photos::-webkit-scrollbar { display: none; }
    .as-photos img { flex: 0 0 100%; width: 100%; height: 100%; object-fit: cover; scroll-snap-align: start; }
    .as-count { position: absolute; top: 12px; left: 12px; z-index: 2; font-size: .72rem; font-weight: 700; color: #fff; background: rgba(0,0,0,.55); border-radius: 999px; padding: 2px 8px; }
    .as-count:empty { display: none; }
    .as-body { padding: 10px 14px 8px; display: grid; gap: 3px; flex: 0 0 auto; }
    .as-price { font-family: var(--font-display, inherit); font-size: 1.3rem; font-weight: 800; color: var(--tx-green, var(--accent)); }
    .as-title { margin: 0; font-size: .98rem; font-weight: 700; color: var(--tx-1); line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .as-zone { font-size: .76rem; color: var(--tx-mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .as-specs { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 3px; }
    .as-specs span { font-size: .72rem; font-weight: 600; color: var(--tx-2); border: 1px solid rgba(var(--slate-rgb), .3); border-radius: 999px; padding: 2px 8px; }
    .as-acts { display: grid; grid-template-columns: 42px 1fr 42px; gap: 8px; margin-top: 7px; }
    .as-nav { height: 40px; border-radius: 12px; border: 1px solid var(--accent-border); background: transparent; color: var(--accent); font-size: 1.4rem; cursor: pointer; }
    .as-nav:disabled { opacity: .35; }
    .as-open { height: 40px; justify-content: center; }
    body.ad-sheet-on .portal-results { visibility: hidden; }
    .price-pin.sel { background: var(--accent) !important; color: #052e16 !important; transform: scale(1.14); box-shadow: 0 0 0 3px rgba(255,255,255,.85), 0 6px 16px rgba(0,0,0,.4); }
    @media (min-width: 769px) { .ad-sheet { display: none !important; } }`;
  document.head.appendChild(css);

  window.VVSheet = { open, close, mob };
})();
