/* Viviendia · «Lo que busco»: preferencias del comprador, nota de encaje de cada anuncio
   y mapa de los municipios donde le llega el presupuesto. Todo se guarda en este navegador. */
(function () {
  "use strict";
  const start = () => {
    const VV = window.VV;
    if (!VV) return;
    const { esc, fmtInt, fmtEur, showToast } = VV;
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const ui = () => window.VVPro?._ui;
    const KEY = "viviendia_fit_v1";
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (_) { return null; } };
    const save = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (_) {} };
    const EXTRAS = ["Terraza", "Garaje", "Ascensor", "Piscina", "Trastero", "Aire acondicionado"];
    const ENTORNO = [
      ["flood", "Que no sea zona inundable"],
      ["noise", "Que no sea ruidoso"],
      ["radon", "Bajo riesgo de radón"],
      ["price", "Que no esté caro para su zona"]
    ];

    // ---------- Nota de encaje (0–100 %) con los datos del anuncio ----------
    function score(it, extra) {
      const p = load();
      if (!p || !it) return null;
      const reasons = [];
      let got = 0, max = 0;
      const add = (w, ok, txt, partial) => { max += w; const v = ok === true ? 1 : ok === false ? 0 : partial ?? 0.5; got += w * v; reasons.push({ ok: v >= 0.75 ? "ok" : v > 0.25 ? "mid" : "no", txt }); };
      if (p.op && p.op !== it.op) return { pct: 0, reasons: [{ ok: "no", txt: p.op === "alquilar" ? "Es de venta y buscas alquiler" : "Es de alquiler y buscas comprar" }] };
      const budget = p.op === "alquilar" ? p.rent : p.budget;
      if (budget > 0) {
        const r = it.price / budget;
        add(3, r <= 1 ? true : r <= 1.1 ? null : false, r <= 1 ? `Dentro de tu presupuesto (${fmtEur(budget)})` : r <= 1.1 ? `Un ${Math.round((r - 1) * 100)} % por encima de tu presupuesto` : `Supera tu presupuesto en ${fmtEur(it.price - budget)}`, r <= 1.1 ? 0.5 : 0);
      }
      if (p.area > 0) { const r = (it.area || 0) / p.area; add(2, r >= 1 ? true : r >= 0.9 ? null : false, r >= 1 ? `${fmtInt(it.area)} m² (buscas ${fmtInt(p.area)})` : `${fmtInt(it.area || 0)} m², menos de los ${fmtInt(p.area)} que buscas`); }
      if (p.rooms > 0) add(2, (it.rooms || 0) >= p.rooms, (it.rooms || 0) >= p.rooms ? `${it.rooms} habitaciones` : `Solo ${it.rooms || 0} habitaciones (buscas ${p.rooms})`);
      if (p.baths > 0) add(1, (it.baths || 0) >= p.baths, (it.baths || 0) >= p.baths ? `${it.baths} baños` : `Solo ${it.baths || 0} baños`);
      if (p.types?.length) add(1.5, p.types.includes(it.type), p.types.includes(it.type) ? `Es ${it.type.toLowerCase()}` : `Es ${String(it.type || "").toLowerCase()} (buscas ${p.types.join(" o ").toLowerCase()})`);
      (p.extras || []).forEach((x) => add(1, (it.extras || []).includes(x), (it.extras || []).includes(x) ? `Tiene ${x.toLowerCase()}` : `Sin ${x.toLowerCase()}`));
      if (p.tour) add(0.5, Boolean(it.tourUrl), it.tourUrl ? "Con visita virtual" : "Sin visita virtual");
      // Entorno: solo con el análisis del anuncio (al abrirlo)
      if (extra) {
        const risks = extra.risks || [];
        const lv = (k) => risks.find((r) => r.k === k)?.level;
        if (p.env?.flood && lv("flood") && lv("flood") !== "na") add(1.5, lv("flood") === "ok", lv("flood") === "ok" ? "Fuera de zonas inundables" : "En zona inundable");
        if (p.env?.noise && lv("noise") && lv("noise") !== "na") add(1.5, lv("noise") === "ok" ? true : lv("noise") === "warn" ? null : false, lv("noise") === "ok" ? "Zona sin ruido destacado" : "Zona con ruido");
        if (p.env?.radon && lv("radon") && lv("radon") !== "na") add(1, lv("radon") === "ok" ? true : lv("radon") === "warn" ? null : false, lv("radon") === "ok" ? "Radón bajo" : "Radón medio o alto");
        const pr = extra.price;
        if (p.env?.price && pr?.ok) add(1.5, pr.level === "low" || pr.level === "fair" ? true : pr.level === "high" ? null : false, pr.level === "low" ? "Por debajo del precio de su zona" : pr.level === "fair" ? "En precio para su zona" : "Caro para su zona");
      }
      if (!max) return null;
      return { pct: Math.round((got / max) * 100), reasons };
    }
    const color = (pct) => (pct >= 80 ? "#16a34a" : pct >= 55 ? "#d97706" : "#dc2626");
    function badge(it) {
      const s = score(it);
      return s ? `<span class="fit-badge" style="--fit:${color(s.pct)}">🎯 ${s.pct} % para ti</span>` : "";
    }

    // ---------- Ventana «Lo que busco» ----------
    function open() {
      const U = ui();
      if (!U) return;
      const p = load() || { op: VV.portalState?.op || "comprar", budget: 0, rent: 0, area: 0, rooms: 0, baths: 0, types: [], extras: [], env: { flood: true, noise: true, price: true }, tour: false };
      const types = ["Piso", "Casa o chalet", "Ático"];
      const box = U.openModal(`${U.head("🎯 Lo que busco", "Te marcamos en cada anuncio cuánto encaja contigo")}
        <div class="pro-body"><form class="fit-form" id="fitForm">
          <div class="fit-row"><label><input type="radio" name="op" value="comprar" ${p.op !== "alquilar" ? "checked" : ""}> Comprar</label><label><input type="radio" name="op" value="alquilar" ${p.op === "alquilar" ? "checked" : ""}> Alquilar</label></div>
          <div class="fit-grid">
            <label data-for="comprar">Presupuesto máximo (€)<input class="p-input" type="number" name="budget" min="0" step="5000" value="${p.budget || ""}" placeholder="350000"></label>
            <label data-for="alquilar">Alquiler máximo (€/mes)<input class="p-input" type="number" name="rent" min="0" step="50" value="${p.rent || ""}" placeholder="1200"></label>
            <label>Superficie mínima (m²)<input class="p-input" type="number" name="area" min="0" value="${p.area || ""}" placeholder="80"></label>
            <label>Habitaciones mínimas<input class="p-input" type="number" name="rooms" min="0" max="10" value="${p.rooms || ""}" placeholder="2"></label>
            <label>Baños mínimos<input class="p-input" type="number" name="baths" min="0" max="6" value="${p.baths || ""}" placeholder="1"></label>
          </div>
          <div class="fit-sub">Tipo de vivienda</div>
          <div class="fit-chips">${types.map((t) => `<label><input type="checkbox" name="types" value="${esc(t)}" ${p.types?.includes(t) ? "checked" : ""}> ${esc(t)}</label>`).join("")}</div>
          <div class="fit-sub">Imprescindible</div>
          <div class="fit-chips">${EXTRAS.map((x) => `<label><input type="checkbox" name="extras" value="${esc(x)}" ${p.extras?.includes(x) ? "checked" : ""}> ${esc(x)}</label>`).join("")}<label><input type="checkbox" name="tour" ${p.tour ? "checked" : ""}> Visita virtual</label></div>
          <div class="fit-sub">El entorno (se comprueba al abrir cada anuncio)</div>
          <div class="fit-chips">${ENTORNO.map(([k, l]) => `<label><input type="checkbox" name="env" value="${k}" ${p.env?.[k] ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div>
          <div class="fit-acts">
            <button type="submit" class="pro-btn">Guardar y ordenar los anuncios</button>
            <button type="button" class="pro-btn ghost" id="fitMap">🗺️ ¿Dónde me llega el presupuesto?</button>
            ${load() ? `<button type="button" class="pro-btn ghost" id="fitClear">Borrar mis preferencias</button>` : ""}
          </div>
          <div class="pro-muted">Se guarda solo en este navegador.</div>
        </form></div>`);
      const form = $("#fitForm", box);
      const syncOp = () => { const op = form.op.value; $$("[data-for]", form).forEach((l) => (l.hidden = l.dataset.for !== op)); };
      form.addEventListener("change", syncOp); syncOp();
      const read = () => {
        const fd = new FormData(form);
        const env = {}; fd.getAll("env").forEach((k) => (env[k] = true));
        return { op: fd.get("op"), budget: +fd.get("budget") || 0, rent: +fd.get("rent") || 0, area: +fd.get("area") || 0, rooms: +fd.get("rooms") || 0, baths: +fd.get("baths") || 0, types: fd.getAll("types"), extras: fd.getAll("extras"), tour: fd.get("tour") === "on", env };
      };
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        save(read());
        ["prSort", "prSortM"].forEach((id) => { const el = document.getElementById(id); if (el) el.value = "fit"; });
        if (VV.portalState && VV.portalState.op !== form.op.value) VV.portalState.op = form.op.value;
        U.closeModal();
        VV.showSearch?.(); VV.renderPins?.();
        paintFitBtn();
        showToast("🎯 Anuncios ordenados por lo que buscas");
        window.VVTrack?.("preferencias_guardadas");
      });
      $("#fitMap", box).addEventListener("click", () => { save(read()); U.closeModal(); toggleAffordMap(true); });
      $("#fitClear", box)?.addEventListener("click", () => { localStorage.removeItem(KEY); U.closeModal(); toggleAffordMap(false); VV.renderPins?.(); paintFitBtn(); });
    }
    function paintFitBtn() { const b = document.getElementById("btnPrFit"); if (b) b.classList.toggle("active", Boolean(load())); }

    // ---------- Mapa: dónde te llega el presupuesto ----------
    let affordLayer = null, legend = null;
    async function toggleAffordMap(on) {
      const map = VV.map;
      if (affordLayer) { map.removeLayer(affordLayer); affordLayer = null; legend?.remove(); legend = null; }
      if (!on) return;
      const p = load();
      if (!p) { open(); return; }
      const rent = p.op === "alquilar";
      const budget = rent ? p.rent : p.budget;
      const area = p.area || 80;
      if (!budget) { showToast("Indica tu presupuesto en «Lo que busco»"); open(); return; }
      let geo, alq;
      try {
        geo = await VV.fetchJsonCached(`${VV.DATA_BASE}precios_mapa.json`, 30000);
        if (rent) alq = await VV.fetchJsonCached(`${VV.DATA_BASE}alquiler.json`);
      } catch (_) { showToast("No se han podido cargar los precios"); return; }
      const cost = (f) => {
        if (!rent) return f.properties.v ? f.properties.v * area : null;
        const a = alq?.muni?.[f.properties.c];
        const v = a ? a.vc ?? a.vu : null;
        return v ? v * area : null;
      };
      const col = (c) => (c == null ? null : c <= budget * 0.9 ? "#16a34a" : c <= budget * 1.1 ? "#f59e0b" : "#dc2626");
      const b = map.getBounds().pad(0.6);
      const feats = geo.features.filter((f) => { const c = cost(f); if (c == null) return false; const g = f.geometry.coordinates.flat(3); for (let i = 0; i < g.length; i += 2) if (b.contains([g[i + 1], g[i]])) return true; return false; });
      affordLayer = L.geoJSON({ type: "FeatureCollection", features: feats }, {
        pane: "overlayPane", renderer: L.canvas({ padding: 0.3 }),
        style: (f) => ({ color: "#fff", weight: 0.6, fillColor: col(cost(f)), fillOpacity: 0.42 }),
        onEachFeature: (f, l) => { const c = cost(f); l.bindTooltip(`<b>${esc(f.properties.n)}</b><br>${fmtInt(area)} m² ≈ ${esc(fmtEur(Math.round(c / (rent ? 10 : 1000)) * (rent ? 10 : 1000)))}${rent ? "/mes" : ""}<br><small>${f.properties.k === "o" ? "Valor tasado oficial" : f.properties.k === "e" ? "Estimación" : "Media provincial"}${rent ? " · alquiler de referencia" : ""}</small>`, { sticky: true }); }
      }).addTo(map);
      legend = document.createElement("div");
      legend.className = "fit-legend";
      legend.innerHTML = `<b>¿Dónde te llega? · ${fmtInt(area)} m² con ${esc(fmtEur(budget))}${rent ? "/mes" : ""}</b><span><i style="background:#16a34a"></i>Te llega</span><span><i style="background:#f59e0b"></i>Justo</span><span><i style="background:#dc2626"></i>No llega</span><button type="button" aria-label="Quitar">✕</button>`;
      document.body.appendChild(legend);
      legend.querySelector("button").addEventListener("click", () => toggleAffordMap(false));
      if (!feats.length) showToast("Aleja el mapa para ver más municipios");
    }

    // ---------- En cada anuncio: tarjeta «Encaja contigo» ----------
    document.addEventListener("vv:listing", (ev) => {
      const { item, box } = ev.detail || {};
      if (!item || !box || !load()) return;
      const card = document.createElement("div");
      card.className = "fit-card";
      const paint = (extra) => {
        const s = score(item, extra);
        if (!s) { card.remove(); return; }
        card.innerHTML = `<div class="fit-top"><b>🎯 Encaja contigo</b><span class="fit-pct" style="--fit:${color(s.pct)}">${s.pct} %</span><button type="button" class="fit-edit">Editar lo que busco</button></div>
          <ul>${s.reasons.map((r) => `<li class="${r.ok}">${r.ok === "ok" ? "✓" : r.ok === "mid" ? "~" : "✗"} ${esc(r.txt)}</li>`).join("")}</ul>${extra ? "" : `<small>Comprobando el entorno…</small>`}`;
        card.querySelector(".fit-edit").addEventListener("click", open);
      };
      paint(null);
      const an = box.querySelector(".an-card");
      if (an) an.insertAdjacentElement("beforebegin", card); else box.appendChild(card);
      const parts = {};
      const onPart = (e) => { if (e.detail?.item?.id !== item.id) return; Object.assign(parts, e.detail.parts || {}); if (parts.risks || parts.price) paint(parts); };
      document.addEventListener("vv:analysis", onPart);
      setTimeout(() => { if (!parts.risks && !parts.price) paint({}); }, 15000);
    });

    document.getElementById("btnPrFit")?.addEventListener("click", open);
    paintFitBtn();
    window.VVFit = { score, badge, open, toggleAffordMap };
  };
  if (window.VV) start(); else document.addEventListener("vv:ready", start, { once: true });
})();
