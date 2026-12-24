// Viviendia Data · funciones extra del mapa
// 1) Isócronas: hasta dónde se llega desde la parcela en X minutos a pie, en bici o en coche
//    (servicio abierto Valhalla de la comunidad OpenStreetMap / FOSSGIS)
// 2) Comparables en el mapa: anuncios cercanos con su €/m² frente al valor de la zona
(() => {
  "use strict";
  const ISO_URL = "https://valhalla1.openstreetmap.de/isochrone";
  const MODES = {
    pedestrian: { label: "A pie", times: [5, 10, 15] },
    bicycle: { label: "En bici", times: [10, 15, 20] },
    auto: { label: "En coche", times: [10, 20, 30] }
  };
  const ISO_COLORS = ["#22c55e", "#eab308", "#f97316"];
  const COMP_RADIUS_KM = 2;
  const LS_COMP = "viviendia_comp_on";

  const VV = () => window.VV || {};
  const esc = (s) => VV().esc(s);
  const fmtInt = (n) => VV().fmtInt(n);
  const L = () => window.L;

  // ---------- geometría ----------
  function distKm(a, b) {
    const R = 6371, dLat = (b[0] - a[0]) * Math.PI / 180, dLng = (b[1] - a[1]) * Math.PI / 180;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function inRing(lat, lng, ring) { // ring [[lng,lat]...]
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (((yi > lat) !== (yj > lat)) && (lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi)) inside = !inside;
    }
    return inside;
  }
  function inGeom(lat, lng, g) {
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    return polys.some((p) => inRing(lat, lng, p[0]) && !p.slice(1).some((h) => inRing(lat, lng, h)));
  }
  function ringAreaKm2(ring) {
    const lat0 = ring[0][1] * Math.PI / 180, kx = 111.32 * Math.cos(lat0), ky = 110.57;
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * kx * ring[i + 1][1] * ky - ring[i + 1][0] * kx * ring[i][1] * ky;
    return Math.abs(a / 2);
  }
  const geomArea = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).reduce((a, p) => a + ringAreaKm2(p[0]) - p.slice(1).reduce((h, r) => h + ringAreaKm2(r), 0), 0);
  const median = (arr) => { const s = [...arr].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

  // ---------- estado ----------
  let isoLayer = null, compLayer = null, isoMode = localStorage.getItem("viviendia_iso_mode") || "pedestrian";
  let isoKey = null, isoReq = 0, lastKey = null;
  const point = () => {
    const st = VV().state || {};
    const ref = st.catastro?.parcel?.ref;
    const lat = ref?.[0] ?? st.lat, lng = ref?.[1] ?? st.lng;
    return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
  };
  const inData = () => document.body.classList.contains("mode-data");

  // ---------- bloques de la ficha ----------
  function ensureBlocks() {
    if (document.getElementById("isoBlock")) return true;
    const anchor = document.getElementById("ceeInlineBlock");
    if (!anchor) return false;
    const html = `
      <div class="data-extra-block mp-block" id="isoBlock" hidden>
        <div class="data-extra-heading"><span>⏱ A cuántos minutos</span><span class="mini-pill-tag">Isócronas · OpenStreetMap</span></div>
        <div class="mp-chips" id="isoModes">${Object.entries(MODES).map(([k, m]) => `<button type="button" data-mode="${k}">${m.label}</button>`).join("")}</div>
        <div class="mp-body" id="isoBody"></div>
        <div class="mp-actions"><button type="button" class="cat-link-pill" id="isoToggle">Ver en el mapa</button></div>
      </div>
      <div class="data-extra-block mp-block" id="compBlock" hidden>
        <div class="data-extra-heading"><span>📍 Comparables en el mapa</span><span class="mini-pill-tag">Anuncios a menos de ${COMP_RADIUS_KM} km</span></div>
        <div class="mp-chips" id="compOps"><button type="button" data-op="comprar">Venta</button><button type="button" data-op="alquilar">Alquiler</button></div>
        <div class="mp-body" id="compBody"></div>
        <div class="mp-actions"><label class="mp-check"><input type="checkbox" id="compShow" /> Mostrar en el mapa</label></div>
      </div>`;
    anchor.insertAdjacentHTML("afterend", html);
    const css = document.createElement("style");
    css.textContent = `
      .mp-chips { display: flex; flex-wrap: wrap; gap: 5px; }
      .mp-chips button { font: inherit; font-size: .72rem; font-weight: 700; border-radius: 999px; padding: 4px 10px; cursor: pointer; background: transparent; color: var(--tx-2); border: 1px solid rgba(var(--slate-rgb), .4); }
      .mp-chips button.on { background: var(--accent-strong); color: var(--accent-contrast, #fff); border-color: transparent; }
      .mp-body { display: flex; flex-direction: column; gap: 5px; font-size: .78rem; color: var(--tx-2); margin-top: 6px; }
      .mp-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px dotted rgba(var(--slate-rgb), .3); }
      .mp-row b { color: var(--tx-1); }
      .mp-sw { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
      .mp-note { font-size: .68rem; color: var(--tx-3); }
      .mp-actions { display: flex; gap: 8px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
      .mp-check { display: inline-flex; gap: 5px; align-items: center; font-size: .76rem; cursor: pointer; color: var(--tx-2); }
      .mp-comp { cursor: pointer; }
      .mp-comp:hover b { text-decoration: underline; }
      .mp-diff { font-weight: 800; font-size: .72rem; }
      .mp-diff.lo { color: #16a34a; } .mp-diff.hi { color: #dc2626; } .mp-diff.eq { color: var(--tx-3); }
      .mp-big { font-size: .95rem; font-weight: 900; color: var(--tx-1); }
      .comp-pin { background: transparent; border: 0; }
      .comp-pin span { display: inline-block; white-space: nowrap; transform: translate(-50%, -100%); font: 800 11px/1 Inter, system-ui, sans-serif; padding: 5px 7px; border-radius: 8px; color: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.35); border: 1.5px solid #fff; }
      .comp-pin span.lo { background: #16a34a; } .comp-pin span.hi { background: #dc2626; } .comp-pin span.eq { background: #475569; }`;
    document.head.appendChild(css);

    document.getElementById("isoModes").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mode]");
      if (!b) return;
      isoMode = b.dataset.mode;
      localStorage.setItem("viviendia_iso_mode", isoMode);
      isoKey = null;
      loadIso(true);
    });
    document.getElementById("isoToggle").addEventListener("click", (e) => {
      if (isoLayer && VV().map.hasLayer(isoLayer)) { VV().map.removeLayer(isoLayer); e.currentTarget.textContent = "Ver en el mapa"; }
      else if (isoLayer) { isoLayer.addTo(VV().map); e.currentTarget.textContent = "Quitar del mapa"; VV().map.fitBounds(isoLayer.getBounds(), { padding: [30, 30], maxZoom: 16 }); }
      else loadIso(true);
    });
    document.getElementById("compOps").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-op]");
      if (!b) return;
      compOp = b.dataset.op;
      renderComps();
    });
    document.getElementById("compShow").checked = localStorage.getItem(LS_COMP) === "1";
    document.getElementById("compShow").addEventListener("change", (e) => {
      localStorage.setItem(LS_COMP, e.target.checked ? "1" : "0");
      renderComps(e.target.checked);
    });
    document.getElementById("compBody").addEventListener("click", (e) => {
      const r = e.target.closest("[data-open]");
      if (r) VV().openListing?.(r.dataset.open);
    });
    window.VVIcons?.apply?.(document.getElementById("isoBlock"));
    window.VVIcons?.apply?.(document.getElementById("compBlock"));
    return true;
  }

  // ---------- isócronas ----------
  // La sección «A cuántos minutos» se ha quitado de la ficha (no se entendía): sin isócronas
  const ISO_OFF = true;
  async function loadIso(fit) {
    if (ISO_OFF) return;
    const p = point();
    const block = document.getElementById("isoBlock");
    if (!p || !block) return;
    block.hidden = false;
    document.querySelectorAll("#isoModes button").forEach((b) => b.classList.toggle("on", b.dataset.mode === isoMode));
    const key = `${p[0].toFixed(5)},${p[1].toFixed(5)},${isoMode}`;
    if (key === isoKey) return;
    isoKey = key;
    const req = ++isoReq;
    const body = document.getElementById("isoBody");
    body.innerHTML = `<div class="mp-note">Calculando hasta dónde se llega…</div>`;
    const times = MODES[isoMode].times;
    const q = { locations: [{ lat: p[0], lon: p[1] }], costing: isoMode, contours: times.map((t) => ({ time: t })), polygons: true, denoise: 0.5, generalize: 20 };
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch(`${ISO_URL}?json=${encodeURIComponent(JSON.stringify(q))}`, { signal: ctl.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error(String(res.status));
      const gj = await res.json();
      if (req !== isoReq) return;
      const feats = (gj.features || []).filter((f) => f.geometry && /Polygon/.test(f.geometry.type));
      if (!feats.length) throw new Error("vacío");
      feats.sort((a, b) => (b.properties.contour || 0) - (a.properties.contour || 0));
      const colorOf = (t) => ISO_COLORS[Math.max(0, times.indexOf(Math.round(t)))] || ISO_COLORS[2];
      if (isoLayer) VV().map.removeLayer(isoLayer);
      isoLayer = L().geoJSON({ type: "FeatureCollection", features: feats }, {
        style: (f) => ({ color: colorOf(f.properties.contour), weight: 2, fillColor: colorOf(f.properties.contour), fillOpacity: 0.12, dashArray: "4 3" }),
        interactive: false
      });
      // Solo se dibujan en el mapa cuando el usuario lo pide (botón o modo); al pinchar una parcela, solo las cifras
      const show = fit && inData();
      if (show) isoLayer.addTo(VV().map);
      document.getElementById("isoToggle").textContent = show ? "Quitar del mapa" : "Ver en el mapa";
      const listings = (VV().getAllListings?.() || []).filter((it) => Number.isFinite(it.lat) && Number.isFinite(it.lng));
      body.innerHTML = [...feats].reverse().map((f) => {
        const t = Math.round(f.properties.contour);
        const n = listings.filter((it) => inGeom(it.lat, it.lng, f.geometry)).length;
        return `<div class="mp-row"><span><i class="mp-sw" style="background:${colorOf(t)}"></i><b>${t} min</b> ${esc(MODES[isoMode].label.toLowerCase())}</span><span>${geomArea(f.geometry).toFixed(geomArea(f.geometry) < 10 ? 2 : 1).replace(".", ",")} km² · ${n} anuncio${n === 1 ? "" : "s"}</span></div>`;
      }).join("") + `<div class="mp-note">Zona a la que se llega por calles y caminos reales (OpenStreetMap). En coche no tiene en cuenta el tráfico.</div>`;
      if (fit && inData()) VV().map.fitBounds(isoLayer.getBounds(), { padding: [30, 30], maxZoom: 16 });
    } catch (err) {
      if (req !== isoReq) return;
      isoKey = null;
      body.innerHTML = `<div class="mp-note">El servicio de isócronas no responde ahora mismo.</div><button type="button" class="cat-link-pill" id="isoRetry">Reintentar</button>`;
      document.getElementById("isoRetry")?.addEventListener("click", () => loadIso(true));
    }
  }

  // ---------- comparables ----------
  let compOp = "comprar";
  function renderComps(fit) {
    const p = point();
    const block = document.getElementById("compBlock");
    if (!block) return;
    if (!p) { block.hidden = true; return; }
    block.hidden = false;
    document.querySelectorAll("#compOps button").forEach((b) => b.classList.toggle("on", b.dataset.op === compOp));
    const st = VV().state || {};
    const rent = compOp === "alquilar";
    const ref = rent ? (st.rentEst && st.rentEst.rate) || null : st.market?.price || null;
    const unit = rent ? "€/m²/mes" : "€/m²";
    const fmtM2 = (v) => (rent ? v.toFixed(1).replace(".", ",") : fmtInt(Math.round(v)));
    const list = (VV().getAllListings?.() || [])
      .filter((it) => !/terreno|solar|parcela|garaje|parking|trastero|local|nave|oficina/i.test(`${it.type || ""}`))
      .filter((it) => it.op === compOp && Number.isFinite(it.lat) && Number.isFinite(it.lng) && it.price > 0 && it.area > 0)
      .map((it) => ({ it, d: distKm(p, [it.lat, it.lng]), m2: it.price / it.area }))
      .filter((x) => x.d <= COMP_RADIUS_KM)
      .sort((a, b) => a.d - b.d)
      .slice(0, 40);
    const med = median(list.map((x) => x.m2));
    const base = ref || med;
    const cls = (v) => { const r = base ? v / base - 1 : 0; return r < -0.05 ? "lo" : r > 0.05 ? "hi" : "eq"; };
    const pct = (v) => { if (!base) return ""; const r = Math.round((v / base - 1) * 100); return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r)} %`; };
    const body = document.getElementById("compBody");
    if (!list.length) {
      body.innerHTML = `<div class="mp-note">No hay anuncios ${rent ? "de alquiler" : "en venta"} a menos de ${COMP_RADIUS_KM} km.</div>`;
    } else {
      const sup = st.catastro && st.valSup > 0 ? st.valSup : null;
      const est = sup && med ? med * sup : null;
      body.innerHTML = `
        <div class="mp-row"><span>${list.length} anuncio${list.length === 1 ? "" : "s"} · mediana</span><span class="mp-big">${fmtM2(med)} ${unit}</span></div>
        ${ref ? `<div class="mp-row"><span>Frente al valor de la zona (${fmtM2(ref)} ${unit})</span><span class="mp-diff ${cls(med)}">${pct(med)}</span></div>` : ""}
        ${est ? `<div class="mp-row"><span>Valor con comparables (${fmtInt(Math.round(sup))} m²)</span><span class="mp-big">≈ ${fmtInt(Math.round(est / (rent ? 10 : 1000)) * (rent ? 10 : 1000))} ${rent ? "€/mes" : "€"}</span></div>` : ""}
        ${list.slice(0, 5).map((x) => `<div class="mp-row mp-comp" data-open="${esc(x.it.id)}"><span><b>${esc(x.it.title || x.it.type || "Anuncio")}</b><br/><span class="mp-note">${x.d < 1 ? `${Math.round(x.d * 1000)} m` : `${x.d.toFixed(1).replace(".", ",")} km`} · ${fmtInt(x.it.area)} m²</span></span><span>${fmtM2(x.m2)} ${unit} <span class="mp-diff ${cls(x.m2)}">${pct(x.m2)}</span></span></div>`).join("")}
        <div class="mp-note">${ref ? "Verde: más barato que el valor de la zona; rojo: más caro." : "Sin valor oficial de la zona: se compara con la mediana de los anuncios."} Estimación orientativa, no es una tasación.</div>`;
    }
    // Marcadores
    if (compLayer) { VV().map.removeLayer(compLayer); compLayer = null; }
    const show = document.getElementById("compShow")?.checked;
    if (show && list.length && inData()) {
      compLayer = L().layerGroup(list.map((x) => L().marker([x.it.lat, x.it.lng], {
        icon: L().divIcon({ className: "comp-pin", html: `<span class="${cls(x.m2)}">${fmtM2(x.m2)} ${rent ? "€/m²·mes" : "€/m²"}${base ? ` · ${pct(x.m2)}` : ""}</span>`, iconSize: [0, 0] }),
        title: x.it.title || "",
        zIndexOffset: 500
      }).on("click", () => VV().openListing?.(x.it.id))));
      compLayer.addTo(VV().map);
      if (fit) VV().map.fitBounds(L().latLngBounds(list.map((x) => [x.it.lat, x.it.lng]).concat([p])), { padding: [40, 40], maxZoom: 16 });
    }
  }

  // ---------- ciclo de vida ----------
  function refresh() {
    if (!ensureBlocks()) return;
    const p = point();
    const st = VV().state || {};
    const key = p && st.catastro ? `${p[0].toFixed(5)},${p[1].toFixed(5)}` : null;
    if (!key) {
      document.getElementById("isoBlock").hidden = true;
      document.getElementById("compBlock").hidden = true;
      if (isoLayer) { VV().map.removeLayer(isoLayer); isoLayer = null; }
      if (compLayer) { VV().map.removeLayer(compLayer); compLayer = null; }
      isoKey = null; lastKey = null;
      return;
    }
    if (key !== lastKey) { lastKey = key; loadIso(false); }
    renderComps(false);
  }
  let t = null;
  const schedule = () => { clearTimeout(t); t = setTimeout(refresh, 250); };
  window.addEventListener("vv:parcel", schedule);
  // El valor de la zona llega después: se recalculan los comparables cuando cambia
  setInterval(() => {
    const st = VV().state || {};
    const sig = `${st.market?.price || ""}|${st.rentEst?.rate || ""}|${st.valSup || ""}`;
    if (sig !== window.__mpSig) { window.__mpSig = sig; if (lastKey) renderComps(false); }
  }, 1500);
  // Al salir de Data se quitan las capas; al volver, se ponen otra vez
  new MutationObserver(() => {
    const m = VV().map;
    if (!m) return;
    if (inData()) {
      if (isoLayer && !m.hasLayer(isoLayer) && document.getElementById("isoToggle")?.textContent === "Quitar del mapa") isoLayer.addTo(m);
      if (lastKey) renderComps(false);
    } else {
      if (isoLayer && m.hasLayer(isoLayer)) m.removeLayer(isoLayer);
      if (compLayer) { m.removeLayer(compLayer); compLayer = null; }
    }
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.VVMapaPlus = { refresh, loadIso, renderComps };
})();
