// Vista 3D de Viviendia Data
// - Edificios del Catastro levantados con su número de plantas (≈3 m por planta)
// - Relieve del terreno (modelo de elevación abierto de AWS / Mapzen, formato Terrarium)
// - Ortofoto PNOA del IGN
// - Simulador de sol y sombras: posición del sol por fecha y hora, sombras de los edificios
//   y horas de sol estimadas en la cubierta y en la parcela
(() => {
  "use strict";
  const ML_VER = "4.7.1";
  const ML_JS = `https://unpkg.com/maplibre-gl@${ML_VER}/dist/maplibre-gl.js`;
  const ML_CSS = `https://unpkg.com/maplibre-gl@${ML_VER}/dist/maplibre-gl.css`;
  const DEM_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
  const PNOA_TILES = "https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=OI.OrthoimageCoverage&STYLES=&FORMAT=image/jpeg&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}";
  const ESRI_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const FLOOR_H = 3;
  const RADIUS_M = 170;
  const rad = Math.PI / 180;

  const VV = () => window.VV || {};
  const esc = (s) => (VV().esc ? VV().esc(s) : String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = (m) => (VV().showToast ? VV().showToast(m) : null);

  // ---------- Carga perezosa de MapLibre ----------
  let mlPromise = null;
  function loadMapLibre() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (mlPromise) return mlPromise;
    mlPromise = new Promise((resolve, reject) => {
      if (!document.querySelector(`link[href="${ML_CSS}"]`)) {
        const l = document.createElement("link");
        l.rel = "stylesheet"; l.href = ML_CSS;
        document.head.appendChild(l);
      }
      const s = document.createElement("script");
      s.src = ML_JS; s.async = true;
      s.onload = () => (window.maplibregl ? resolve(window.maplibregl) : reject(new Error("MapLibre no cargó")));
      s.onerror = () => { mlPromise = null; reject(new Error("No se pudo descargar el visor 3D")); };
      document.head.appendChild(s);
    });
    return mlPromise;
  }

  // ---------- Geometría ----------
  const mPerLat = 111320;
  const mPerLng = (lat) => 111320 * Math.cos(lat * rad);
  function areaM2(pts) { // pts [[lat,lng]...]
    if (pts.length < 3) return 0;
    const lat0 = pts[0][0], kx = mPerLng(lat0);
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const [y1, x1] = pts[i], [y2, x2] = pts[(i + 1) % pts.length];
      a += (x1 * kx) * (y2 * mPerLat) - (x2 * kx) * (y1 * mPerLat);
    }
    return Math.abs(a / 2);
  }
  const centroid = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  function pointIn(pt, poly) { // [lat,lng]
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if (((yi > pt[0]) !== (yj > pt[0])) && (pt[1] < ((xj - xi) * (pt[0] - yi)) / (yj - yi + 1e-15) + xi)) inside = !inside;
    }
    return inside;
  }
  function hull(points) { // convex hull, points [lat,lng]
    const p = points.map((q) => [q[1], q[0]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return points;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    up.pop(); lo.pop();
    return lo.concat(up).map((q) => [q[1], q[0]]);
  }

  // ---------- Posición del sol (algoritmo de SunCalc, precisión suficiente para sombras) ----------
  function sunPosition(date, lat, lng) {
    const d = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
    const M = rad * (357.5291 + 0.98560028 * d);
    const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L = M + C + rad * 102.9372 + Math.PI;
    const e = rad * 23.4397;
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
    const H = rad * (280.16 + 360.9856235 * d) - (-lng * rad) - ra;
    const phi = lat * rad;
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    const azS = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    return { alt, az: azS + Math.PI }; // az: desde el norte, en sentido horario
  }
  const DIRS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  const dirName = (azDeg) => DIRS[Math.round(((azDeg % 360) + 360) % 360 / 45) % 8];

  // Sombra de un edificio de altura h (m) para el sol dado: envolvente de la planta y su proyección
  function shadowOf(pts, h, sun) {
    if (h <= 0 || sun.alt <= 0.005) return null;
    const len = Math.min(h / Math.tan(sun.alt), 600);
    const lat0 = pts[0][0];
    const dN = -Math.cos(sun.az) * len / mPerLat;
    const dE = -Math.sin(sun.az) * len / mPerLng(lat0);
    return hull(pts.concat(pts.map(([la, lo]) => [la + dN, lo + dE])));
  }

  // ---------- Datos del Catastro ----------
  function parsePosList(el) {
    const v = (el?.textContent || "").trim().split(/\s+/).map(Number).filter(Number.isFinite);
    const pts = [];
    for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
    if (pts.length > 2) {
      const a = pts[0], b = pts[pts.length - 1];
      if (a[0] === b[0] && a[1] === b[1]) pts.pop();
    }
    return pts;
  }
  function parseParts(text) {
    const V = VV();
    if (!text || !V.parseXml) return [];
    const doc = V.parseXml(text);
    return V.xmlAll(doc, "BuildingPart").map((bp) => {
      const pts = parsePosList(V.xmlFirst(bp, "posList"));
      const fl = parseInt(V.xmlFirst(bp, "numberOfFloorsAboveGround")?.textContent || "", 10);
      const id = V.xmlFirst(bp, "localId")?.textContent?.trim() || "";
      return { id, rc: id.slice(0, 14), pts, floors: Number.isFinite(fl) ? fl : null, exact: true };
    }).filter((p) => p.pts.length >= 3 && p.floors !== 0);
  }

  // Edificios de un recuadro en grados: cada edificio puede tener varios polígonos (cuerpos)
  function parseBuildingsAll(text) {
    const V = VV();
    if (!text || /ExceptionReport/i.test(text) && !/Building/.test(text)) return null;
    const doc = V.parseXml(text);
    if (doc.getElementsByTagName("parsererror").length) return null;
    const out = [];
    V.xmlAll(doc, "Building").forEach((bEl) => {
      const id = V.xmlFirst(bEl, "localId")?.textContent?.trim() || "";
      const area = parseFloat(V.xmlFirst(V.xmlFirst(bEl, "officialArea") || bEl, "value")?.textContent || "");
      const polys = V.xmlAll(bEl, "exterior").map((ex) => parsePosList(V.xmlFirst(ex, "posList"))).filter((pts) => pts.length >= 3);
      if (!polys.length) return;
      const fp = polys.reduce((a, pts) => a + areaM2(pts), 0);
      let floors = Number.isFinite(area) && fp > 8 ? Math.round(area / fp) : 1;
      floors = Math.max(1, Math.min(floors, 30));
      polys.forEach((pts, k) => out.push({ id: `${id}_${k}`, rc: id.slice(0, 14), pts, floors, exact: false }));
    });
    return out;
  }

  async function fetchAround(lat, lng, rc14) {
    const V = VV();
    const dLat = RADIUS_M / mPerLat, dLng = RADIUS_M / mPerLng(lat);
    const s = lat - dLat, n = lat + dLat, w = lng - dLng, e = lng + dLng;
    const tile = window.VVPro?._internals?.fetchBuildingsTile || window.VVBuildingsTile;
    const base = `${V.CAT_INSPIRE_BASE}/wfsBU.aspx?service=wfs&version=2.0.0&request=GetFeature`;
    const bbox = `${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)}`;
    const [bRes, pRes, own] = await Promise.allSettled([
      V.catFetch(`${base}&typenames=BU:Building&bbox=${bbox}&srsname=EPSG::4326`, { json: false, timeout: 20000, retries: 1 })
        .then((t) => parseBuildingsAll(t) || Promise.reject(new Error("respuesta no válida")))
        .catch(() => (tile ? tile(s, w, n, e).then((list) => list.filter((b) => b.pts?.length >= 3).map((b) => {
          const fp = areaM2(b.pts);
          let floors = b.area && fp > 8 ? Math.round(b.area / fp) : 1;
          floors = Math.max(1, Math.min(floors, 12));
          return { id: b.rc, rc: (b.rc || "").slice(0, 14), pts: b.pts, floors, exact: false };
        })) : Promise.reject(new Error("sin lector")))),
      V.catFetch(`${base}&typenames=BU:BuildingPart&bbox=${bbox}&srsname=EPSG::4326`, { json: false, timeout: 15000, retries: 0 }),
      rc14 ? V.catFetch(`${base}&STOREDQUERIE_ID=GETBUILDINGPARTBYPARCEL&refcat=${encodeURIComponent(rc14)}&srsname=EPSG::4326`, { json: false, timeout: 15000, retries: 1 }) : Promise.resolve("")
    ]);
    let parts = pRes.status === "fulfilled" ? parseParts(pRes.value) : [];
    const ownParts = own.status === "fulfilled" ? parseParts(own.value) : [];
    let list = [];
    if (parts.length) {
      list = parts;
    } else if (bRes.status === "fulfilled") {
      // Sin partes: plantas estimadas = superficie construida / huella del edificio
      list = bRes.value;
    }
    if (ownParts.length && rc14) list = list.filter((b) => b.rc !== rc14).concat(ownParts);
    if (!list.length && bRes.status === "rejected" && pRes.status === "rejected") throw new Error("El Catastro no responde");
    return list.map((b) => ({ ...b, h: Math.max(1, b.floors || 1) * FLOOR_H, sel: !!rc14 && b.rc === rc14 }));
  }

  // ---------- Interfaz ----------
  const CSS = `
  #v3dOverlay { position: fixed; inset: 0; z-index: 4200; display: flex; flex-direction: column; background: var(--s0, #0b1020); }
  #v3dOverlay[hidden] { display: none; }
  .v3d-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-bottom: 1px solid rgba(148,163,184,.25); background: var(--s1, #111827); }
  .v3d-title { font-weight: 900; font-size: 1rem; color: var(--accent-light, #c084fc); }
  .v3d-sub { font-size: .72rem; color: var(--tx-3, #94a3b8); }
  .v3d-body { position: relative; flex: 1; min-height: 0; }
  #v3dMap { position: absolute; inset: 0; }
  .v3d-status { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); z-index: 3; background: rgba(15,23,42,.86); color: #fff; font-size: .78rem; font-weight: 700; padding: 7px 12px; border-radius: 999px; max-width: 90%; text-align: center; }
  .v3d-status[hidden] { display: none; }
  .v3d-panel { position: absolute; z-index: 3; left: 12px; bottom: 12px; width: 360px; max-width: calc(100% - 24px); background: var(--s1, #111827); color: var(--tx-1, #f8fafc); border: 1px solid rgba(148,163,184,.3); border-radius: 16px; padding: 12px; display: flex; flex-direction: column; gap: 9px; box-shadow: 0 10px 30px rgba(0,0,0,.35); font-size: .8rem; }
  .v3d-panel h4 { margin: 0; font-size: .86rem; font-weight: 900; color: var(--accent-light, #c084fc); display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .v3d-chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .v3d-chips button { font: inherit; font-size: .72rem; font-weight: 700; border-radius: 999px; padding: 4px 9px; cursor: pointer; background: transparent; color: var(--tx-2, #cbd5e1); border: 1px solid rgba(148,163,184,.4); }
  .v3d-chips button.on { background: var(--accent-strong, #9333ea); color: #fff; border-color: transparent; }
  .v3d-row { display: flex; align-items: center; gap: 8px; }
  .v3d-row input[type=range] { flex: 1; accent-color: var(--accent-strong, #9333ea); }
  .v3d-row input[type=date] { font: inherit; font-size: .76rem; padding: 3px 6px; border-radius: 8px; border: 1px solid rgba(148,163,184,.4); background: transparent; color: inherit; }
  .v3d-time { font-weight: 900; font-size: 1rem; min-width: 3.2em; text-align: right; font-variant-numeric: tabular-nums; }
  .v3d-play { font: inherit; width: 34px; height: 34px; border-radius: 50%; cursor: pointer; border: 1px solid rgba(148,163,184,.4); background: transparent; color: inherit; display: inline-flex; align-items: center; justify-content: center; }
  .v3d-read { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .v3d-read div { background: rgba(148,163,184,.12); border-radius: 10px; padding: 6px 8px; }
  .v3d-read span { display: block; font-size: .66rem; color: var(--tx-3, #94a3b8); }
  .v3d-read b { font-size: .84rem; }
  .v3d-toggles { display: flex; flex-wrap: wrap; gap: 10px; font-size: .74rem; color: var(--tx-2, #cbd5e1); }
  .v3d-toggles label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
  .v3d-note { font-size: .66rem; color: var(--tx-3, #94a3b8); line-height: 1.35; }
  .v3d-legend { display: flex; gap: 10px; font-size: .7rem; color: var(--tx-2, #cbd5e1); }
  .v3d-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
  .v3d-min { font: inherit; font-size: .7rem; font-weight: 700; background: transparent; border: 0; color: var(--tx-3, #94a3b8); cursor: pointer; }
  .v3d-panel.min > :not(h4) { display: none; }
  .v3d-panel.min .v3d-more-btn { display: none; }
  .v3d-more-btn { display: none; }
  html[data-theme="light"] #v3dOverlay { background: #f8fafc; }
  html[data-theme="light"] .v3d-head, html[data-theme="light"] .v3d-panel { background: #fff; color: #0f172a; }
  @media (max-width: 700px) {
    .v3d-panel { left: 8px; right: 8px; bottom: 8px; width: auto; max-width: none; padding: 10px; gap: 7px; }
    .v3d-read { grid-template-columns: 1fr 1fr; gap: 4px; }
    .v3d-read div { padding: 4px 7px; }
    .v3d-read b { font-size: .76rem; }
    .v3d-chips { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .v3d-chips button { white-space: nowrap; }
    .v3d-more-btn { display: inline; margin-right: 8px; }
    .v3d-panel:not(.more) .v3d-extra { display: none; }
    .v3d-head { padding: 8px 12px; }
  }`;

  let ui = null, map = null, data = null, ctx = null, playTimer = null;

  // ---------- Árboles (OpenStreetMap) ----------
  const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
  function octagon(c, r) {
    const out = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      out.push([c[0] + (Math.cos(a) * r) / mPerLat, c[1] + (Math.sin(a) * r) / mPerLng(c[0])]);
    }
    return out;
  }
  const numTag = (v) => { const n = parseFloat(String(v || "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };
  function makeTree(lat, lng, tags = {}, row = false) {
    const h = Math.min(Math.max(numTag(tags.height) || (row ? 7 : 8), 2), 35);
    const r = Math.min(Math.max((numTag(tags.diameter_crown) || (row ? 4.5 : 5.5)) / 2, 1), 12);
    const c = [lat, lng];
    // Copa redondeada en tres pisos: estrecha abajo, ancha en el centro y estrecha arriba
    const base = h * 0.32, c1 = base + (h - base) * 0.22, c2 = base + (h - base) * 0.75;
    return { tree: true, c, h, r, base, c1, c2, pts: octagon(c, r), low: octagon(c, r * 0.72), top: octagon(c, r * 0.6), trunk: octagon(c, Math.max(0.25, r * 0.09)) };
  }
  async function fetchTrees(lat, lng) {
    const R = RADIUS_M + 40;
    const q = `[out:json][timeout:20];(node(around:${R},${lat},${lng})[natural=tree];way(around:${R},${lat},${lng})[natural=tree_row];);out geom 600;`;
    let lastErr;
    for (const url of OVERPASS) {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 20000);
        const r = await fetch(`${url}?data=${encodeURIComponent(q)}`, { signal: ctl.signal });
        clearTimeout(t);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        const out = [];
        for (const el of j.elements || []) {
          if (el.type === "node" && Number.isFinite(el.lat)) out.push(makeTree(el.lat, el.lon, el.tags));
          else if (el.type === "way" && el.geometry?.length) {
            // Hilera de árboles: uno cada ~7 m
            const g = el.geometry;
            for (let i = 0; i < g.length - 1; i++) {
              const a = g[i], b = g[i + 1];
              const dist = Math.hypot((b.lat - a.lat) * mPerLat, (b.lon - a.lon) * mPerLng(a.lat));
              const n = Math.max(1, Math.round(dist / 7));
              for (let k = 0; k < n; k++) out.push(makeTree(a.lat + (b.lat - a.lat) * k / n, a.lon + (b.lon - a.lon) * k / n, el.tags, true));
            }
            const z = g[g.length - 1];
            out.push(makeTree(z.lat, z.lon, el.tags, true));
          }
        }
        return out.slice(0, 900);
      } catch (err) { lastErr = err; }
    }
    throw lastErr || new Error("sin respuesta");
  }
  function treesGeoJSON(part) {
    const list = data?.trees || [];
    return {
      type: "FeatureCollection",
      features: list.map((t) => ({
        type: "Feature",
        properties: part === "trunk" ? { h: t.c1 } : part === "top" ? { h: t.h, base: t.c2 } : part === "low" ? { h: t.c1, base: t.base } : { h: t.c2, base: t.c1 },
        geometry: { type: "Polygon", coordinates: [closeRing(part === "trunk" ? t.trunk : part === "top" ? t.top : part === "low" ? t.low : t.pts)] }
      }))
    };
  }
  const treesOn = () => !!(ui && ui.querySelector("#v3dTrees")?.checked);

  function buildUi() {
    if (ui) return ui;
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    const el = document.createElement("div");
    el.id = "v3dOverlay";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Vista 3D");
    el.innerHTML = `
      <div class="v3d-head">
        <div><div class="v3d-title">🧊 Vista 3D · sol y sombras</div><div class="v3d-sub" id="v3dSub"></div></div>
        <button type="button" class="btn-mini-pill" id="v3dClose" aria-label="Cerrar la vista 3D">✕</button>
      </div>
      <div class="v3d-body">
        <div id="v3dMap"></div>
        <div class="v3d-status" id="v3dStatus">Cargando el visor 3D…</div>
        <div class="v3d-panel" id="v3dPanel">
          <h4><span>☀ Sol y sombras</span><span><button type="button" class="v3d-min v3d-more-btn" id="v3dMore">Más</button><button type="button" class="v3d-min" id="v3dMin">Minimizar</button></span></h4>
          <div class="v3d-chips" id="v3dDays">
            <button type="button" data-d="today">Hoy</button>
            <button type="button" data-d="06-21">Verano (21 jun)</button>
            <button type="button" data-d="03-20">Equinoccio</button>
            <button type="button" data-d="12-21">Invierno (21 dic)</button>
          </div>
          <div class="v3d-row"><input type="date" id="v3dDate" aria-label="Fecha" /><span class="v3d-sub" id="v3dDayLen"></span></div>
          <div class="v3d-row">
            <button type="button" class="v3d-play" id="v3dPlay" aria-label="Reproducir el día">▶</button>
            <input type="range" id="v3dHour" min="0" max="1435" step="5" aria-label="Hora del día" />
            <span class="v3d-time" id="v3dTime">12:00</span>
          </div>
          <div class="v3d-read">
            <div><span>Sol</span><b id="v3dSun">—</b></div>
            <div><span>Parcela al sol ahora</span><b id="v3dNow">—</b></div>
            <div><span>Horas de sol en la cubierta</span><b id="v3dRoofH">—</b></div>
            <div><span>Horas de sol en la parcela (suelo)</span><b id="v3dGroundH">—</b></div>
          </div>
          <div class="v3d-legend v3d-extra"><span><i style="background:#a855f7"></i>Parcela seleccionada</span><span><i style="background:#e5e7eb"></i>Otros edificios</span><span><i style="background:#15803d;border-radius:50%"></i>Árboles</span><span><i style="background:#000;border:1px solid rgba(148,163,184,.7)"></i>Sombra</span></div>
          <div class="v3d-toggles v3d-extra">
            <label><input type="checkbox" id="v3dShadows" checked /> Sombras</label>
            <label><input type="checkbox" id="v3dTerrain" checked /> Relieve</label>
            <label><input type="checkbox" id="v3dBuild" checked /> Edificios</label>
            <label><input type="checkbox" id="v3dTrees" checked /> Árboles</label>
          </div>
          <div class="v3d-note v3d-extra" id="v3dNote">Alturas aproximadas: 3 m por planta según el Catastro. Las sombras se calculan sobre terreno plano: son orientativas.</div>
        </div>
      </div>`;
    document.body.appendChild(el);
    ui = el;
    el.querySelector("#v3dClose").addEventListener("click", close);
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    el.querySelector("#v3dMin").addEventListener("click", (e) => {
      const p = el.querySelector("#v3dPanel");
      p.classList.toggle("min");
      e.currentTarget.textContent = p.classList.contains("min") ? "Mostrar" : "Minimizar";
      fitPadding();
    });
    el.querySelector("#v3dMore").addEventListener("click", (e) => {
      const p = el.querySelector("#v3dPanel");
      p.classList.toggle("more");
      e.currentTarget.textContent = p.classList.contains("more") ? "Menos" : "Más";
      fitPadding();
    });
    el.querySelector("#v3dDays").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-d]");
      if (!b) return;
      const y = new Date().getFullYear();
      const v = b.dataset.d === "today" ? isoDate(new Date()) : `${y}-${b.dataset.d}`;
      el.querySelector("#v3dDate").value = v;
      onTimeChange(true);
    });
    el.querySelector("#v3dDate").addEventListener("change", () => onTimeChange(true));
    el.querySelector("#v3dHour").addEventListener("input", () => onTimeChange(false));
    el.querySelector("#v3dPlay").addEventListener("click", togglePlay);
    el.querySelector("#v3dShadows").addEventListener("change", () => updateSun());
    el.querySelector("#v3dTerrain").addEventListener("change", (e) => {
      if (!map) return;
      map.setTerrain(e.target.checked ? { source: "dem", exaggeration: 1 } : null);
    });
    el.querySelector("#v3dTrees").addEventListener("change", (e) => {
      ["v3d-tree-low", "v3d-tree-crown", "v3d-tree-top", "v3d-tree-trunk"].forEach((id) => { if (map?.getLayer(id)) map.setLayoutProperty(id, "visibility", e.target.checked ? "visible" : "none"); });
      if (ctx && data) { ctx.samples = samplesInParcel(); updateSun(); dayStats(); }
    });
    el.querySelector("#v3dBuild").addEventListener("change", (e) => {
      if (map?.getLayer("v3d-build")) map.setLayoutProperty("v3d-build", "visibility", e.target.checked ? "visible" : "none");
    });
    window.VVIcons?.apply?.(el);
    return el;
  }

  const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const $ = (id) => ui.querySelector(`#${id}`);
  function currentDate() {
    const [y, m, d] = ($("v3dDate").value || isoDate(new Date())).split("-").map(Number);
    const mins = parseInt($("v3dHour").value, 10) || 0;
    return new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60);
  }
  const fmtH = (mins) => `${Math.floor(mins / 60)} h${mins % 60 ? ` ${String(Math.round(mins % 60)).padStart(2, "0")} min` : ""}`;

  function setStatus(msg) {
    const s = $("v3dStatus");
    s.hidden = !msg;
    if (msg) s.textContent = msg;
  }

  function markDay() {
    const v = $("v3dDate").value, y = new Date().getFullYear();
    ui.querySelectorAll("#v3dDays button").forEach((b) => {
      const t = b.dataset.d === "today" ? isoDate(new Date()) : `${y}-${b.dataset.d}`;
      b.classList.toggle("on", t === v);
    });
  }

  // ---------- Cálculos de soleamiento ----------
  function shadowPolys(sun, filterFn, minus = 0) {
    if (!data) return [];
    const out = [];
    for (const b of treesOn() ? data.buildings.concat(data.trees || []) : data.buildings) {
      if (filterFn && !filterFn(b)) continue;
      const poly = shadowOf(b.pts, b.h - minus, sun);
      if (poly) out.push({ b, poly });
    }
    return out;
  }
  function samplesInParcel() {
    if (!ctx.parcel?.length) return [];
    const ring = ctx.parcel;
    const lats = ring.map((p) => p[0]), lngs = ring.map((p) => p[1]);
    const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const pts = [];
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
      const p = [s + (n - s) * i / 8, w + (e - w) * j / 8];
      if (pointIn(p, ring) && !data.buildings.some((b) => b.sel && pointIn(p, b.pts))) pts.push(p);
    }
    return pts.length ? pts : [centroid(ring)];
  }

  function analyseAt(date) {
    const sun = sunPosition(date, ctx.lat, ctx.lng);
    if (sun.alt <= 0) return { sun, ground: 0, roof: false };
    // Suelo de la parcela: todos los edificios dan sombra
    const shadows = shadowPolys(sun);
    const samples = ctx.samples;
    let lit = 0;
    for (const p of samples) if (!shadows.some((s) => pointIn(p, s.poly) || pointIn(p, s.b.pts))) lit++;
    // Cubierta del edificio seleccionado: solo cuentan los vecinos más altos que ella
    let roof = null;
    if (ctx.ownTop) {
      const z = ctx.ownTop.h;
      const tall = shadowPolys(sun, (b) => !b.sel && b.h > z, z);
      roof = !tall.some((s) => pointIn(ctx.ownTop.c, s.poly));
    }
    return { sun, ground: samples.length ? lit / samples.length : null, roof };
  }

  function dayStats() {
    const base = currentDate();
    const y = base.getFullYear(), m = base.getMonth(), d = base.getDate();
    let daylight = 0, roofMin = 0, groundMin = 0;
    const step = 10;
    for (let t = 0; t < 1440; t += step) {
      const r = analyseAt(new Date(y, m, d, Math.floor(t / 60), t % 60));
      if (r.sun.alt <= 0) continue;
      daylight += step;
      if (r.roof) roofMin += step;
      if (r.ground != null) groundMin += step * r.ground;
    }
    $("v3dDayLen").textContent = `Luz del día: ${fmtH(daylight)}`;
    $("v3dRoofH").textContent = ctx.ownTop ? fmtH(roofMin) : "Sin edificio";
    $("v3dGroundH").textContent = ctx.parcel?.length ? `${fmtH(Math.round(groundMin))} (media)` : "Sin parcela";
  }

  function updateSun() {
    if (!map || !ctx) return;
    const date = currentDate();
    const r = analyseAt(date);
    const altDeg = r.sun.alt / rad, azDeg = r.sun.az / rad;
    $("v3dTime").textContent = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    if (altDeg <= 0) {
      $("v3dSun").textContent = "Bajo el horizonte (noche)";
      $("v3dNow").textContent = "—";
    } else {
      $("v3dSun").textContent = `${Math.round(altDeg)}° de altura · ${dirName(azDeg)} (${Math.round(azDeg)}°)`;
      const parts = [];
      if (r.ground != null) parts.push(`${Math.round(r.ground * 100)} % del suelo`);
      if (r.roof != null) parts.push(r.roof ? "cubierta al sol" : "cubierta en sombra");
      $("v3dNow").textContent = parts.join(" · ") || "—";
    }
    // Sombras en el mapa
    const showShadows = $("v3dShadows").checked && altDeg > 0;
    const feats = showShadows ? shadowPolys(r.sun).map((s) => ({ type: "Feature", properties: { t: s.b.tree ? 1 : 0 }, geometry: { type: "Polygon", coordinates: [closeRing(s.poly)] } })) : [];
    map.getSource("v3d-shadow")?.setData({ type: "FeatureCollection", features: feats });
    // Luz de la escena alineada con el sol
    try {
      map.setLight({ anchor: "map", position: [1.4, azDeg, Math.max(5, Math.min(89, 90 - Math.max(altDeg, 2)))], intensity: altDeg > 0 ? 0.55 : 0.2, color: "#ffffff" });
    } catch (_) {}
  }

  const closeRing = (pts) => { const r = pts.map(([la, lo]) => [lo, la]); r.push(r[0]); return r; };

  function onTimeChange(dayChanged) {
    markDay();
    updateSun();
    if (dayChanged) dayStats();
  }

  function togglePlay() {
    const b = $("v3dPlay");
    if (playTimer) {
      clearInterval(playTimer); playTimer = null;
      b.innerHTML = "▶"; window.VVIcons?.apply?.(b);
      return;
    }
    b.innerHTML = "⏸"; window.VVIcons?.apply?.(b);
    const h = $("v3dHour");
    playTimer = setInterval(() => {
      let v = (parseInt(h.value, 10) || 0) + 10;
      if (v > 1435) v = 0;
      h.value = v;
      updateSun();
    }, 90);
  }

  // ---------- Mapa ----------
  function buildingsGeoJSON() {
    return {
      type: "FeatureCollection",
      features: (data?.buildings || []).map((b) => ({
        type: "Feature",
        properties: { h: b.h, sel: b.sel ? 1 : 0, floors: b.floors || 1, exact: b.exact ? 1 : 0 },
        geometry: { type: "Polygon", coordinates: [closeRing(b.pts)] }
      }))
    };
  }

  async function initMap(ml) {
    if (map) { map.remove(); map = null; }
    const spain = ctx.lat > 27 && ctx.lat < 44.5 && ctx.lng > -18.5 && ctx.lng < 4.6;
    map = new ml.Map({
      container: "v3dMap",
      center: [ctx.lng, ctx.lat],
      zoom: 17.4,
      pitch: 62,
      bearing: -25,
      maxPitch: 80,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          ortho: { type: "raster", tiles: [spain ? PNOA_TILES : ESRI_TILES], tileSize: 256, maxzoom: 19, attribution: spain ? "© IGN PNOA" : "© Esri" },
          labels: { type: "raster", tiles: ["https://www.ign.es/wmts/ign-base?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=IGNBaseOrto&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png"], tileSize: 256, maxzoom: 19, attribution: "Rótulos © IGN" },
          dem: { type: "raster-dem", tiles: [DEM_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium", attribution: "Relieve © Mapzen/AWS Terrain Tiles" },
          "v3d-shadow": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          "v3d-b": { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Edificios © D.G. del Catastro" },
          "v3d-parcel": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          "v3d-trunk": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          "v3d-top": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          "v3d-low": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          "v3d-crown": { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Árboles © OpenStreetMap" }
        },
        layers: [
          { id: "ortho", type: "raster", source: "ortho" },
          ...(spain ? [{ id: "labels", type: "raster", source: "labels" }] : []),
          { id: "v3d-shadow", type: "fill", source: "v3d-shadow", paint: { "fill-color": "#000000", "fill-opacity": ["case", ["==", ["get", "t"], 1], 0.32, 0.55] } },
          { id: "v3d-parcel", type: "line", source: "v3d-parcel", paint: { "line-color": "#c084fc", "line-width": 3 } },
          { id: "v3d-build", type: "fill-extrusion", source: "v3d-b", paint: {
            "fill-extrusion-color": ["case", ["==", ["get", "sel"], 1], "#a855f7", "#e5e7eb"],
            "fill-extrusion-height": ["get", "h"],
            "fill-extrusion-base": 0,
            "fill-extrusion-opacity": 0.92,
            "fill-extrusion-vertical-gradient": true
          } },
          { id: "v3d-tree-trunk", type: "fill-extrusion", source: "v3d-trunk", paint: { "fill-extrusion-color": "#78350f", "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.95 } },
          { id: "v3d-tree-low", type: "fill-extrusion", source: "v3d-low", paint: { "fill-extrusion-color": "#166534", "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "base"], "fill-extrusion-opacity": 0.9 } },
          { id: "v3d-tree-crown", type: "fill-extrusion", source: "v3d-crown", paint: { "fill-extrusion-color": "#15803d", "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "base"], "fill-extrusion-opacity": 0.9, "fill-extrusion-vertical-gradient": true } },
          { id: "v3d-tree-top", type: "fill-extrusion", source: "v3d-top", paint: { "fill-extrusion-color": "#16a34a", "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "base"], "fill-extrusion-opacity": 0.9, "fill-extrusion-vertical-gradient": true } }
        ],
        terrain: { source: "dem", exaggeration: 1 }
      }
    });
    map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new ml.ScaleControl({ unit: "metric" }), "bottom-right");
    await new Promise((res) => map.once("load", res));
  }

  function fitPadding() {
    if (!map || !ui) return;
    const narrow = window.innerWidth <= 700;
    const ph = ui.querySelector("#v3dPanel").offsetHeight || 0;
    const bottom = narrow ? Math.min(ph + 16, (ui.querySelector("#v3dMap").offsetHeight || 600) * 0.6) : 0;
    const left = narrow ? 0 : Math.min((ui.querySelector("#v3dPanel").offsetWidth || 0) + 24, 420);
    map.easeTo({ padding: { top: 0, right: 0, bottom, left }, duration: 300 });
  }

  function fillData() {
    map.getSource("v3d-b")?.setData(buildingsGeoJSON());
    map.getSource("v3d-crown")?.setData(treesGeoJSON("crown"));
    map.getSource("v3d-trunk")?.setData(treesGeoJSON("trunk"));
    map.getSource("v3d-top")?.setData(treesGeoJSON("top"));
    map.getSource("v3d-low")?.setData(treesGeoJSON("low"));
    map.getSource("v3d-parcel")?.setData({
      type: "FeatureCollection",
      features: ctx.parcel?.length ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [closeRing(ctx.parcel)] } }] : []
    });
    const own = (data?.buildings || []).filter((b) => b.sel);
    ctx.ownTop = own.length ? own.reduce((a, b) => (b.h > a.h ? b : a)) : null;
    if (ctx.ownTop) ctx.ownTop = { h: ctx.ownTop.h, c: centroid(ctx.ownTop.pts), floors: ctx.ownTop.floors };
    ctx.samples = samplesInParcel();
    const n = data?.buildings?.length || 0;
    const exact = (data?.buildings || []).some((b) => b.exact && !b.sel);
    const nt = data?.trees?.length || 0;
    $("v3dNote").textContent = `${n} edificios del Catastro${data?.treesFailed ? " (los árboles no están disponibles ahora)" : nt ? ` y ${nt} árboles de OpenStreetMap (altura y copa estimadas si no constan)` : " (no hay árboles registrados en OpenStreetMap)"}. Alturas aproximadas: 3 m por planta${exact ? "" : " (en los vecinos, plantas estimadas con la superficie construida)"}${ctx.ownTop ? `; el edificio seleccionado tiene ${ctx.ownTop.floors || 1} planta(s) sobre rasante` : ""}. Las sombras se calculan sobre terreno plano: son orientativas.`;
  }

  async function loadBuildings() {
    setStatus("Cargando edificios del Catastro…");
    try {
      const treesP = fetchTrees(ctx.lat, ctx.lng).catch(() => null);
      const buildings = await fetchAround(ctx.lat, ctx.lng, ctx.rc14);
      data = { buildings, trees: [] };
      fillData();
      treesP.then((trees) => {
        if (!data || data.buildings !== buildings || !map) return;
        data.trees = trees || [];
        data.treesFailed = !trees;
        fillData(); updateSun(); dayStats();
      });
      setStatus(buildings.length ? "" : "No hay edificios del Catastro en esta zona");
    } catch (err) {
      data = { buildings: [] };
      fillData();
      setStatus("El Catastro no responde: se muestra solo el relieve. Pulsa aquí para reintentar.");
      $("v3dStatus").onclick = () => { $("v3dStatus").onclick = null; loadBuildings().then(() => { updateSun(); dayStats(); }); };
    }
  }

  async function open(opts = {}) {
    const V = VV();
    const st = V.state || {};
    const ref = st.catastro?.parcel?.ref;
    const center = V.map?.getCenter?.();
    const lat = opts.lat ?? ref?.[0] ?? st.lat ?? center?.lat;
    const lng = opts.lng ?? ref?.[1] ?? st.lng ?? center?.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) { toast("Pincha primero en una parcela o centra el mapa en una zona"); return; }
    const rc = (opts.rc ?? st.rc ?? "").trim();
    const rc14 = rc ? rc.slice(0, 14) : "";
    const parcel = st.catastro && rc14 ? (st.catastro.parcel?.polygons?.[0]?.[0] || null) : null;
    ctx = { lat, lng, rc14, parcel: parcel && parcel.length >= 3 ? parcel.map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lng])) : null };
    buildUi();
    ui.hidden = false;
    document.body.classList.add("v3d-open");
    $("v3dSub").textContent = rc14 ? `Referencia ${rc14}${st.catastro?.address ? ` · ${st.catastro.address}` : ""}` : "Zona del mapa (sin parcela seleccionada)";
    const now = new Date();
    $("v3dDate").value = isoDate(now);
    const mins = now.getHours() * 60 + now.getMinutes();
    $("v3dHour").value = String(mins < 7 * 60 || mins > 21 * 60 ? 12 * 60 : Math.round(mins / 5) * 5);
    markDay();
    setStatus("Cargando el visor 3D…");
    $("v3dClose").focus();
    try {
      const ml = await loadMapLibre();
      await initMap(ml);
    } catch (err) {
      setStatus("No se pudo abrir el visor 3D en este navegador.");
      return;
    }
    fitPadding();
    await loadBuildings();
    updateSun();
    dayStats();
  }

  function close() {
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    if (ui) ui.hidden = true;
    document.body.classList.remove("v3d-open");
    if (map) { map.remove(); map = null; }
  }

  window.VV3D = { open, close, _sunPosition: sunPosition, _shadowOf: shadowOf };

  // Botones que abren la vista
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-open-3d]");
    if (!b) return;
    e.preventDefault();
    open();
  });
})();
