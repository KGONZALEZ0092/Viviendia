/* Viviendia · Informe de mercado mensual de una zona, con la marca del agente.
   Usa los datos públicos de data/ (Ministerio de Vivienda, INE, Hacienda) y la actividad de Viviendia. */
(function () {
  "use strict";
  const start = () => {
    const VV = window.VV;
    const P = () => window.VVPro?._p;
    if (!VV) return;
    const { esc, fmtInt, fmtEur, showToast } = VV;
    const $ = (s, r = document) => r.querySelector(s);
    const D = (f) => VV.fetchJsonCached(`${VV.DATA_BASE}${f}`, 30000);
    const dec = (v, n = 1) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ",");
    const pct = (v) => `${v > 0 ? "+" : ""}${dec(v)} %`;
    const median = (a) => { const v = a.filter(Number.isFinite).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
    const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

    function annual(series, y0, q0) {
      const out = {};
      series.forEach((v, i) => { if (!v) return; const q = q0 - 1 + i; const y = y0 + Math.floor(q / 4); (out[y] = out[y] || []).push(v); });
      const ys = Object.keys(out).map(Number); const last = Math.max(...ys);
      const r = {}; ys.forEach((y) => { if (out[y].length >= 2 || y === last) r[y] = out[y].reduce((a, b) => a + b, 0) / out[y].length; });
      return r;
    }
    function chartSvg(years, color) {
      const ys = Object.keys(years).map(Number).sort((a, b) => a - b).slice(-16);
      if (ys.length < 3) return "";
      const vals = ys.map((y) => years[y]); const lo = Math.min(...vals), hi = Math.max(...vals);
      const W = 640, H = 190, Pd = 36;
      const x = (i) => Pd + (i * (W - 2 * Pd)) / (ys.length - 1);
      const y = (v) => H - Pd - ((v - lo) / (hi - lo || 1)) * (H - 2 * Pd);
      const pts = vals.map((v, i) => `${x(i).toFixed(0)},${y(v).toFixed(0)}`).join(" ");
      return `<svg viewBox="0 0 ${W} ${H}" class="ch"><text x="${W - Pd}" y="14" text-anchor="end">${esc(fmtEur(Math.round(hi)))}/m²</text><text x="${W - Pd}" y="${H - Pd + 4}" text-anchor="end">${esc(fmtEur(Math.round(lo)))}/m²</text>
        <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
        ${ys.map((yy, i) => (i % 3 === 0 || i === ys.length - 1 ? `<text x="${x(i).toFixed(0)}" y="${H - 8}" text-anchor="middle">${yy}</text>` : "")).join("")}</svg>`;
    }
    function centroid(g) {
      const polys = g.type === "MultiPolygon" ? g.coordinates : [g.coordinates];
      let best = polys[0][0], area = -1;
      polys.forEach((p) => { const r = p[0]; let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; if (Math.abs(a) > area) { area = Math.abs(a); best = r; } });
      const xs = best.map((c) => c[0]), ys2 = best.map((c) => c[1]);
      return [(Math.min(...ys2) + Math.max(...ys2)) / 2, (Math.min(...xs) + Math.max(...xs)) / 2];
    }

    async function gather(code) {
      const [mapa, hist, alq, renta, ibi, precios] = await Promise.all([D("precios_mapa.json"), D("precios_hist.json"), D("alquiler.json"), D("renta.json"), D("ibi.json"), D("precios.json")]);
      const f = mapa.features.find((x) => x.properties.c === code);
      if (!f) throw new Error("Municipio sin datos");
      const prov = code.slice(0, 2);
      const provName = precios.prov?.[prov]?.[2] || alq.prov?.[prov]?.n || "";
      const own = hist.muni?.[code];
      const ser = own ? own[1] : hist.prov?.[prov];
      const y0 = own ? +own[0].slice(0, 4) : +hist.desde.slice(0, 4), q0 = own ? +own[0].slice(-1) : +hist.desde.slice(-1);
      const years = ser ? annual(ser, y0, q0) : {};
      const provYears = hist.prov?.[prov] ? annual(hist.prov[prov], +hist.desde.slice(0, 4), +hist.desde.slice(-1)) : {};
      const last = Math.max(...Object.keys(years).map(Number));
      const ch = (yrs, n) => { const l = Math.max(...Object.keys(yrs).map(Number)); return yrs[l] && yrs[l - n] ? (yrs[l] / yrs[l - n] - 1) * 100 : null; };
      const [lat, lng] = centroid(f.geometry);
      // Municipios cercanos con dato propio
      const near = mapa.features.filter((x) => x.properties.c !== code && ["o", "e"].includes(x.properties.k)).map((x) => { const [a, b] = centroid(x.geometry); return { p: x.properties, d: (a - lat) ** 2 + ((b - lng) * Math.cos((lat * Math.PI) / 180)) ** 2 }; })
        .sort((a, b) => a.d - b.d).slice(0, 6).map(({ p }) => ({ name: p.n, v: p.v, k: p.k, rent: alq.muni?.[p.c]?.vc || null }));
      // Actividad en Viviendia dentro del municipio
      const inMuni = (VV.getAllListings() || []).filter((it) => it.lat && VV.pointInGeometry(f.geometry, it.lng, it.lat));
      const sale = inMuni.filter((it) => it.op === "comprar" && +it.price > 0);
      const rent = inMuni.filter((it) => it.op === "alquilar" && +it.price > 0);
      const m2 = median(sale.filter((it) => +it.area > 0).map((it) => +it.price / +it.area));
      let cuts = null;
      const ids = sale.filter((it) => VV.sb && /^[0-9a-f-]{36}$/i.test(it.id)).map((it) => it.id);
      if (ids.length) {
        const { data } = await Promise.resolve(VV.sb.from("listing_price_history").select("listing_id, price, changed_at").in("listing_id", ids).order("changed_at")).catch(() => ({ data: null }));
        if (data) { const by = {}; data.forEach((r) => (by[r.listing_id] = by[r.listing_id] || []).push(+r.price)); const c = Object.values(by).filter((a) => a.length > 1 && a[a.length - 1] < a[0]); cuts = { n: c.length, of: ids.length, med: median(c.map((a) => (a[a.length - 1] / a[0] - 1) * 100)) }; }
      }
      return {
        code, name: f.properties.n, provName, v: f.properties.v, k: f.properties.k, own: !!own, years, last,
        c1: ch(years, 1), c5: ch(years, 5), c10: ch(years, 10), p1: ch(provYears, 1),
        alq: alq.muni?.[code] || null, renta: renta.muni?.[code] || null, ibi: ibi.m?.[code] || null, nac: renta.nac,
        periodo: precios.periodo, near, lat, lng,
        act: { sale: sale.length, rent: rent.length, m2, gap: m2 && f.properties.v ? (m2 / f.properties.v - 1) * 100 : null, cuts, demo: inMuni.length > 0 && inMuni.every((it) => it.demo) }
      };
    }

    function commentary(d) {
      const t = [];
      if (d.c1 != null) t.push(`El valor de la vivienda en ${d.own ? d.name : `la provincia de ${d.provName}`} ha ${d.c1 >= 0 ? "subido" : "bajado"} un ${dec(Math.abs(d.c1))} % en el último año${d.c5 != null ? ` y un ${dec(Math.abs(d.c5))} % en cinco años` : ""}.`);
      t.push(`El metro cuadrado se sitúa en ${d.k === "o" ? "" : "unos "}${fmtEur(d.v)}${d.k === "o" ? " (valor tasado medio)" : ", según la estimación a partir del alquiler oficial"}.`);
      if (d.alq?.vc) { const y = (d.alq.vc * 12) / d.v * 100; t.push(`El alquiler de pisos ronda los ${dec(d.alq.vc)} €/m² al mes, lo que da una rentabilidad bruta del ${dec(y)} %${y >= 5 ? ", atractiva para inversores" : y < 3.5 ? ", baja: es una zona más de compra para vivir que de inversión" : ""}.`); }
      if (d.renta && d.nac?.h) { const r = (d.renta[0] / d.nac.h - 1) * 100; t.push(`La renta media por hogar es de ${fmtEur(d.renta[0])}, un ${dec(Math.abs(r), 0)} % ${r >= 0 ? "por encima" : "por debajo"} de la media de España.`); }
      if (d.act.gap != null && !d.act.demo) t.push(`En Viviendia, los anuncios en venta piden de mediana ${fmtEur(Math.round(d.act.m2))}/m², un ${dec(Math.abs(d.act.gap))} % ${d.act.gap >= 0 ? "por encima" : "por debajo"} del valor de referencia: ${d.act.gap > 15 ? "hay margen de negociación" : d.act.gap < 0 ? "los precios de salida están ajustados" : "precios de salida en línea con el mercado"}.`);
      return t;
    }

    function buildHtml(d, opt) {
      const p = P(); const ag = p?.getAgent?.() || {};
      const branded = opt.brand && p?.currentPlan?.() !== "free" && (ag.name || ag.agency);
      const color = branded && /^#[0-9a-f]{6}$/i.test(ag.color) ? ag.color : p?.VV_GREEN || "#15803d";
      const month = new Date().toLocaleDateString("es-ES", { month: "long", year: "numeric" });
      const kp = [[`${d.k === "o" ? "" : "≈ "}${fmtEur(d.v)}/m²`, "Precio de la vivienda"], d.c1 != null ? [pct(d.c1), `Variación anual${d.own ? "" : " (provincia)"}`] : null,
        d.alq?.vc ? [`${dec(d.alq.vc)} €/m²`, "Alquiler al mes (pisos)"] : null, d.alq?.vc ? [`${dec((d.alq.vc * 12 * 100) / d.v)} %`, "Rentabilidad bruta"] : null].filter(Boolean);
      const sec = (k, html) => (opt.sec[k] ? html : "");
      const site = (p?.VV_SITE || location.origin + location.pathname.replace(/[^/]*$/, ""));
      return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Informe de mercado · ${esc(d.name)} · ${esc(month)}</title><style>
        @page { size: A4; margin: 14mm; } * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        body { margin: 0; font: 12.5px/1.5 Arial, Helvetica, sans-serif; color: #0f172a; background: #e5e7eb; }
        .pg { max-width: 190mm; margin: 10px auto; background: #fff; padding: 12mm; }
        .hd { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${color}; padding-bottom: 8px; }
        .hd b { color: ${color}; font-size: 20px; } .hd img { max-height: 46px; max-width: 160px; } .hd .ct { text-align: right; color: #475569; font-size: 11px; }
        .vvb { display: flex; align-items: center; gap: 6px; } .vvb span { font-weight: 900; color: ${color}; font-size: 20px; }
        h1 { font-size: 24px; margin: 14px 0 2px; } .sub { color: #475569; margin: 0 0 12px; }
        .kp { display: grid; grid-template-columns: repeat(${kp.length}, 1fr); gap: 8px; margin: 10px 0 14px; }
        .kp div { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; } .kp b { display: block; font-size: 18px; color: ${color}; } .kp small { color: #475569; }
        h2 { font-size: 15px; margin: 16px 0 6px; color: ${color}; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; }
        p { margin: 0 0 6px; } table { width: 100%; border-collapse: collapse; } td, th { padding: 5px 6px; border-bottom: 1px solid #e2e8f0; text-align: left; } td.n, th.n { text-align: right; }
        .ch { width: 100%; height: auto; } .ch text { font-size: 11px; fill: #64748b; }
        .ft { margin-top: 16px; color: #64748b; font-size: 10px; border-top: 1px solid #e2e8f0; padding-top: 6px; }
        .print-bar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px; text-align: center; z-index: 2; } .print-bar button { margin-left: 10px; }
        @media print { body { background: #fff; } .pg { margin: 0; padding: 0; max-width: none; } .print-bar { display: none; } }
      </style></head><body><div class="pg">
        <div class="hd">${branded ? `<div>${ag.logo ? `<img src="${esc(ag.logo)}" alt="">` : `<b>${esc(ag.agency || ag.name)}</b>`}</div><div class="ct">${esc([ag.agency && ag.name ? ag.name : "", ag.phone, ag.email, ag.web].filter(Boolean).join(" · "))}</div>`
          : `<div class="vvb">${p?.VV_LOGO_SVG || ""}<span>Viviendia</span></div><div class="ct">Portal inmobiliario y datos catastrales<br>${esc(site.replace(/^https?:\/\//, ""))}</div>`}</div>
        <h1>Informe de mercado: ${esc(d.name)}</h1><p class="sub">${esc(d.provName)} · ${esc(month)}${opt.client ? ` · Preparado para ${esc(opt.client)}` : ""}</p>
        <div class="kp">${kp.map(([v, l]) => `<div><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join("")}</div>
        ${sec("resumen", `<h2>Resumen</h2>${commentary(d).map((t) => `<p>${esc(t)}</p>`).join("")}`)}
        ${sec("evolucion", Object.keys(d.years).length >= 3 ? `<h2>Evolución del precio${d.own ? "" : ` (provincia de ${esc(d.provName)})`}</h2>${chartSvg(d.years, color)}
          <table><tr><td>Variación en 1 año</td><td class="n">${d.c1 != null ? esc(pct(d.c1)) : "—"}</td></tr><tr><td>Variación en 5 años</td><td class="n">${d.c5 != null ? esc(pct(d.c5)) : "—"}</td></tr><tr><td>Variación en 10 años</td><td class="n">${d.c10 != null ? esc(pct(d.c10)) : "—"}</td></tr>${!d.own || d.p1 == null ? "" : `<tr><td>Provincia de ${esc(d.provName)} en 1 año</td><td class="n">${esc(pct(d.p1))}</td></tr>`}</table>` : "")}
        ${sec("alquiler", d.alq ? `<h2>Alquiler</h2><table><tr><td>Pisos</td><td class="n">${dec(d.alq.vc)} €/m² · ${esc(fmtEur(Math.round(d.alq.mc)))}/mes típico</td></tr>${d.alq.vu ? `<tr><td>Casas</td><td class="n">${dec(d.alq.vu)} €/m² · ${esc(fmtEur(Math.round(d.alq.mu)))}/mes típico</td></tr>` : ""}<tr><td>Horquilla de pisos (25–75 %)</td><td class="n">${dec(d.alq.p25)} – ${dec(d.alq.p75)} €/m²</td></tr><tr><td>Rentabilidad bruta</td><td class="n">${dec((d.alq.vc * 12 * 100) / d.v)} %</td></tr></table>` : "")}
        ${sec("zona", `<h2>La zona</h2><table>${d.renta ? `<tr><td>Renta media por hogar (INE)</td><td class="n">${esc(fmtEur(d.renta[0]))}</td></tr><tr><td>Renta media por persona</td><td class="n">${esc(fmtEur(d.renta[1]))}</td></tr>` : ""}${d.ibi ? `<tr><td>Tipo del IBI urbano</td><td class="n">${dec(d.ibi[0], 3)} % · revisión ${d.ibi[1]}</td></tr>` : ""}</table>`)}
        ${sec("cercanos", d.near.length ? `<h2>Municipios cercanos</h2><table><tr><th>Municipio</th><th class="n">€/m²</th><th class="n">Alquiler €/m²</th></tr>${d.near.map((n) => `<tr><td>${esc(n.name)}</td><td class="n">${n.k === "o" ? "" : "≈ "}${esc(fmtEur(n.v))}</td><td class="n">${n.rent ? dec(n.rent) : "—"}</td></tr>`).join("")}</table>` : "")}
        ${sec("viviendia", `<h2>Actividad en Viviendia</h2>${d.act.sale + d.act.rent ? `<table><tr><td>Anuncios en venta</td><td class="n">${d.act.sale}</td></tr><tr><td>Anuncios en alquiler</td><td class="n">${d.act.rent}</td></tr>${d.act.m2 ? `<tr><td>€/m² pedido (mediana)</td><td class="n">${esc(fmtEur(Math.round(d.act.m2)))}${d.act.gap != null ? ` (${esc(pct(d.act.gap))} frente a la referencia)` : ""}</td></tr>` : ""}${d.act.cuts ? `<tr><td>Anuncios que han bajado de precio</td><td class="n">${d.act.cuts.n} de ${d.act.cuts.of}${d.act.cuts.med != null ? ` · ${esc(pct(d.act.cuts.med))} de mediana` : ""}</td></tr>` : ""}</table>${d.act.demo ? "<p><small>Incluye anuncios de ejemplo.</small></p>" : ""}` : "<p>Todavía no hay anuncios publicados en este municipio.</p>"}`)}
        ${opt.note ? `<h2>Comentario del agente</h2><p>${esc(opt.note).replace(/\n/g, "<br>")}</p>` : ""}
        <div class="ft">Fuentes: Ministerio de Vivienda y Agenda Urbana (valor tasado y alquiler), INE (renta), Ministerio de Hacienda (IBI) y anuncios publicados en Viviendia. Datos de ${esc(d.periodo || "")}. Estimaciones orientativas: no son una tasación oficial.${branded ? "" : " Informe generado con Viviendia."}</div>
      </div></body></html>`;
    }

    async function open(opts = {}) {
      const p = P();
      if (!p) return;
      if (p.requirePro && !p.requirePro("Informe de mercado")) return;
      const mapa = await D("precios_mapa.json");
      const list = mapa.features.filter((f) => ["o", "e"].includes(f.properties.k)).map((f) => f.properties);
      let code = opts.code;
      if (!code) { const c = VV.map.getCenter(); const f = mapa.features.find((x) => VV.pointInGeometry(x.geometry, c.lng, c.lat)); code = f && ["o", "e"].includes(f.properties.k) ? f.properties.c : null; }
      const cur = list.find((x) => x.c === code);
      const ag = p.getAgent?.() || {};
      const box = p.openModal(`${p.head("📰 Informe de mercado", "Un informe de la zona con tu marca, para enviar a clientes y propietarios")}
        <div class="pro-body"><div class="pro-card">
          <label class="pro-field">Municipio<input type="text" id="mkMuni" list="mkMuniList" autocomplete="off" placeholder="Escribe el municipio" value="${esc(cur?.n || "")}" /><datalist id="mkMuniList"></datalist></label>
          <label class="pro-field">Preparado para (opcional)<input type="text" id="mkClient" placeholder="Nombre del cliente o del propietario" /></label>
          <label class="pro-field">Comentario del agente (opcional)<textarea id="mkNote" rows="3" placeholder="Tu lectura del mercado, una recomendación…"></textarea></label>
          <div class="pro-field">Secciones<div class="mk-secs">${[["resumen", "Resumen"], ["evolucion", "Evolución del precio"], ["alquiler", "Alquiler y rentabilidad"], ["zona", "Renta e IBI"], ["cercanos", "Municipios cercanos"], ["viviendia", "Actividad en Viviendia"]].map(([k, l]) => `<label><input type="checkbox" data-sec="${k}" checked /> ${l}</label>`).join("")}</div></div>
          <label class="mk-chk"><input type="checkbox" id="mkBrand" ${ag.name || ag.agency ? "checked" : "disabled"} /> Con mi marca${ag.name || ag.agency ? "" : " (añádela en Oficina → Mi marca)"}</label>
          <div class="of-item-actions"><button type="button" class="pro-btn primary" id="mkGo">⬇️ Generar PDF</button><button type="button" class="pro-btn ghost" id="mkCopy">📋 Copiar resumen</button></div>
          <div class="pro-muted" id="mkStatus"></div>
        </div></div>`);
      const inp = $("#mkMuni", box), dl = $("#mkMuniList", box);
      inp.addEventListener("input", () => {
        const q = norm(inp.value);
        dl.innerHTML = q.length < 2 ? "" : list.filter((x) => norm(x.n).includes(q)).slice(0, 30).map((x) => `<option value="${esc(x.n)}">${esc(x.c.slice(0, 2))}</option>`).join("");
      });
      const pick = () => { const q = norm(inp.value); return list.find((x) => norm(x.n) === q) || list.find((x) => norm(x.n).startsWith(q)); };
      const opt = () => ({ client: $("#mkClient", box).value.trim(), note: $("#mkNote", box).value.trim(), brand: $("#mkBrand", box).checked, sec: Object.fromEntries([...box.querySelectorAll("[data-sec]")].map((c) => [c.dataset.sec, c.checked])) });
      $("#mkGo", box).addEventListener("click", async () => {
        const m = pick();
        if (!m) { $("#mkStatus", box).textContent = "Elige un municipio de la lista."; return; }
        const win = window.open("", "_blank");
        $("#mkStatus", box).textContent = "Preparando el informe…";
        try {
          const d = await gather(m.c);
          const html = buildHtml(d, opt());
          if (win) p.printInWindow(win, html); else { showToast("Permite las ventanas emergentes para descargar el PDF"); }
          $("#mkStatus", box).textContent = `Informe de ${d.name} listo. En la ventana de imprimir elige «Guardar como PDF».`;
          window.VVTrack?.("informe_mercado", m.c);
        } catch (e) { win?.close(); $("#mkStatus", box).textContent = `No se pudo preparar: ${e.message || e}`; }
      });
      $("#mkCopy", box).addEventListener("click", async () => {
        const m = pick();
        if (!m) { $("#mkStatus", box).textContent = "Elige un municipio de la lista."; return; }
        const d = await gather(m.c);
        const txt = `📰 Mercado de la vivienda en ${d.name} (${new Date().toLocaleDateString("es-ES", { month: "long", year: "numeric" })})\n\n${commentary(d).join("\n")}\n\nFuentes: Ministerio de Vivienda, INE y Viviendia. Estimación orientativa.`;
        try { await navigator.clipboard.writeText(txt); showToast("Resumen copiado: pégalo en un email o WhatsApp"); } catch (_) { prompt("Copia el resumen:", txt); }
      });
      return box;
    }

    window.VVMarket = { open, gather, buildHtml, commentary };
  };
  if (window.VV) start(); else document.addEventListener("vv:ready", start, { once: true });
})();
