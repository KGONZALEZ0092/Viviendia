/* Viviendia · Calculadora de hipoteca con controles deslizantes
   - Precio, entrada, interés y plazo con barras que se arrastran y recalculan al momento
   - Impuestos según la comunidad: ITP (segunda mano) o IVA/IGIC + AJD (obra nueva)
   - Notaría y registro según los aranceles (RD 1426/1989 y RD 1427/1989), gestoría y tasación
   Uso: VVMortgage.mount(elemento, { price, prov, ccaa, nueva, compact }) */
(function () {
  "use strict";
  const PREFS = "viviendia_hip_prefs_v1";
  // Tipos generales orientativos (hay tipos reducidos por edad, familia numerosa, VPO…)
  const CCAA = {
    "Andalucía": { p: "04 11 14 18 21 23 29 41", itp: 7, ajd: 1.2 },
    "Aragón": { p: "22 44 50", itp: 8, ajd: 1.5 },
    "Asturias": { p: "33", itp: 8, ajd: 1.2 },
    "Illes Balears": { p: "07", itp: 8, ajd: 1.2 },
    "Canarias": { p: "35 38", itp: 6.5, ajd: 0.75, igic: true },
    "Cantabria": { p: "39", itp: 9, ajd: 1.5 },
    "Castilla y León": { p: "05 09 24 34 37 40 42 47 49", itp: 8, ajd: 1.5 },
    "Castilla-La Mancha": { p: "02 13 16 19 45", itp: 9, ajd: 1.25 },
    "Cataluña": { p: "08 17 25 43", itp: 10, ajd: 1.5 },
    "Comunitat Valenciana": { p: "03 12 46", itp: 10, ajd: 1.5 },
    "Extremadura": { p: "06 10", itp: 8, ajd: 1.2 },
    "Galicia": { p: "15 27 32 36", itp: 8, ajd: 1.5 },
    "Comunidad de Madrid": { p: "28", itp: 6, ajd: 0.75 },
    "Región de Murcia": { p: "30", itp: 7.75, ajd: 1.5 },
    "Navarra": { p: "31", itp: 6, ajd: 0.5 },
    "País Vasco": { p: "01 20 48", itp: 4, ajd: 0.5 },
    "La Rioja": { p: "26", itp: 7, ajd: 1 },
    "Ceuta": { p: "51", itp: 6, ajd: 0.5 },
    "Melilla": { p: "52", itp: 6, ajd: 0.5 }
  };
  const ccaaOfProv = (prov) => Object.keys(CCAA).find((k) => CCAA[k].p.split(" ").includes(String(prov || "").padStart(2, "0"))) || null;

  // Arancel por tramos (‰ sobre el valor) + base fija
  function tramos(v, base, t) {
    let tot = base, prev = 6010.12;
    for (const [hasta, pm] of t) { if (v > prev) tot += (Math.min(v, hasta) - prev) * pm / 1000; prev = hasta; }
    return tot;
  }
  // Notaría de la compraventa: arancel + copias y folios (≈ 300 €) + IVA 21 %
  const notaria = (v) => (tramos(v, 90.15, [[30050.61, 4.5], [60101.21, 1.5], [150253.03, 1], [601012.1, 0.5], [6010121, 0.3], [Infinity, 0.2]]) + 300) * 1.21;
  // Registro de la Propiedad: arancel (máx. 2.181 €) + IVA 21 %
  const registro = (v) => Math.min(2181.67, tramos(v, 24.04, [[30050.61, 1.75], [60101.21, 1.25], [150253.03, 0.75], [601012.1, 0.3], [Infinity, 0.2]])) * 1.21;

  function calc({ price, entrada, interes, anos, ccaa, nueva, conHipoteca = true }) {
    const c = CCAA[ccaa] || CCAA["Cataluña"];
    const prestamo = conHipoteca ? Math.max(0, price * (1 - entrada / 100)) : 0;
    const n = anos * 12, r = interes / 100 / 12;
    const cuota = prestamo && n ? (r ? (prestamo * r) / (1 - (1 + r) ** -n) : prestamo / n) : 0;
    const imp = [];
    if (nueva) {
      const iva = c.igic ? 7 : 10;
      imp.push([`${c.igic ? "IGIC" : "IVA"} (${fmtP(iva)})`, price * iva / 100]);
      imp.push([`AJD (${fmtP(c.ajd)})`, price * c.ajd / 100]);
    } else imp.push([`ITP (${fmtP(c.itp)})`, price * c.itp / 100]);
    const otros = [["Notaría (aprox.)", notaria(price)], ["Registro de la Propiedad (aprox.)", registro(price)], ["Gestoría (aprox.)", 350 * 1.21]];
    if (conHipoteca && prestamo) otros.push(["Tasación (aprox.)", 350]);
    const impuestos = imp.reduce((a, [, v]) => a + v, 0);
    const gastos = otros.reduce((a, [, v]) => a + v, 0);
    return { prestamo, entrada: price - prestamo, cuota, intereses: cuota * n - prestamo, imp, otros, impuestos, gastos, totalGastos: impuestos + gastos, ahorro: price - prestamo + impuestos + gastos, coste: price + impuestos + gastos + Math.max(0, cuota * n - prestamo), n };
  }
  const eur = (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString("es-ES", { useGrouping: "always" }) + " €" : "—");
  const fmtP = (v) => String(Math.round(v * 100) / 100).replace(".", ",") + " %";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS) || "{}") || {}; } catch (_) { return {}; } };
  const savePrefs = (v) => { try { localStorage.setItem(PREFS, JSON.stringify(v)); } catch (_) {} };

  function mount(el, opts = {}) {
    const pr = { entrada: 20, interes: 3, anos: 30, ...loadPrefs() };
    const price0 = Math.max(10000, Math.round(+opts.price || 300000));
    const fixed = !!opts.listing; // en un anuncio el rango del precio gira en torno al precio pedido
    const pmin = fixed ? Math.max(10000, Math.round(price0 * 0.6 / 1000) * 1000) : 30000;
    const pmax = fixed ? Math.round(price0 * 1.2 / 1000) * 1000 : Math.max(1500000, Math.round(price0 * 2 / 10000) * 10000);
    const pstep = pmax > 1000000 ? 5000 : 1000;
    let ccaa = opts.ccaa || ccaaOfProv(opts.prov) || "Cataluña";
    const ccaaOpts = Object.keys(CCAA).map((k) => `<option ${k === ccaa ? "selected" : ""}>${esc(k)}</option>`).join("");
    el.classList.add("hipc");
    el.innerHTML = `
      <div class="hipc-head"><span>Cuota mensual</span><b data-o="cuota">—</b><small data-o="sub"></small></div>
      <div class="hipc-sl">
        <label><span>Precio${fixed ? ` <em>(anunciado: ${esc(eur(price0))})</em>` : ""}</span><output data-v="price"></output>
          <input type="range" data-k="price" min="${pmin}" max="${pmax}" step="${pstep}" value="${Math.min(pmax, Math.max(pmin, price0))}" aria-label="Precio" /></label>
        <label><span>Entrada</span><output data-v="entrada"></output>
          <input type="range" data-k="entrada" min="0" max="100" step="1" value="${pr.entrada}" aria-label="Entrada en porcentaje" /></label>
        <label><span>Plazo</span><output data-v="anos"></output>
          <input type="range" data-k="anos" min="5" max="40" step="1" value="${pr.anos}" aria-label="Años" /></label>
        <label><span>Interés anual</span><output data-v="interes"></output>
          <input type="range" data-k="interes" min="0" max="8" step="0.05" value="${pr.interes}" aria-label="Interés anual" /></label>
      </div>
      <div class="hipc-opts">
        <div class="hipc-seg" role="group" aria-label="Tipo de vivienda">
          <button type="button" data-nueva="0" class="${opts.nueva ? "" : "on"}">Segunda mano · ITP</button>
          <button type="button" data-nueva="1" class="${opts.nueva ? "on" : ""}">Obra nueva · IVA</button>
        </div>
        <select data-k="ccaa" aria-label="Comunidad autónoma">${ccaaOpts}</select>
      </div>
      <div class="hipc-res">
        <div class="hipc-col"><h5>Hipoteca</h5>
          <div><span>Préstamo</span><b data-o="prestamo"></b></div>
          <div><span>Entrada</span><b data-o="entrada"></b></div>
          <div><span>Intereses totales</span><b data-o="intereses"></b></div>
          <div><span>Ingresos recomendados (cuota ≤ 35 %)</span><b data-o="ingresos"></b></div>
        </div>
        <div class="hipc-col"><h5>Impuestos y gastos de compra</h5>
          <div data-o="imp"></div>
          <div class="tot"><span>Total impuestos y gastos</span><b data-o="totg"></b></div>
        </div>
      </div>
      <div class="hipc-big">
        <div><span>Ahorro necesario</span><b data-o="ahorro"></b><small>entrada + impuestos + gastos</small></div>
        <div><span>Coste total</span><b data-o="coste"></b><small>precio + gastos + intereses</small></div>
      </div>
      <div class="hipc-note">Cálculo orientativo: cuota fija (sistema francés), tipos generales de ITP, IVA y AJD de cada comunidad (hay tipos reducidos para jóvenes, familias numerosas, vivienda protegida…) y aranceles de notaría y registro. Desde 2019 el banco paga la notaría, el registro y la gestoría de la hipoteca; el comprador paga la tasación. Los bancos suelen financiar hasta el 80 % del valor de tasación.</div>`;
    const $ = (s) => el.querySelector(s);
    let nueva = !!opts.nueva;
    const val = (k) => +$(`[data-k=${k}]`).value;
    const fill = (inp) => { const p = ((inp.value - inp.min) / (inp.max - inp.min)) * 100; inp.style.setProperty("--p", `${p}%`); };
    const update = () => {
      const v = { price: val("price"), entrada: val("entrada"), anos: val("anos"), interes: val("interes") };
      savePrefs({ entrada: v.entrada, interes: v.interes, anos: v.anos });
      el.querySelectorAll("input[type=range]").forEach(fill);
      $("[data-v=price]").textContent = eur(v.price);
      $("[data-v=entrada]").textContent = `${v.entrada} % · ${eur(v.price * v.entrada / 100)}`;
      $("[data-v=anos]").textContent = `${v.anos} años`;
      $("[data-v=interes]").textContent = fmtP(v.interes);
      const h = calc({ ...v, ccaa, nueva });
      $("[data-o=cuota]").textContent = eur(h.cuota);
      $("[data-o=sub]").textContent = `${v.anos} años al ${fmtP(v.interes)} · ${h.n} cuotas`;
      $("[data-o=prestamo]").textContent = eur(h.prestamo);
      $("[data-o=entrada]").textContent = eur(h.entrada);
      $("[data-o=intereses]").textContent = eur(h.intereses);
      $("[data-o=ingresos]").textContent = `${eur(h.cuota / 0.35)}/mes`;
      $("[data-o=imp]").innerHTML = [...h.imp, ...h.otros].map(([k, x]) => `<div><span>${esc(k)}</span><b>${esc(eur(x))}</b></div>`).join("");
      $("[data-o=totg]").textContent = `${eur(h.totalGastos)} · ${fmtP((h.totalGastos / v.price) * 100)}`;
      $("[data-o=ahorro]").textContent = eur(h.ahorro);
      $("[data-o=coste]").textContent = eur(h.coste);
      opts.onChange?.(h, v);
    };
    el.addEventListener("input", (e) => { if (e.target.matches("[data-k]")) { if (e.target.dataset.k === "ccaa") ccaa = e.target.value; update(); } });
    el.addEventListener("change", (e) => { if (e.target.dataset.k === "ccaa") { ccaa = e.target.value; update(); } });
    el.querySelectorAll("[data-nueva]").forEach((b) => b.addEventListener("click", () => {
      nueva = b.dataset.nueva === "1";
      el.querySelectorAll("[data-nueva]").forEach((x) => x.classList.toggle("on", x === b));
      update();
    }));
    update();
    return {
      setCcaa(name) { if (CCAA[name]) { ccaa = name; $("[data-k=ccaa]").value = name; update(); } },
      setProv(prov) { const n = ccaaOfProv(prov); if (n) this.setCcaa(n); },
      update
    };
  }

  window.VVMortgage = { mount, calc, notaria, registro, CCAA, ccaaOfProv };
})();
