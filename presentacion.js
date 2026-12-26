// Viviendia · Modo presentación de un anuncio
// Pantalla completa con diapositivas para enseñar la vivienda en una tablet durante la visita:
// portada, fotos, características, precio frente a la zona, coste al mes, entorno y contacto.
(function () {
  "use strict";
  const start = () => {
    const VV = window.VV;
    if (!VV) return;
    const { esc, fmtInt } = VV;
    const fmtEur = (n) => (n == null || !Number.isFinite(+n) ? "—" : `${fmtInt(Math.round(n))} €`);
    const fmtDec = (n, d = 1) => (n == null ? "—" : Number(n).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }));
    const $ = (s, r = document) => r.querySelector(s);
    const cache = new Map();

    let el = null, slides = [], idx = 0, item = null, miniMap = null, analysis = null;

    const css = document.createElement("style");
    css.textContent = `
      #prOverlay { position: fixed; inset: 0; z-index: 4300; background: #0b1020; color: #f8fafc; display: flex; flex-direction: column; font-size: 16px; }
      #prOverlay[hidden] { display: none; }
      #prOverlay b, #prOverlay strong { color: inherit; }
      #prOverlay .pr-card b { color: #f8fafc; }
      #prOverlay svg:not(.qr svg) { color: currentColor; stroke: currentColor; }
      #prOverlay .pr-loc svg { color: #86efac; }
      #prOverlay .pr-top .btn-mini-pill { background: rgba(30,41,59,.9); color: #f8fafc; }
      .pr-top-acts { display: flex; gap: 8px; align-items: center; }
      .pr-top .pr-a4 { width: auto !important; padding: 0 12px !important; white-space: nowrap; }
      .pr-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 16px; background: rgba(2,6,23,.6); }
      .pr-top b { font-size: .95rem; } .pr-top span { font-size: .8rem; color: #94a3b8; }
      .pr-top .btn-mini-pill { color: #f8fafc; border-color: rgba(148,163,184,.5); }
      .pr-stage { flex: 1; position: relative; overflow: hidden; }
      .pr-slide { position: absolute; inset: 0; padding: 26px clamp(16px, 5vw, 64px); overflow: auto; opacity: 0; transform: translateX(30px); transition: opacity .35s, transform .35s; pointer-events: none; display: flex; flex-direction: column; justify-content: center; }
      .pr-slide.on { opacity: 1; transform: none; pointer-events: auto; }
      .pr-cover { background-size: cover; background-position: center; justify-content: flex-end; padding-bottom: 40px; }
      .pr-cover::before { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(2,6,23,0) 35%, rgba(2,6,23,.85) 100%); }
      .pr-cover > * { position: relative; }
      .pr-kick { text-transform: uppercase; letter-spacing: .12em; font-size: .78rem; font-weight: 800; color: #86efac; }
      .pr-h1 { font-size: clamp(1.7rem, 4.4vw, 3.2rem); line-height: 1.08; font-weight: 900; margin: 6px 0; }
      .pr-h2 { font-size: clamp(1.3rem, 3vw, 2.1rem); font-weight: 900; margin: 0 0 14px; }
      .pr-loc { color: #cbd5e1; font-size: 1.05rem; }
      .pr-price { font-size: clamp(1.8rem, 4.5vw, 3rem); font-weight: 900; color: #86efac; margin-top: 10px; }
      .pr-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
      .pr-chips span { background: rgba(15,23,42,.7); border: 1px solid rgba(148,163,184,.35); border-radius: 999px; padding: 6px 12px; font-weight: 700; font-size: .92rem; }
      .pr-gal { display: flex; flex-direction: column; gap: 10px; height: 100%; justify-content: center; }
      .pr-gal img.main { width: 100%; max-height: calc(100% - 92px); object-fit: contain; border-radius: 14px; background: #020617; }
      .pr-thumbs { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; }
      .pr-thumbs img { width: 96px; height: 64px; object-fit: cover; border-radius: 8px; opacity: .55; cursor: pointer; flex: 0 0 auto; border: 2px solid transparent; }
      .pr-thumbs img.on { opacity: 1; border-color: #86efac; }
      .pr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
      #prOverlay .pr-card { background: rgba(30,41,59,.75); border: 1px solid rgba(148,163,184,.25); border-radius: 16px; padding: 14px 16px; }
      #prOverlay .pr-card small { display: block; color: #94a3b8; font-size: .8rem; } #prOverlay .pr-card b { display: block; font-size: 1.35rem; margin-top: 2px; } #prOverlay .pr-card em { display: block; font-style: normal; color: #94a3b8; font-size: .8rem; margin-top: 2px; }
      .pr-desc { color: #e2e8f0; line-height: 1.55; margin-top: 14px; max-width: 900px; white-space: pre-line; }
      .pr-gauge { position: relative; height: 16px; border-radius: 999px; background: linear-gradient(90deg, #22c55e, #eab308 55%, #ef4444); margin: 26px 0 8px; }
      .pr-gauge i { position: absolute; top: -8px; width: 4px; height: 32px; border-radius: 2px; background: #fff; box-shadow: 0 0 0 2px #0b1020; }
      .pr-gauge-l { display: flex; justify-content: space-between; font-size: .8rem; color: #94a3b8; }
      .pr-verdict { font-size: 1.25rem; font-weight: 800; margin-top: 14px; }
      .pr-cost { max-width: 620px; }
      .pr-cost div { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid rgba(148,163,184,.2); font-size: 1.05rem; }
      .pr-cost div.tot { font-size: 1.35rem; font-weight: 900; color: #86efac; border-bottom: 0; }
      .pr-two { display: grid; grid-template-columns: 1.1fr 1fr; gap: 18px; align-items: stretch; min-height: 0; }
      @media (max-width: 820px) { .pr-two { grid-template-columns: 1fr; } }
      #prMap { min-height: 300px; border-radius: 16px; overflow: hidden; }
      .pr-risk { display: flex; gap: 10px; align-items: flex-start; padding: 8px 0; border-bottom: 1px solid rgba(148,163,184,.15); }
      .pr-risk i { width: 12px; height: 12px; border-radius: 50%; margin-top: 6px; flex: 0 0 auto; }
      .pr-risk b { display: block; font-size: .95rem; } .pr-risk span { font-size: .85rem; color: #cbd5e1; }
      .pr-contact { display: flex; gap: 28px; align-items: center; flex-wrap: wrap; }
      .pr-contact .qr { background: #fff; border-radius: 16px; padding: 12px; } .pr-contact .qr svg { width: 200px; height: 200px; display: block; }
      .pr-nav { display: flex; align-items: center; justify-content: center; gap: 14px; padding: 10px; background: rgba(2,6,23,.6); }
      .pr-nav button.arrow { width: 46px; height: 46px; border-radius: 50%; border: 1px solid rgba(148,163,184,.45); background: rgba(30,41,59,.8); color: #fff; font-size: 1.3rem; cursor: pointer; }
      .pr-dots { display: flex; gap: 6px; } .pr-dots button { width: 10px; height: 10px; border-radius: 50%; border: 0; background: #475569; cursor: pointer; padding: 0; }
      .pr-dots button.on { background: #86efac; width: 26px; border-radius: 6px; }
      .pr-muted { color: #94a3b8; font-size: .85rem; margin-top: 10px; }
      .pr-open { width: 100%; margin-top: 6px; }
    `;
    document.head.appendChild(css);

    const LEVEL_COL = { ok: "#22c55e", warn: "#eab308", bad: "#ef4444", na: "#64748b" };

    function buildSlides(it) {
      const photos = (it.photos || []).filter(Boolean);
      const f = it.features || {};
      const rent = it.op === "alquilar";
      const priceTxt = VV.formatPrice ? VV.formatPrice(it) : fmtEur(it.price);
      const m2 = it.area ? it.price / it.area : null;
      const loc = it.hideExactAddress ? it.zone || it.city : it.exactAddress || it.zone || it.city;
      const out = [];
      out.push({ key: "cover", cls: "pr-cover", style: photos[0] ? `background-image:url('${esc(photos[0])}')` : "background:#1e293b", html: `
        <div class="pr-kick">${rent ? "En alquiler" : "En venta"} · ${esc(it.type || "")}</div>
        <div class="pr-h1">${esc(it.title || it.type || "Vivienda")}</div>
        <div class="pr-loc">📍 ${esc(loc || "")}</div>
        <div class="pr-price">${esc(priceTxt)}</div>
        <div class="pr-chips">${[it.area ? `${fmtInt(it.area)} m²` : "", it.rooms ? `${it.rooms} hab.` : "", it.baths ? `${it.baths} baños` : "", m2 ? (rent ? `${fmtDec(m2)} €/m²·mes` : `${fmtInt(Math.round(m2))} €/m²`) : ""].filter(Boolean).map((c) => `<span>${esc(c)}</span>`).join("")}</div>` });
      if (photos.length > 1) out.push({ key: "photos", html: `<div class="pr-gal"><img class="main" id="prMain" src="${esc(photos[0])}" alt="Foto 1"><div class="pr-thumbs">${photos.map((p, i) => `<img src="${esc(p)}" data-i="${i}" class="${i ? "" : "on"}" alt="Foto ${i + 1}" loading="lazy">`).join("")}</div></div>` });
      const facts = [
        ["Superficie", it.area ? `${fmtInt(it.area)} m²` : "—"],
        ["Habitaciones", it.rooms ?? "—"], ["Baños", it.baths ?? "—"],
        ["Planta", f.planta || "—"], ["Estado", f.estado || "—"], ["Orientación", f.orientacion || "—"],
        ["Año", f.anio || "—"], ["Certificado energético", f.cee || "—"]
      ].filter(([, v]) => v !== "—" && v !== "" && v != null);
      const desc = String(it.desc || "").trim();
      out.push({ key: "home", html: `
        <div class="pr-h2">La vivienda</div>
        <div class="pr-grid">${facts.map(([l, v]) => `<div class="pr-card"><small>${esc(l)}</small><b>${esc(String(v))}</b></div>`).join("")}</div>
        ${(it.extras || []).length ? `<div class="pr-chips" style="margin-top:14px;">${it.extras.map((x) => `<span>✓ ${esc(x)}</span>`).join("")}</div>` : ""}
        ${desc ? `<div class="pr-desc">${esc(desc.length > 700 ? `${desc.slice(0, 700).replace(/\s+\S*$/, "")}…` : desc)}</div>` : ""}` });
      out.push({ key: "price", html: `<div class="pr-h2">Precio frente a la zona</div><div id="prPrice"><div class="pr-muted">Comparando con los datos de la zona…</div></div>` });
      if (!rent) out.push({ key: "cost", html: `<div class="pr-h2">Coste al mes</div><div id="prCost"><div class="pr-muted">Calculando…</div></div>` });
      out.push({ key: "area", html: `<div class="pr-h2">Entorno y riesgos</div><div class="pr-two"><div id="prMap"></div><div id="prRisks"><div class="pr-muted">Consultando datos oficiales…</div></div></div>` });
      out.push({ key: "contact", html: contactHtml(it) });
      return out;
    }

    // ---------- Cartel A4 para el escaparate de la inmobiliaria ----------
    function a4Html(it) {
      const abs = (u) => { try { return new URL(u, location.href).href; } catch { return u; } };
      const photos = (it.photos || []).map((p) => (typeof p === "string" ? p : p?.url)).filter(Boolean).map(abs);
      const f = it.features || {};
      const rent = it.op === "alquilar";
      const priceTxt = VV.formatPrice ? VV.formatPrice(it) : fmtEur(it.price);
      const m2 = it.area ? it.price / it.area : null;
      const loc = it.hideExactAddress ? it.zone || it.city : it.exactAddress || it.zone || it.city;
      const P = window.VVPro?._p;
      const a = P?.getAgent?.() || {};
      const free = P?.currentPlan?.() === "free";
      const brand = !free && (a.name || a.agency);
      const color = (brand && /^#[0-9a-f]{6}$/i.test(a.color || "") ? a.color : "#15803d");
      const url = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}?anuncio=${encodeURIComponent(it.id)}`;
      const qr = window.VVPro?.qrSvg ? window.VVPro.qrSvg(url, 170) : "";
      const logo = window.VVPro?._p?.VV_LOGO_SVG || "";
      const chips = [it.area ? `${fmtInt(it.area)} m²` : "", it.rooms ? `${it.rooms} ${it.rooms == 1 ? "habitación" : "habitaciones"}` : "", it.baths ? `${it.baths} ${it.baths == 1 ? "baño" : "baños"}` : "", f.planta && /^\s*(\d+|bajo|baja|ático|entresuelo|principal)/i.test(f.planta) ? `Planta ${f.planta}` : "", m2 && !rent ? `${fmtInt(Math.round(m2))} €/m²` : ""].filter(Boolean);
      const desc = String(it.desc || "").replace(/\s+/g, " ").trim();
      const short = desc.length > 300 ? `${desc.slice(0, 300).replace(/\s+\S*$/, "")}…` : desc;
      const cee = String(f.cee || "").trim().toUpperCase().match(/^[A-G]/)?.[0];
      const ceeCol = { A: "#00a651", B: "#4cb848", C: "#bfd730", D: "#fff200", E: "#fdb913", F: "#f37021", G: "#ed1c24" }[cee] || "#94a3b8";
      const head = brand
        ? `${a.logo ? `<img class="lg" src="${esc(a.logo)}" alt="">` : ""}<div><b>${esc(a.agency || a.name)}</b><span>${esc([a.agency && a.name ? a.name : "", a.phone].filter(Boolean).join(" · "))}</span></div>`
        : `<span class="vv">${logo}</span><div><b>Viviendia</b><span>Portal inmobiliario y datos catastrales</span></div>`;
      return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(it.title || "Anuncio")} · Cartel A4</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; background: #e5e7eb; font-family: Inter, Arial, sans-serif; color: #0f172a; }
  .sheet { width: 210mm; height: 297mm; margin: 0 auto; background: #fff; display: flex; flex-direction: column; overflow: hidden; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 6mm; padding: 7mm 10mm; border-bottom: 1.2mm solid ${color}; }
  .brand { display: flex; align-items: center; gap: 4mm; } .brand b { display: block; font: 700 17pt "Space Grotesk", Arial; } .brand span { display: block; font-size: 9.5pt; color: #475569; }
  .brand .lg { max-height: 16mm; max-width: 45mm; object-fit: contain; } .brand .vv svg { width: 14mm; height: 14mm; }
  .op { font: 800 22pt "Space Grotesk", Arial; color: #fff; background: ${color}; padding: 2.5mm 7mm; border-radius: 3mm; text-transform: uppercase; letter-spacing: .5px; }
  .top, .hero, .thumbs, .foot { flex-shrink: 0; } .hero { height: 86mm; background: #cbd5e1; overflow: hidden; } .hero img, .thumbs img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .thumbs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2mm; padding: 2mm 10mm 0; height: 32mm; }
  .thumbs div { background: #cbd5e1; border-radius: 2mm; overflow: hidden; }
  .body { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: 5mm 10mm 0; display: flex; flex-direction: column; gap: 3mm; }
  .type { font-size: 10pt; font-weight: 800; color: ${color}; text-transform: uppercase; letter-spacing: .6px; }
  h1 { margin: 0; font: 700 21pt/1.15 "Space Grotesk", Arial; }
  .loc { font-size: 11pt; color: #475569; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 6mm; margin-top: 1mm; }
  .price { font: 700 34pt "Space Grotesk", Arial; color: ${color}; white-space: nowrap; }
  .cee { display: flex; align-items: center; gap: 2mm; font-size: 9pt; color: #475569; text-align: right; }
  .cee b { display: inline-flex; width: 11mm; height: 11mm; align-items: center; justify-content: center; border-radius: 2mm; background: ${ceeCol}; color: #0f172a; font: 800 18pt Arial; }
  .chips { display: flex; flex-wrap: wrap; gap: 2mm; } .chips span { font-size: 11pt; font-weight: 700; border: .4mm solid #cbd5e1; border-radius: 99mm; padding: 1.2mm 4mm; }
  .chips.ex span { font-weight: 600; font-size: 10pt; border-color: ${color}55; background: ${color}12; }
  .desc { font-size: 10.5pt; line-height: 1.45; color: #1e293b; margin: 1mm 0 0; }
  .foot { display: flex; align-items: center; gap: 6mm; padding: 5mm 10mm 7mm; margin-top: auto; border-top: .3mm solid #e2e8f0; }
  .foot .qr svg { width: 34mm; height: 34mm; display: block; } .foot b { font: 700 14pt "Space Grotesk", Arial; display: block; } .foot p { margin: 1mm 0 0; font-size: 10pt; color: #475569; }
  .ref { margin-left: auto; font-size: 8pt; color: #94a3b8; text-align: right; align-self: flex-end; }
  .print-bar { display: none; }
  @media screen { body { padding: 52px 0 24px; } .sheet { box-shadow: 0 10px 40px rgba(0,0,0,.25); }
    .print-bar { display: flex; position: fixed; top: 0; left: 0; right: 0; z-index: 9; justify-content: center; gap: 10px; padding: 9px; background: #111827; color: #fff; font: 600 13px system-ui, sans-serif; align-items: center; flex-wrap: wrap; }
    .print-bar button { font: inherit; font-weight: 800; background: ${color}; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; cursor: pointer; } }
  @media print { body { padding: 0; background: #fff; } .sheet { box-shadow: none; } }
</style></head><body>
<div class="sheet">
  <div class="top"><div class="brand">${head}</div><div class="op">${rent ? "Se alquila" : "Se vende"}</div></div>
  <div class="hero">${photos[0] ? `<img src="${esc(photos[0])}" alt="">` : ""}</div>
  ${photos.length > 1 ? `<div class="thumbs">${photos.slice(1, 4).map((p) => `<div><img src="${esc(p)}" alt=""></div>`).join("")}</div>` : ""}
  <div class="body">
    <div class="type">${esc(it.type || "Vivienda")}</div>
    <h1>${esc(it.title || it.type || "Vivienda")}</h1>
    ${loc ? `<div class="loc">📍 ${esc(loc)}</div>` : ""}
    <div class="row"><div class="price">${esc(priceTxt)}</div>${cee ? `<div class="cee">Certificado<br>energético <b>${cee}</b></div>` : ""}</div>
    ${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join("")}</div>` : ""}
    ${(it.extras || []).length ? `<div class="chips ex">${it.extras.slice(0, 6).map((x) => `<span>✓ ${esc(x)}</span>`).join("")}</div>` : ""}
    ${short ? `<p class="desc">${esc(short)}</p>` : ""}
  </div>
  <div class="foot">
    ${qr ? `<div class="qr">${qr}</div>` : ""}
    <div><b>Escanea para ver todas las fotos</b><p>Ficha completa, análisis de la zona y contacto${brand && a.phone ? ` · Llámanos: ${esc(a.phone)}` : ""}</p></div>
    <div class="ref">Ref. ${esc(String(it.id).slice(0, 18))}<br>${new Date().toLocaleDateString("es-ES")}</div>
  </div>
</div></body></html>`;
    }
    function printA4(it) {
      const win = window.open("", "_blank");
      const html = a4Html(it);
      if (win && window.VVPro?._p?.printInWindow) { window.VVPro._p.printInWindow(win, html); return; }
      if (win) { win.document.open(); win.document.write(html); win.document.close(); setTimeout(() => { try { win.print(); } catch (_) {} }, 800); return; }
      VV.showToast?.("Tu navegador ha bloqueado la ventana del cartel: permite las ventanas emergentes para imprimirlo");
    }

    function contactHtml(it) {
      const P = window.VVPro?._p;
      const a = P?.getAgent?.() || {};
      const free = P?.currentPlan?.() === "free";
      const brand = !free && (a.name || a.agency);
      const url = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}?anuncio=${encodeURIComponent(it.id)}`;
      const qr = window.VVPro?.qrSvg ? window.VVPro.qrSvg(url, 220) : "";
      return `<div class="pr-h2">¿Te interesa?</div>
        <div class="pr-contact">
          ${qr ? `<div class="qr">${qr}</div>` : ""}
          <div>
            ${brand ? `${a.logo ? `<img src="${esc(a.logo)}" alt="" style="max-height:60px;max-width:220px;display:block;margin-bottom:10px;background:#fff;border-radius:8px;padding:4px;">` : ""}<div class="pr-h1" style="font-size:1.8rem;">${esc(a.agency || a.name)}</div>
              <div class="pr-loc">${esc([a.agency && a.name ? a.name : "", a.phone, a.email].filter(Boolean).join(" · "))}</div>`
              : `<div class="pr-h1" style="font-size:1.8rem;">Viviendia</div><div class="pr-loc">Portal inmobiliario y datos catastrales</div>`}
            <div class="pr-muted" style="font-size:1rem;">Escanea el código para guardar este anuncio en tu móvil, con todas las fotos y el análisis de la zona.</div>
          </div>
        </div>`;
    }

    function fillPrice(r) {
      const box = $("#prPrice", el);
      if (!box) return;
      if (!r?.ok) { box.innerHTML = `<div class="pr-muted">${esc(r?.reason || "Sin datos de precios para esta zona")}</div>`; return; }
      const rent = r.rent;
      const unit = rent ? "€/m²·mes" : "€/m²";
      const fmt = (v) => (rent ? fmtDec(v) : fmtInt(Math.round(v)));
      const pos = Math.max(0, Math.min(100, 50 + r.diff * 125));
      const verdict = { low: "Por debajo de lo habitual en la zona", fair: "En línea con la zona", high: "Algo por encima de la zona", veryhigh: "Claramente por encima de la zona" }[r.level] || "";
      box.innerHTML = `
        <div class="pr-grid">
          <div class="pr-card"><small>Esta vivienda</small><b>${fmt(r.ask)} ${unit}</b></div>
          <div class="pr-card"><small>Referencia</small><b>${fmt(r.ref.v)} ${unit}</b><em>${esc(r.ref.src)}</em></div>
          <div class="pr-card"><small>Diferencia</small><b>${r.diff >= 0 ? "+" : "−"}${fmtDec(Math.abs(r.diff) * 100)} %</b></div>
        </div>
        <div class="pr-gauge"><i style="left:calc(${pos}% - 2px)"></i></div>
        <div class="pr-gauge-l"><span>Más barato</span><span>En la media</span><span>Más caro</span></div>
        <div class="pr-verdict">${esc(verdict)}</div>
        <div class="pr-muted">Estimación orientativa con datos oficiales y anuncios de Viviendia; no es una tasación.</div>`;
    }

    function fillCost(costs, priceRes) {
      const box = $("#prCost", el);
      if (!box || !item) return;
      const hip = window.VVPro?._internals?.calcHipoteca;
      let cfg = {};
      try { cfg = JSON.parse(localStorage.getItem("viviendia_hip_prefs_v1") || "{}") || {}; } catch (_) {}
      const entradaPct = Number(cfg.entrada) || 20, interes = Number(cfg.interes) || 3, anos = Number(cfg.anos) || 30;
      const h = hip ? hip({ price: +item.price, entradaPct, interes, anos }) : null;
      const ibi = costs?.ibi?.ibi ? costs.ibi.ibi / 12 : null;
      const com = Number(item.features?.comunidad) || null;
      const total = (h?.cuota || 0) + (ibi || 0) + (com || 0);
      box.innerHTML = `<div class="pr-cost">
          ${h ? `<div><span>Hipoteca (${entradaPct} % de entrada, ${fmtDec(interes, 2)} %, ${anos} años)</span><b>${fmtEur(h.cuota)}</b></div>` : ""}
          <div><span>IBI ${ibi ? "estimado" : ""}</span><b>${ibi ? fmtEur(ibi) : "—"}</b></div>
          <div><span>Comunidad</span><b>${com ? fmtEur(com) : "No indicada"}</b></div>
          <div class="tot"><span>Total aproximado al mes</span><b>${fmtEur(total)}</b></div>
        </div>
        ${h ? `<div class="pr-muted">Entrada necesaria: ${fmtEur(h.entrada)}, más impuestos y gastos de compra (puedes calcularlos con la calculadora de hipoteca del anuncio).</div>` : ""}
        ${costs?.ite?.text ? `<div class="pr-muted">Inspección técnica del edificio: ${esc(costs.ite.text)}</div>` : ""}`;
    }

    function fillRisks(rows) {
      const box = $("#prRisks", el);
      if (!box) return;
      if (!rows?.length) { box.innerHTML = `<div class="pr-muted">No hay datos de riesgos disponibles ahora mismo.</div>`; return; }
      box.innerHTML = rows.map((r) => `<div class="pr-risk"><i style="background:${LEVEL_COL[r.level] || LEVEL_COL.na}"></i><div><b>${esc(r.label)}</b><span>${esc(r.text || "")}</span></div></div>`).join("") +
        `<div class="pr-muted">Datos oficiales (MITECO, CSN, Agencia Europea de Medio Ambiente, Catastro y urbanismo). Orientativo.</div>`;
    }

    function initMiniMap() {
      const m = $("#prMap", el);
      if (!m || miniMap || !window.L || !item) return;
      miniMap = L.map(m, { zoomControl: true, attributionControl: true }).setView([item.lat, item.lng], 16);
      L.tileLayer.wms("https://www.ign.es/wms-inspire/pnoa-ma?", { layers: "OI.OrthoimageCoverage", format: "image/jpeg", maxZoom: 20, attribution: "© IGN PNOA" }).addTo(miniMap);
      L.tileLayer("https://www.ign.es/wmts/ign-base?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=IGNBaseOrto&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png", { maxNativeZoom: 19, maxZoom: 20 }).addTo(miniMap);
      L.circleMarker([item.lat, item.lng], { radius: 11, color: "#fff", weight: 3, fillColor: "#16a34a", fillOpacity: 1 }).addTo(miniMap);
      L.circle([item.lat, item.lng], { radius: 500, color: "#86efac", weight: 1.5, fillOpacity: 0.05, dashArray: "5 5" }).addTo(miniMap);
    }

    function go(i) {
      idx = Math.max(0, Math.min(slides.length - 1, i));
      el.querySelectorAll(".pr-slide").forEach((s, k) => s.classList.toggle("on", k === idx));
      el.querySelectorAll(".pr-dots button").forEach((d, k) => d.classList.toggle("on", k === idx));
      $("#prCount", el).textContent = `${idx + 1} / ${slides.length}`;
      if (slides[idx].key === "area") setTimeout(() => { initMiniMap(); miniMap?.invalidateSize(); }, 60);
    }

    function onKey(e) {
      if (!el || el.hidden) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(idx + 1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(idx - 1); }
      else if (e.key === "Escape") close();
    }

    function open(it) {
      if (!it) return;
      item = it;
      if (miniMap) { miniMap.remove(); miniMap = null; }
      slides = buildSlides(it);
      if (!el) {
        el = document.createElement("div");
        el.id = "prOverlay";
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-label", "Modo presentación");
        document.body.appendChild(el);
        document.addEventListener("keydown", onKey);
      }
      el.innerHTML = `
        <div class="pr-top"><div><b>${esc(it.title || it.type || "Anuncio")}</b><br><span id="prCount"></span></div>
          <div class="pr-top-acts"><button type="button" class="btn-mini-pill pr-a4" id="prPrintA4" title="Imprime el anuncio en una hoja A4 para el escaparate">🖨️ Cartel A4</button>
          <button type="button" class="btn-mini-pill" id="prClose" aria-label="Salir de la presentación">✕</button></div></div>
        <div class="pr-stage">${slides.map((s) => `<section class="pr-slide ${s.cls || ""}" style="${s.style || ""}">${s.html}</section>`).join("")}</div>
        <div class="pr-nav"><button type="button" class="arrow" id="prPrev" aria-label="Anterior">‹</button><div class="pr-dots">${slides.map((_, k) => `<button type="button" data-k="${k}" aria-label="Diapositiva ${k + 1}"></button>`).join("")}</div><button type="button" class="arrow" id="prNext" aria-label="Siguiente">›</button></div>`;
      el.hidden = false;
      document.body.classList.add("pr-open");
      $("#prClose", el).addEventListener("click", close);
      $("#prPrintA4", el).addEventListener("click", () => printA4(it));
      $("#prPrev", el).addEventListener("click", () => go(idx - 1));
      $("#prNext", el).addEventListener("click", () => go(idx + 1));
      el.querySelectorAll(".pr-dots button").forEach((d) => d.addEventListener("click", () => go(+d.dataset.k)));
      el.querySelectorAll(".pr-thumbs img").forEach((t) => t.addEventListener("click", () => {
        $("#prMain", el).src = t.src;
        el.querySelectorAll(".pr-thumbs img").forEach((x) => x.classList.toggle("on", x === t));
      }));
      // Deslizar con el dedo
      let sx = null;
      const stage = $(".pr-stage", el);
      stage.addEventListener("touchstart", (e) => { if (e.target.closest("#prMap")) return; sx = e.touches[0].clientX; }, { passive: true });
      stage.addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) go(idx + (dx < 0 ? 1 : -1)); });
      window.VVIcons?.apply?.(el);
      go(0);
      try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (_) {}
      // Análisis (con caché por anuncio)
      const run = async () => {
        let a = cache.get(it.id);
        if (!a) {
          a = VV.analyzeListing(it, (part, r) => {
            if (item !== it) return;
            if (part === "price") fillPrice(r);
            if (part === "risks") fillRisks(r);
            if (part === "costs") fillCost(r);
          });
          cache.set(it.id, a);
        }
        const res = await a.catch(() => null);
        if (item !== it) return;
        analysis = res;
        fillPrice(res?.price); fillRisks(res?.risks); fillCost(res?.costs);
      };
      run();
    }

    function close() {
      if (!el) return;
      el.hidden = true;
      document.body.classList.remove("pr-open");
      if (miniMap) { miniMap.remove(); miniMap = null; }
      try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (_) {}
    }

    // Botón en cada anuncio
    document.addEventListener("vv:listing", (ev) => {
      const { item: it, box } = ev.detail || {};
      if (!it || !box) return;
      const anchor = box.querySelector("#btnContactAdvertiser")?.parentElement;
      if (!anchor || box.querySelector(".pr-open")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn-mini-pill pr-open";
      b.textContent = "⛶ Modo presentación (para enseñar en una visita)";
      anchor.insertAdjacentElement("afterend", b);
      b.addEventListener("click", () => open(it));
      window.VVIcons?.apply?.(b);
    });

    window.VVPresent = { open, close, _analysis: () => analysis };
  };
  if (window.VV) start(); else document.addEventListener("vv:ready", start, { once: true });
})();
