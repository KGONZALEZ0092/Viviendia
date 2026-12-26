// Gráfico de evolución del precio (valor tasado trimestral, MIVAU).
// window.VVChart.mount(el, {zone:{name, start, values}, nac:{start, values}})  → interactivo (ficha)
// window.VVChart.svg(data, {years, width, height, print:true})              → SVG estático (informe PDF)
(function () {
  const CSS = `
  .pc-root { --pc-surface: #0f172a; --pc-text: #e2e8f0; --pc-mute: #94a3b8; --pc-grid: rgba(148,163,184,.18); --pc-zone: #338ced; --pc-nac: #8b95a5; margin-top: 10px; }
  html[data-theme="light"] .pc-root { --pc-surface: #ffffff; --pc-text: #191919; --pc-mute: #5b6472; --pc-grid: rgba(15,23,42,.10); --pc-zone: #257de0; --pc-nac: #8a8a8a; }
  .pc-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .pc-title { font-weight: 800; font-size: .9rem; color: var(--pc-text); }
  .pc-sub { font-size: .75rem; color: var(--pc-mute); }
  .pc-ranges { display: inline-flex; gap: 2px; background: var(--pc-grid); border-radius: 8px; padding: 2px; }
  .pc-ranges button { border: 0; background: transparent; color: var(--pc-mute); font: 700 .72rem system-ui, sans-serif; padding: 4px 9px; border-radius: 6px; cursor: pointer; }
  .pc-ranges button[aria-pressed="true"] { background: var(--pc-surface); color: var(--pc-text); box-shadow: 0 1px 2px rgba(0,0,0,.2); }
  .pc-plot { position: relative; touch-action: pan-y; }
  .pc-plot svg { display: block; width: 100%; height: auto; overflow: visible; }
  .pc-tip { position: absolute; top: 0; pointer-events: none; background: var(--pc-surface); color: var(--pc-text); border: 1px solid var(--pc-grid); border-radius: 8px; padding: 6px 9px; font-size: .75rem; box-shadow: 0 4px 14px rgba(0,0,0,.25); white-space: nowrap; display: none; z-index: 2; }
  .pc-tip .r { display: flex; align-items: center; gap: 6px; }
  .pc-tip .k { width: 12px; height: 2px; border-radius: 1px; }
  .pc-tip b { font-variant-numeric: tabular-nums; }
  .pc-tip .n { color: var(--pc-mute); }
  .pc-table { font-size: .75rem; color: var(--pc-mute); margin-top: 4px; }
  .pc-table summary { cursor: pointer; }
  .pc-table table { border-collapse: collapse; width: 100%; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .pc-table th, .pc-table td { text-align: right; padding: 2px 6px; border-bottom: 1px solid var(--pc-grid); color: var(--pc-text); }
  .pc-table th:first-child, .pc-table td:first-child { text-align: left; }
  `;
  let cssDone = false;
  function ensureCss() {
    if (cssDone) return; cssDone = true;
    const s = document.createElement("style"); s.textContent = CSS; document.head.appendChild(s);
  }
  const fmt = (n) => `${Math.round(n).toLocaleString("es-ES", { useGrouping: "always" })} €`;
  const qLabel = (i) => `${i % 4 + 1}.º trim. ${Math.floor(i / 4)}`;
  const parseQ = (s) => { const m = /^(\d{4})T(\d)$/.exec(s || ""); return m ? +m[1] * 4 + (+m[2] - 1) : null; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Normaliza a [{name, pts:[[qIndex, value]], role}]
  function toSeries(data) {
    const out = [];
    const add = (s, role) => {
      if (!s || !s.values) return;
      const st = parseQ(s.start); if (st == null) return;
      const pts = []; s.values.forEach((v, i) => { if (v != null) pts.push([st + i, v]); });
      if (pts.length > 1) out.push({ name: s.name, pts, role });
    };
    add(data.zone, "zone"); add(data.nac, "nac");
    return out;
  }
  function niceStep(span, n) {
    const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  }

  // Construye el SVG. years = nº de años a mostrar (0 = todo).
  function build(data, o = {}) {
    const series = toSeries(data);
    if (!series.length) return null;
    const W = o.width || 560, H = o.height || 220, print = !!o.print;
    const col = print ? { zone: "#257de0", nac: "#8a8a8a", text: "#191919", mute: "#5b6472", grid: "rgba(15,23,42,.12)" }
      : { zone: "var(--pc-zone)", nac: "var(--pc-nac)", text: "var(--pc-text)", mute: "var(--pc-mute)", grid: "var(--pc-grid)" };
    const last = Math.max(...series.map((s) => s.pts[s.pts.length - 1][0]));
    const first = o.years ? last - o.years * 4 + 1 : Math.min(...series.map((s) => s.pts[0][0]));
    const vis = series.map((s) => ({ ...s, pts: s.pts.filter((p) => p[0] >= first) })).filter((s) => s.pts.length > 1);
    if (!vis.length) return null;
    const all = vis.flatMap((s) => s.pts.map((p) => p[1]));
    let lo = Math.min(...all), hi = Math.max(...all);
    const step = niceStep(hi - lo || hi, 4);
    lo = Math.max(0, Math.floor(lo / step) * step); hi = Math.ceil(hi / step) * step;
    // Margen derecho para las etiquetas directas al final de cada línea
    const labW = Math.min(150, Math.max(...vis.map((s) => s.name.length)) * 6.2 + 52);
    const M = { l: 46, r: labW, t: 10, b: 24 };
    const x = (q) => M.l + ((q - first) / Math.max(1, last - first)) * (W - M.l - M.r);
    const y = (v) => M.t + (1 - (v - lo) / (hi - lo || 1)) * (H - M.t - M.b);
    let g = "";
    // Rejilla y eje Y
    for (let v = lo; v <= hi + 1e-9; v += step) {
      g += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${col.grid}" stroke-width="1"/>`;
      g += `<text x="${M.l - 6}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="${col.mute}">${Math.round(v).toLocaleString("es-ES", { useGrouping: "always" })}</text>`;
    }
    // Eje X: años
    const y0 = Math.ceil(first / 4), y1 = Math.floor(last / 4), yrs = y1 - y0 + 1;
    const ys = yrs > 16 ? 5 : yrs > 8 ? 2 : 1;
    for (let yr = y0; yr <= y1; yr++) {
      if ((yr - y0) % ys && yr !== y1) continue;
      if (yr !== y1 && y1 - yr < ys * 0.6) continue;
      const xx = x(yr * 4);
      g += `<text x="${xx.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="${col.mute}">${yr}</text>`;
    }
    // Líneas (España primero, la zona encima)
    const order = [...vis].sort((a, b) => (a.role === "zone") - (b.role === "zone"));
    const ends = [];
    order.forEach((s) => {
      const d = s.pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
      g += `<path d="${d}" fill="none" stroke="${col[s.role]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const lp = s.pts[s.pts.length - 1];
      ends.push({ s, x: x(lp[0]), y: y(lp[1]), v: lp[1] });
    });
    // Etiquetas directas al final, separadas si chocan
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 26) ends[i].ly = ends[i - 1].y + 26;
    ends.forEach((e) => {
      const ly = e.ly ?? e.y;
      g += `<circle cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="4" fill="${col[e.s.role]}" stroke="${print ? "#fff" : "var(--pc-surface)"}" stroke-width="2"/>`;
      g += `<text x="${(e.x + 9).toFixed(1)}" y="${(ly - 1).toFixed(1)}" font-size="10.5" font-weight="700" fill="${col.text}">${esc(e.s.name)}</text>`;
      g += `<text x="${(e.x + 9).toFixed(1)}" y="${(ly + 11).toFixed(1)}" font-size="10" fill="${col.mute}">${esc(fmt(e.v))}/m²</text>`;
    });
    if (!print) g += `<line class="pc-cross" x1="0" x2="0" y1="${M.t}" y2="${H - M.b}" stroke="${col.mute}" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/><g class="pc-dots"></g>`;
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución del valor tasado en €/m²" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">${g}</svg>`;
    return { svg, vis, first, last, x, y, M, W, H, col };
  }

  // Variación en el periodo mostrado (para el subtítulo)
  function change(vis, role = "zone") {
    const s = vis.find((v) => v.role === role) || vis[0];
    const a = s.pts[0], b = s.pts[s.pts.length - 1];
    return { name: s.name, from: a, to: b, pct: (b[1] / a[1] - 1) * 100 };
  }
  const pctTxt = (p) => `${p >= 0 ? "+" : "−"}${Math.abs(p).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;

  function mount(el, data, opt = {}) {
    ensureCss();
    if (!toSeries(data).length) { el.innerHTML = ""; return; }
    let years = opt.years ?? 10;
    el.innerHTML = `<div class="pc-root">
      <div class="pc-head"><div><div class="pc-title">Evolución del valor tasado (€/m²)</div><div class="pc-sub"></div></div>
      <div class="pc-ranges" role="group" aria-label="Periodo">${[[5, "5 años"], [10, "10 años"], [0, "Todo"]].map(([v, t]) => `<button type="button" data-y="${v}" aria-pressed="${v === years}">${t}</button>`).join("")}</div></div>
      <div class="pc-plot"><div class="pc-tip"></div></div>
      <details class="pc-table"><summary>Ver los datos en tabla</summary><div></div></details></div>`;
    const plot = el.querySelector(".pc-plot"), tip = el.querySelector(".pc-tip");
    let cur = null;
    const draw = () => {
      const w = Math.max(300, Math.round(plot.clientWidth || 520));
      cur = build(data, { years, width: w, height: w < 420 ? 200 : 220 });
      plot.querySelectorAll("svg").forEach((n) => n.remove());
      if (!cur) return;
      plot.insertAdjacentHTML("afterbegin", cur.svg);
      const c = change(cur.vis);
      el.querySelector(".pc-sub").textContent = `${c.name}: ${pctTxt(c.pct)} desde ${qLabel(c.from[0])}`;
      // Tabla: un valor por año (4.º trimestre o el último disponible)
      const rows = new Map();
      cur.vis.forEach((s) => s.pts.forEach(([q, v]) => { const yr = Math.floor(q / 4); const r = rows.get(yr) || {}; r[s.role] = v; rows.set(yr, r); }));
      const roles = cur.vis.map((s) => s.role);
      el.querySelector(".pc-table div").innerHTML = `<table><thead><tr><th>Año</th>${cur.vis.map((s) => `<th>${esc(s.name)}</th>`).join("")}</tr></thead><tbody>${[...rows.entries()].sort((a, b) => b[0] - a[0]).map(([yr, r]) => `<tr><td>${yr}</td>${roles.map((k) => `<td>${r[k] != null ? esc(fmt(r[k])) : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table><div style="margin-top:4px">Valor del último trimestre disponible de cada año.</div>`;
    };
    const svgEl = () => plot.querySelector("svg");
    const move = (ev) => {
      if (!cur) return;
      const svg = svgEl(), r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) * (cur.W / r.width);
      const q = Math.round(cur.first + ((px - cur.M.l) / (cur.W - cur.M.l - cur.M.r)) * (cur.last - cur.first));
      if (q < cur.first || q > cur.last) return hide();
      const vals = cur.vis.map((s) => ({ s, p: s.pts.find((p) => p[0] === q) })).filter((v) => v.p);
      if (!vals.length) return hide();
      const cx = cur.x(q);
      const cross = svg.querySelector(".pc-cross");
      cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
      svg.querySelector(".pc-dots").innerHTML = vals.map((v) => `<circle cx="${cx}" cy="${cur.y(v.p[1])}" r="4" fill="${cur.col[v.s.role]}" stroke="var(--pc-surface)" stroke-width="2"/>`).join("");
      tip.textContent = "";
      const h = document.createElement("div"); h.className = "n"; h.textContent = qLabel(q); tip.appendChild(h);
      vals.forEach((v) => {
        const row = document.createElement("div"); row.className = "r";
        const k = document.createElement("span"); k.className = "k"; k.style.background = cur.col[v.s.role];
        const b = document.createElement("b"); b.textContent = `${fmt(v.p[1])}/m²`;
        const n = document.createElement("span"); n.className = "n"; n.textContent = v.s.name;
        row.append(k, b, n); tip.appendChild(row);
      });
      tip.style.display = "block";
      const left = (cx / cur.W) * r.width, tw = tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(r.width - tw, left + 12 > r.width - tw ? left - tw - 12 : left + 12))}px`;
    };
    const hide = () => {
      tip.style.display = "none";
      const svg = svgEl(); if (!svg) return;
      svg.querySelector(".pc-cross")?.setAttribute("visibility", "hidden");
      const d = svg.querySelector(".pc-dots"); if (d) d.innerHTML = "";
    };
    plot.addEventListener("pointermove", move);
    plot.addEventListener("pointerdown", move);
    plot.addEventListener("pointerleave", hide);
    el.querySelectorAll(".pc-ranges button").forEach((b) => b.addEventListener("click", () => {
      years = +b.dataset.y;
      el.querySelectorAll(".pc-ranges button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      hide(); draw();
    }));
    requestAnimationFrame(draw);
    if (window.ResizeObserver) { let lw = 0; new ResizeObserver(() => { const w = plot.clientWidth; if (w && Math.abs(w - lw) > 20) { lw = w; hide(); draw(); } }).observe(plot); }
  }

  // Versión estática para imprimir (informe PDF)
  function staticHtml(data, o = {}) {
    const r = build(data, { years: o.years ?? 10, width: o.width || 640, height: o.height || 210, print: true });
    if (!r) return "";
    const c = change(r.vis);
    return `<div style="font-size:9pt;color:#5b6472;margin:2px 0 4px">${esc(c.name)}: ${esc(pctTxt(c.pct))} desde ${esc(qLabel(c.from[0]))} · valor tasado medio, €/m²</div>${r.svg}`;
  }

  window.VVChart = { mount, staticHtml };
})();
