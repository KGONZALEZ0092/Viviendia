/* Viviendia · Valor aproximado de un solar urbano (método residual, Orden ECO/805/2003, simplificado)
   Valor del suelo ≈ m² edificables × (valor de venta del m² × (1 − beneficio y gastos) − coste de construcción)
   - Edificabilidad: la que tienen las parcelas edificadas de alrededor según el Catastro (ajustable)
   - Referencia: precio medio del suelo urbano vendido (Ministerio de Vivienda, notarios) */
(function () {
  "use strict";
  const VV = () => window.VV || {};
  const RADIUS = 140; // m alrededor de la parcela
  const KEY = "viviendia_suelo_params";
  let seq = 0, cache = null;

  const params = () => { try { return Object.assign({ coste: 1250, benef: 0.2 }, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return { coste: 1250, benef: 0.2 }; } };
  const saveParams = (p) => { try { localStorage.setItem(KEY, JSON.stringify({ coste: p.coste, benef: p.benef })); } catch {} };

  function areaM2(pts, lat) {
    const mLat = 111320, mLng = 111320 * Math.cos((lat * Math.PI) / 180);
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][1] * mLng) * (pts[i][0] * mLat) - (pts[i][1] * mLng) * (pts[j][0] * mLat);
    return Math.abs(a / 2);
  }
  function posList(el) {
    const n = (el?.textContent || "").trim().split(/\s+/).map(Number);
    const pts = [];
    for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]); // lat, lng (EPSG::4326)
    return pts;
  }

  // Edificabilidad de la zona: m² construidos / m² de parcela, en las parcelas edificadas cercanas
  async function neighbourFar(lat, lng, ownRc) {
    const V = VV();
    const dLat = RADIUS / 111320, dLng = RADIUS / (111320 * Math.cos((lat * Math.PI) / 180));
    const bbox = `${(lat - dLat).toFixed(6)},${(lng - dLng).toFixed(6)},${(lat + dLat).toFixed(6)},${(lng + dLng).toFixed(6)}`;
    const [bt, pt] = await Promise.all([
      V.catFetch(`${V.CAT_INSPIRE_BASE}/wfsBU.aspx?service=wfs&version=2.0.0&request=GetFeature&typenames=BU:Building&bbox=${bbox}&srsname=EPSG::4326`, { json: false, timeout: 20000, retries: 1 }),
      V.catFetch(`${V.CAT_INSPIRE_BASE}/wfsCP.aspx?service=wfs&version=2.0.0&request=GetFeature&typenames=CP:CadastralParcel&bbox=${bbox}&srsname=EPSG::4326`, { json: false, timeout: 20000, retries: 1 })
    ]);
    const built = {};
    V.xmlAll(V.parseXml(bt), "Building").forEach((b) => {
      const rc = (V.xmlFirst(b, "localId")?.textContent || "").trim().slice(0, 14);
      const a = parseFloat(V.xmlFirst(V.xmlFirst(b, "officialArea") || b, "value")?.textContent || "");
      if (rc && a > 0) built[rc] = (built[rc] || 0) + a;
    });
    const ratios = [];
    V.xmlAll(V.parseXml(pt), "CadastralParcel").forEach((p) => {
      const rc = (V.xmlFirst(p, "localId")?.textContent || V.xmlFirst(p, "nationalCadastralReference")?.textContent || "").trim().slice(0, 14);
      if (!rc || rc === ownRc || !built[rc]) return;
      let a = parseFloat(V.xmlFirst(p, "areaValue")?.textContent || "");
      if (!(a > 0)) { const pts = posList(V.xmlFirst(p, "posList")); if (pts.length > 2) a = areaM2(pts, lat); }
      if (a > 30) ratios.push(built[rc] / a);
    });
    if (ratios.length < 3) return null;
    ratios.sort((x, y) => x - y);
    const q = (f) => ratios[Math.min(ratios.length - 1, Math.floor(f * (ratios.length - 1)))];
    return { med: q(0.5), p25: q(0.25), p75: q(0.75), n: ratios.length };
  }

  async function officialLand(codes) {
    const V = VV();
    const d = await V.fetchJsonCached(`${V.DATA_BASE}suelo.json`).catch(() => null);
    if (!d || !codes?.prov) return null;
    const t = codes.muni ? d.m?.[codes.muni] : null;
    const byT = t && d.t?.[codes.prov]?.[t];
    const TR = { 1: "menos de 1.000 hab.", 2: "1.000 a 5.000 hab.", 3: "5.000 a 10.000 hab.", 4: "10.000 a 50.000 hab.", 5: "más de 50.000 hab." };
    if (byT) return { v: byT, label: `municipios de ${TR[t]} de la provincia`, periodo: d.periodo };
    if (d.prov?.[codes.prov]) return { v: d.prov[codes.prov], label: "media de la provincia", periodo: d.periodo };
    return null;
  }

  function fmtQ(p) { const m = /^(\d{4})T(\d)$/.exec(p || ""); return m ? `${m[2]}.º trimestre de ${m[1]}` : p || ""; }

  function compute(ctx) {
    const p = params();
    const rep = Math.max(0, ctx.pm2 * (1 - p.benef) - p.coste * 1.15); // €/m² de techo
    const techo = ctx.land * ctx.far;
    return { p, rep, techo, v: techo * rep };
  }
  const r1k = (x) => Math.round(x / 1000) * 1000;

  function update(slot, ctx) {
    const V = VV(), esc = V.esc, eur = V.fmtEur, int = V.fmtInt;
    const { p, rep, techo, v } = compute(ctx);
    slot.querySelector("#slOut").innerHTML = v > 0
      ? `<strong>≈ ${esc(eur(r1k(v)))}</strong> (${esc(eur(r1k(v * 0.8)))} – ${esc(eur(r1k(v * 1.2)))}) · ${esc(int(Math.round(v / ctx.land)))} €/m² de suelo`
      : `<span class="muted">Con estos valores construir no sale rentable: el valor residual del suelo sería 0 €.</span>`;
    slot.querySelector("#slFarTxt").textContent = `${ctx.far.toFixed(2).replace(".", ",")} m²/m²`;
    slot.querySelector("#slCalc").innerHTML = `${esc(int(Math.round(ctx.land)))} m² de parcela × ${esc(ctx.far.toFixed(2).replace(".", ","))} = <b>${esc(int(Math.round(techo)))} m² construibles</b> × ${esc(int(Math.round(rep)))} €/m² (venta ${esc(int(Math.round(ctx.pm2)))} €/m² − ${esc(Math.round(p.benef * 100))} % beneficio y gastos − construcción ${esc(int(Math.round(p.coste * 1.15)))} €/m²)`;
  }

  function render(slot, ctx) {
    const V = VV(), esc = V.esc, eur = V.fmtEur, int = V.fmtInt;
    const p = params(), off = ctx.off, nb = ctx.nb;
    const dec = (x) => x.toFixed(2).replace(".", ",");
    slot.innerHTML = `
      <div class="afeccion-row"><span class="afeccion-label">Valor aproximado del suelo</span><span class="afeccion-val" id="slOut"></span></div>
      <div class="sl-box">
        <label class="sl-row"><span>Edificabilidad <b id="slFarTxt"></b></span>
          <input type="range" id="slFar" min="0.1" max="3" step="0.05" value="${ctx.far}" aria-label="Edificabilidad en m² construibles por m² de suelo"></label>
        <div class="sl-hint">${nb ? `Por defecto, la de las ${esc(int(nb.n))} parcelas edificadas de alrededor (Catastro): mediana ${esc(dec(nb.med))}, la mitad entre ${esc(dec(nb.p25))} y ${esc(dec(nb.p75))}. Si conoces la del planeamiento, ajústala.` : `No se ha podido leer lo construido alrededor: se usa 1 m²/m². Ajústala con la del planeamiento.`}</div>
        <div class="sl-calc" id="slCalc"></div>
        <label class="sl-row sl-cost"><span>Coste de construcción</span><span><input type="number" id="slCoste" min="400" max="4000" step="50" value="${p.coste}"> €/m² <small>(+15 % honorarios y licencias)</small></span></label>
      </div>
      ${off ? `<div class="afeccion-row"><span class="afeccion-label">Precio oficial del suelo urbano</span><span class="afeccion-val">${esc(int(Math.round(off.v)))} €/m² · ${esc(off.label)} · ${esc(fmtQ(off.periodo))} → ${esc(eur(r1k(off.v * ctx.land)))} para esta parcela</span></div>
        <div class="afeccion-row muted">Precio medio de las compraventas de suelo urbano ante notario (Ministerio de Vivienda). Mezcla solares de todo tipo (también industriales y de poca edificabilidad), por eso suele quedar por debajo del cálculo residual de un solar residencial.</div>` : ""}
      <div class="afeccion-row muted">Estimación orientativa por el método residual. El valor real depende del planeamiento de la parcela (edificabilidad, usos, alturas, cesiones) y de su estado; para comprar o vender hace falta una tasación.</div>`;
    update(slot, ctx);
    const far$ = slot.querySelector("#slFar"), cost$ = slot.querySelector("#slCoste");
    far$.addEventListener("input", () => { ctx.far = parseFloat(far$.value); update(slot, ctx); });
    cost$.addEventListener("input", () => { const c = parseFloat(cost$.value); if (c >= 300 && c <= 6000) { const q = params(); q.coste = c; saveParams(q); update(slot, ctx); } });
    window.VVIcons?.apply?.(slot);
  }

  async function run(slot) {
    const V = VV(), st = V.state || {};
    const cat = st.catastro, land = cat?.parcel?.area, pm2 = st.market?.price;
    if (!slot || !cat || !(land > 0) || !pm2) return;
    const rc = String(st.rc || cat.rc || "").slice(0, 14);
    const key = `${rc}|${pm2}`;
    if (cache?.key === key) return render(slot, cache.ctx);
    const my = ++seq;
    slot.innerHTML = `<div class="afeccion-row muted">Calculando el valor del suelo con lo construido alrededor…</div>`;
    const lat = st.market.lat, lng = st.market.lng;
    const [nb, off] = await Promise.all([neighbourFar(lat, lng, rc).catch(() => null), officialLand(await V.zoneCodes(lat, lng).catch(() => null)).catch(() => null)]);
    if (my !== seq || !slot.isConnected) return;
    const ctx = { land, pm2, nb, off, far: nb ? Math.max(0.1, Math.min(3, Math.round(nb.med * 20) / 20)) : 1 };
    cache = { key, ctx };
    render(slot, ctx);
  }

  const css = document.createElement("style");
  css.textContent = `
    .sl-box { margin: 6px 0 8px; padding: 10px 12px; border: 1px dashed var(--accent-border); border-radius: 12px; display: grid; gap: 8px; font-size: .82rem; }
    .sl-row { display: grid; gap: 4px; }
    .sl-row input[type=range] { width: 100%; accent-color: var(--accent); }
    .sl-row b { color: var(--accent-light, var(--accent)); }
    .sl-hint, .sl-calc { color: var(--tx-2, #94a3b8); font-size: .76rem; line-height: 1.4; }
    .sl-cost { grid-template-columns: 1fr auto; align-items: center; }
    .sl-cost input { width: 82px; padding: 4px 6px; border-radius: 8px; border: 1px solid var(--accent-border); background: transparent; color: inherit; font: inherit; }
    .sl-cost small { color: var(--tx-2, #94a3b8); }`;
  document.head.appendChild(css);
  // La ficha inserta el hueco más tarde (tras otras consultas): se busca durante unos segundos
  let kickT = null;
  function kick(tries = 40) {
    clearTimeout(kickT);
    const slot = [...document.querySelectorAll("#sueloSlot")].find((el) => !el.dataset.run);
    if (slot) { slot.dataset.run = "1"; run(slot); }
    if (tries > 0) kickT = setTimeout(() => kick(tries - 1), 150);
  }
  window.VVSuelo = { run, kick };
})();
