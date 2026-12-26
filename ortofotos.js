// Viviendia Data · Fotos aéreas antiguas (ortofotos históricas del IGN)
// Barra de tiempo con los vuelos disponibles en la zona y modo «Comparar con hoy»
// con una cortina que se arrastra sobre el mapa.
(function () {
  "use strict";
  const WMS = "https://www.ign.es/wms/pnoa-historico";
  const FLIGHTS = [
    { layer: "AMS_1956-1957", year: "1956", name: "Vuelo americano (1956-1957)" },
    { layer: "Interministerial_1973-1986", year: "1973", name: "Vuelo interministerial (1973-1986)" },
    { layer: "Nacional_1981-1986", year: "1981", name: "Vuelo nacional (1981-1986)" },
    { layer: "OLISTAT", year: "1997", name: "OLISTAT (1997-1998)" },
    { layer: "SIGPAC", year: "2000", name: "SIGPAC (1997-2003)" },
  ];
  for (let y = 2004; y <= 2024; y++) FLIGHTS.push({ layer: `PNOA${y}`, year: String(y), name: `PNOA ${y}` });

  let map = null, pane = null, layer = null, panel = null, handle = null;
  let open = false, compare = true, split = 0.5, idx = 0, avail = FLIGHTS.map(() => null), probedAt = null, probeSeq = 0;

  const $ = (s, r = document) => r.querySelector(s);
  const toast = (m) => (window.VV?.showToast || window.showToast || ((x) => console.log(x)))(m);

  function css() {
    if ($("#ortoCss")) return;
    const st = document.createElement("style");
    st.id = "ortoCss";
    st.textContent = `
      #ortoPanel { position: fixed; z-index: 1450; left: 50%; transform: translateX(-50%); bottom: 22px;
        width: min(560px, calc(100vw - 20px)); background: var(--bg-glass, rgba(255,255,255,.96)); backdrop-filter: blur(14px);
        border: 1.5px solid var(--accent-border); border-radius: 16px; padding: 10px 12px 10px;
        box-shadow: 0 12px 30px rgba(0,0,0,.25); color: var(--tx-1); font-size: .8rem; }
      #ortoPanel[hidden] { display: none; }
      body:not(.mode-data) #ortoPanel { display: none; }
      .or-head { display: flex; align-items: center; gap: 8px; }
      .or-title { font-weight: 900; color: var(--accent-light); flex: 1; }
      .or-x { width: 30px; height: 30px; border-radius: 999px; border: 1.5px solid var(--accent-border); background: var(--bg-glass); color: var(--tx-1); cursor: pointer; font-size: 15px; line-height: 1; }
      .or-now { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
      .or-year { font-size: 1.6rem; font-weight: 900; color: var(--accent-light); min-width: 70px; text-align: center; }
      .or-name { flex: 1; font-weight: 700; color: var(--tx-2); line-height: 1.25; }
      .or-step { width: 34px; height: 34px; border-radius: 999px; border: 1.5px solid var(--accent-border); background: transparent; color: var(--tx-1); font-weight: 900; cursor: pointer; }
      .or-step:disabled { opacity: .35; cursor: default; }
      .or-range { width: 100%; margin: 8px 0 2px; accent-color: var(--accent); }
      .or-ticks { display: flex; justify-content: space-between; font-size: .62rem; color: var(--tx-mute); }
      .or-ticks span.off { opacity: .35; text-decoration: line-through; }
      .or-opts { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
      .or-seg { display: inline-flex; border: 1.5px solid var(--accent-border); border-radius: 999px; padding: 2px; }
      .or-seg button { border: 0; background: transparent; color: var(--tx-2); font-weight: 800; font-size: .74rem; padding: 5px 10px; border-radius: 999px; cursor: pointer; }
      .or-seg button.on { background: var(--accent); color: var(--accent-contrast, #fff); }
      .or-note { font-size: .66rem; color: var(--tx-mute); margin-top: 6px; line-height: 1.35; }
      .or-wait { font-size: .7rem; color: var(--tx-mute); }
      #ortoHandle { position: absolute; top: 0; bottom: 0; width: 0; z-index: 650; pointer-events: none; }
      #ortoHandle[hidden] { display: none; }
      #ortoHandle .ln { position: absolute; top: 0; bottom: 0; left: -1.5px; width: 3px; background: #fff; box-shadow: 0 0 8px rgba(0,0,0,.6); }
      #ortoHandle .kb { position: absolute; top: 50%; left: -22px; width: 44px; height: 44px; margin-top: -22px; border-radius: 999px;
        background: #fff; color: #111; border: 2px solid var(--accent); display: grid; place-items: center; font-weight: 900; font-size: 15px;
        cursor: ew-resize; pointer-events: auto; touch-action: none; box-shadow: 0 4px 14px rgba(0,0,0,.4); user-select: none; }
      #ortoHandle .tg { position: absolute; top: 12px; padding: 3px 8px; border-radius: 8px; background: rgba(0,0,0,.65); color: #fff; font-size: .7rem; font-weight: 800; white-space: nowrap; }
      #ortoHandle .tg.l { right: 10px; } #ortoHandle .tg.r { left: 10px; }
      @media (max-width: 768px) {
        #ortoPanel { bottom: calc(env(safe-area-inset-bottom, 0px) + 96px); padding: 8px 10px; }
        .or-year { font-size: 1.3rem; min-width: 56px; }
        body.orto-on #leftPublicBox { display: none !important; }
      }
    `;
    document.head.appendChild(st);
  }

  function ensureMap() {
    map = window.VV?.map || map;
    if (!map || pane) return !!map;
    pane = map.createPane("ortoHist");
    pane.style.zIndex = 260;
    pane.style.pointerEvents = "none";
    handle = document.createElement("div");
    handle.id = "ortoHandle";
    handle.hidden = true;
    handle.innerHTML = `<div class="ln"></div><div class="tg l" id="ortoTagL"></div><div class="tg r">Hoy</div><div class="kb" aria-label="Arrastra para comparar">⟷</div>`;
    map.getContainer().appendChild(handle);
    const kb = handle.querySelector(".kb");
    let drag = false;
    kb.addEventListener("pointerdown", (e) => { drag = true; kb.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); map.dragging.disable(); });
    kb.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const r = map.getContainer().getBoundingClientRect();
      split = Math.min(0.97, Math.max(0.03, (e.clientX - r.left) / r.width));
      clip();
    });
    const end = () => { if (drag) { drag = false; map.dragging.enable(); } };
    kb.addEventListener("pointerup", end);
    kb.addEventListener("pointercancel", end);
    ["move", "zoom", "resize", "zoomend", "moveend"].forEach((ev) => map.on(ev, clip));
    map.on("moveend", () => { if (open) maybeReprobe(); });
    return true;
  }

  function clip() {
    if (!map || !pane) return;
    const size = map.getSize();
    if (!compare || !open) { pane.style.clip = ""; if (handle) handle.hidden = true; return; }
    const x = Math.round(size.x * split);
    const nw = map.containerPointToLayerPoint([0, 0]);
    const se = map.containerPointToLayerPoint(size);
    const cx = map.containerPointToLayerPoint([x, 0]).x;
    pane.style.clip = `rect(${nw.y}px, ${cx}px, ${se.y}px, ${nw.x}px)`;
    handle.hidden = false;
    handle.style.left = x + "px";
  }

  function availList() { return FLIGHTS.map((f, i) => i).filter((i) => avail[i] !== false); }

  function show(i) {
    idx = i;
    const f = FLIGHTS[i];
    if (layer) { map.removeLayer(layer); layer = null; }
    layer = L.tileLayer.wms(WMS, { layers: f.layer, format: "image/jpeg", transparent: false, version: "1.3.0", pane: "ortoHist", maxZoom: 20, attribution: "Ortofotos históricas © IGN / PNOA" });
    layer.addTo(map);
    const tag = $("#ortoTagL");
    if (tag) tag.textContent = f.year;
    render();
    clip();
  }

  function render() {
    if (!panel) return;
    const list = availList();
    const pos = Math.max(0, list.indexOf(idx));
    const f = FLIGHTS[idx];
    $(".or-year", panel).textContent = f.year;
    $(".or-name", panel).textContent = f.name;
    const rg = $(".or-range", panel);
    rg.max = String(Math.max(0, list.length - 1));
    rg.value = String(pos);
    $("#orPrev", panel).disabled = pos <= 0;
    $("#orNext", panel).disabled = pos >= list.length - 1;
    const probing = avail.some((a) => a === null);
    const off = avail.filter((a) => a === false).length;
    $(".or-wait", panel).textContent = probing ? "Comprobando qué vuelos hay en esta zona…" : off ? `${list.length} vuelos con imagen en esta zona` : "";
    $(".or-ticks", panel).innerHTML = ["1956", "1981", "2000", "2012", "2024"].map((y) => {
      const i = FLIGHTS.findIndex((x) => x.year === y);
      return `<span class="${avail[i] === false ? "off" : ""}">${y}</span>`;
    }).join("");
    panel.querySelectorAll(".or-seg button").forEach((b) => b.classList.toggle("on", (b.dataset.m === "cmp") === compare));
  }

  async function probeOne(f, x, y, seq) {
    const h = 600;
    const url = `${WMS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${encodeURIComponent(f.layer)}&STYLES=&FORMAT=image/jpeg&CRS=EPSG:3857&WIDTH=64&HEIGHT=64&BBOX=${x - h},${y - h},${x + h},${y + h}`;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(url, { signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) return true;
      const b = await r.blob();
      // Sin vuelo en la zona, el servicio devuelve una imagen lisa de pocos bytes
      return b.size > 650;
    } catch (_) {
      return true; // ante la duda, se deja elegir
    }
  }

  async function probe() {
    const c = map.getCenter();
    probedAt = c;
    const seq = ++probeSeq;
    avail = FLIGHTS.map(() => null);
    render();
    const p = L.CRS.EPSG3857.project(c);
    let i = 0;
    const work = async () => {
      while (i < FLIGHTS.length) {
        const k = i++;
        const ok = await probeOne(FLIGHTS[k], p.x, p.y, seq);
        if (seq !== probeSeq) return;
        avail[k] = ok;
        render();
      }
    };
    await Promise.all([work(), work(), work(), work(), work(), work()]);
    if (seq !== probeSeq || !open) return;
    if (avail[idx] === false) {
      const list = availList();
      if (list.length) show(list[0]);
    }
    render();
  }

  function maybeReprobe() {
    if (!probedAt) return;
    if (map.distance(probedAt, map.getCenter()) > 2500) probe();
  }

  function build() {
    panel = document.createElement("div");
    panel.id = "ortoPanel";
    panel.hidden = true;
    panel.innerHTML = `
      <div class="or-head"><div class="or-title">⏳ Fotos aéreas antiguas</div><button type="button" class="or-x" id="orClose" aria-label="Cerrar">✕</button></div>
      <div class="or-now">
        <button type="button" class="or-step" id="orPrev" aria-label="Vuelo anterior">‹</button>
        <div class="or-year">1956</div><div class="or-name"></div>
        <button type="button" class="or-step" id="orNext" aria-label="Vuelo siguiente">›</button>
      </div>
      <input type="range" class="or-range" min="0" max="0" step="1" value="0" aria-label="Año del vuelo">
      <div class="or-ticks"></div>
      <div class="or-opts">
        <div class="or-seg"><button type="button" data-m="cmp">⟷ Comparar con hoy</button><button type="button" data-m="full">Pantalla completa</button></div>
        <span class="or-wait"></span>
      </div>
      <div class="or-note">Ortofotos históricas del IGN. No todos los años tienen vuelo en todas las zonas; los que no tienen imagen aquí se saltan.</div>`;
    document.body.appendChild(panel);
    $("#orClose", panel).onclick = close;
    $("#orPrev", panel).onclick = () => { const l = availList(); const p = l.indexOf(idx); if (p > 0) show(l[p - 1]); };
    $("#orNext", panel).onclick = () => { const l = availList(); const p = l.indexOf(idx); if (p < l.length - 1) show(l[p + 1]); };
    $(".or-range", panel).oninput = (e) => { const l = availList(); const k = l[Number(e.target.value)]; if (k != null && k !== idx) show(k); };
    panel.querySelectorAll(".or-seg button").forEach((b) => (b.onclick = () => { compare = b.dataset.m === "cmp"; render(); clip(); }));
    panel.addEventListener("pointerdown", (e) => e.stopPropagation());
    if (window.L?.DomEvent) { L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel); }
  }

  function openPanel() {
    css();
    if (!ensureMap()) return toast("El mapa aún se está cargando");
    if (!document.body.classList.contains("mode-data")) window.VV?.setAppMode?.("data");
    if (!panel) build();
    open = true;
    panel.hidden = false;
    document.body.classList.add("orto-on");
    show(idx);
    if (!probedAt || map.distance(probedAt, map.getCenter()) > 2500) probe();
  }

  function close() {
    open = false;
    if (panel) panel.hidden = true;
    document.body.classList.remove("orto-on");
    if (layer && map) { map.removeLayer(layer); layer = null; }
    clip();
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-orto]");
    if (!b) return;
    e.preventDefault();
    open ? close() : openPanel();
  });
  // Al salir de Viviendia Data se quita la capa
  new MutationObserver(() => { if (open && !document.body.classList.contains("mode-data")) close(); })
    .observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.VVOrto = { open: openPanel, close, flights: FLIGHTS };
})();
