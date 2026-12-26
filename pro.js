/* =========================================================================
   Viviendia Pro
   - Informe PDF configurable con la marca del agente
   - Calculadoras (gastos de compraventa, hipoteca, rentabilidad)
   - Comparables y ajustes de valoración
   - Oficina: cartera de inmuebles, compradores con avisos, contactos del widget
   - Prospección por filtros catastrales (edificios INSPIRE del Catastro)
   - Mi marca y plan (Stripe opcional)
   Depende de window.VV, que expone index.html.
   ========================================================================= */
(function () {
  "use strict";

  function boot() {
    const VV = window.VV;
    if (!VV || window.VVPro) return;
    const { state, esc, fmtInt, showToast } = VV;
    const CFG = window.VIVIENDIA_CONFIG || {};

    // ---------------------------------------------------------------- utilidades
    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
    const LS = {
      get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (_) { return d; } },
      set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { showToast("No se pudo guardar en este navegador (almacenamiento lleno)"); } }
    };
    const num = (v) => {
      if (v == null || v === "") return null;
      const n = Number(String(v).replace(/\./g, (m, i, s) => (/,/.test(s) ? "" : m)).replace(",", "."));
      return Number.isFinite(n) ? n : null;
    };
    const eur = (n) => (Number.isFinite(n) ? `${fmtInt(Math.round(n))} €` : "—");
    const eurM2 = (n) => (Number.isFinite(n) ? `${fmtInt(Math.round(n))} €/m²` : "—");
    const pctTxt = (n, d = 1) => (Number.isFinite(n) ? `${n.toLocaleString("es-ES", { maximumFractionDigits: d })} %` : "—");
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
    const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const today = () => new Date().toLocaleDateString("es-ES");
    const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
    const distKm = (a, b, c, d) => {
      const R = 6371, toR = Math.PI / 180;
      const x = Math.sin(((c - a) * toR) / 2) ** 2 + Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(((d - b) * toR) / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(x));
    };
    const median = (arr) => {
      const v = arr.filter(Number.isFinite).sort((a, b) => a - b);
      if (!v.length) return null;
      const m = Math.floor(v.length / 2);
      return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
    };

    // ---------------------------------------------------------------- modal propio
    let modalEl = null;
    function openModal(html, { wide = false, onClose } = {}) {
      if (!modalEl) {
        modalEl = document.createElement("div");
        modalEl.className = "pro-modal";
        modalEl.innerHTML = `<div class="pro-box" role="dialog" aria-modal="true"></div>`;
        document.body.appendChild(modalEl);
        modalEl.addEventListener("click", (e) => { if (e.target === modalEl) closeModal(); });
        document.addEventListener("keydown", (e) => { if (e.key === "Escape" && modalEl.classList.contains("open")) closeModal(); });
      }
      // Caja nueva en cada apertura: así no se acumulan los eventos de la ventana anterior
      const box = document.createElement("div");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      modalEl.replaceChildren(box);
      box.className = `pro-box${wide ? " wide" : ""}`;
      box.innerHTML = html;
      modalEl._onClose = onClose || null;
      modalEl.classList.add("open");
      $$("[data-pro-close]", box).forEach((b) => b.addEventListener("click", closeModal));
      return box;
    }
    function closeModal() {
      if (!modalEl) return;
      modalEl.classList.remove("open");
      const cb = modalEl._onClose;
      modalEl._onClose = null;
      cb?.();
    }
    const head = (title, sub, actions = "") => `
      <div class="pro-head">
        <div><div class="pro-title">${title}</div>${sub ? `<div class="pro-sub">${sub}</div>` : ""}</div>
        <div class="pro-head-actions">${actions}<button type="button" class="pro-btn ghost sm" data-pro-close aria-label="Cerrar">✕</button></div>
      </div>`;

    // ---------------------------------------------------------------- plan y perfil
    const PLAN_NAMES = { free: "Gratis", pro: "Pro", agencia: "Agencia" };
    let subscription = null; // { plan, status, current_period_end }
    function currentPlan() {
      if (!CFG.requirePlan) return "pro"; // mientras no actives el cobro, todo está desbloqueado
      const s = subscription;
      if (s && ["active", "trialing"].includes(s.status) && (!s.current_period_end || new Date(s.current_period_end) > new Date())) return s.plan;
      return "free";
    }
    function requirePro(featureName) {
      if (currentPlan() !== "free") return true;
      openModal(`${head("🔒 Función Pro", featureName)}
        <div class="pro-body"><div class="pro-card">
          <p style="margin:0;font-size:0.86rem;line-height:1.5;"><strong>${esc(featureName)}</strong> forma parte del plan Pro.</p>
          <p class="pro-muted" style="margin:0;">Con Pro tienes informes con tu marca, prospección, cartera de inmuebles, compradores con avisos y el widget de captación para tu web.</p>
          <div class="of-item-actions">${trialAvailable() ? `<button type="button" class="pro-btn primary" id="proTrial">🎁 Probar ${CFG.trialDays || 14} días gratis</button>` : ""}<button type="button" class="pro-btn ${trialAvailable() ? "ghost" : "primary"}" id="proGoPlans">Ver planes</button></div>
        </div></div>`);
      $("#proGoPlans")?.addEventListener("click", () => window.VVPro?.openOffice?.("plan"));
      $("#proTrial")?.addEventListener("click", () => startTrial());
      return false;
    }
    // Prueba gratis: una por cuenta, sin tarjeta (función start_trial de schema_pro.sql)
    const trialAvailable = () => !subscription || (!subscription.trial_started_at && subscription.status !== "active" && subscription.status !== "trialing");
    async function startTrial() {
      if (!VV.sb) { showToast("La prueba necesita la conexión con Supabase"); return false; }
      if (!VV.user) { closeModal(); VV.openLogin?.("Inicia sesión con tu email para empezar la prueba gratis de Pro"); return false; }
      const { data, error } = await VV.sb.rpc("start_trial");
      if (error) { showToast(/ya se ha usado/i.test(error.message || "") ? "La prueba gratis ya se ha usado en esta cuenta" : `No se pudo empezar la prueba: ${error.message}`); return false; }
      subscription = { ...(subscription || {}), ...data, trial_started_at: new Date().toISOString() };
      showToast(`🎁 Prueba Pro activada hasta el ${new Date(data.current_period_end).toLocaleDateString("es-ES")}`);
      closeModal();
      window.VVPro?.openOffice?.("resumen");
      return true;
    }

    const AGENT_KEY = "viviendia_agent_v1";
    let agent = LS.get(AGENT_KEY, { name: "", agency: "", phone: "", email: "", web: "", color: "#6d28d9", logo: "", show: true });
    function saveAgent(patch) {
      agent = { ...agent, ...patch };
      LS.set(AGENT_KEY, agent);
      syncAgentRemote();
    }
    const syncAgentRemote = debounce(async () => {
      const sb = VV.sb, user = VV.user;
      if (!sb || !user || remoteMissing) return;
      const { logo, show, ...rest } = agent;
      const { error } = await sb.from("agent_profiles").upsert({ user_id: user.id, ...rest, logo_data: logo || null, updated_at: new Date().toISOString() });
      if (error) checkMissing(error);
    }, 1200);
    async function loadRemoteProfile() {
      const sb = VV.sb, user = VV.user;
      if (!sb || !user) return;
      try {
        const [{ data: prof, error: e1 }, { data: sub, error: e2 }] = await Promise.all([
          sb.from("agent_profiles").select("*").eq("user_id", user.id).maybeSingle(),
          sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()
        ]);
        if (e1) checkMissing(e1);
        if (e2) checkMissing(e2);
        if (prof) {
          agent = { ...agent, name: prof.name || agent.name, agency: prof.agency || agent.agency, phone: prof.phone || agent.phone,
            email: prof.email || agent.email, web: prof.web || agent.web, color: prof.color || agent.color, logo: prof.logo_data || agent.logo };
          LS.set(AGENT_KEY, agent);
        }
        if (sub) subscription = sub;
      } catch (_) { /* sin conexión: se usa lo guardado en el navegador */ }
    }

    // ---------------------------------------------------------------- almacenamiento (Supabase o navegador)
    let remoteMissing = false;
    const missingTables = new Set();
    function checkMissing(error, table) {
      const code = error?.code || "";
      if (code === "42P01" || code === "PGRST205" || code === "PGRST202" || /does not exist|schema cache/i.test(error?.message || "")) {
        if (!remoteMissing) console.info("Viviendia Pro: faltan tablas de supabase/schema_pro.sql; se guarda en este navegador.");
        remoteMissing = true;
        if (table) missingTables.add(table);
      }
    }
    const useRemote = (table) => Boolean(VV.sb && VV.user && (table ? !missingTables.has(table) : !remoteMissing));
    const lsKey = (table) => `viviendia_${table}_v1`;
    const Store = {
      async list(table) {
        if (useRemote(table)) {
          const { data, error } = await VV.sb.from(table).select("*").order("created_at", { ascending: false });
          if (!error) return data || [];
          checkMissing(error, table);
          if (!missingTables.has(table)) throw error;
        }
        return LS.get(lsKey(table), []);
      },
      async save(table, row) {
        const now = new Date().toISOString();
        const rec = { ...row, id: row.id || uid(), updated_at: now, created_at: row.created_at || now };
        if (useRemote(table)) {
          let payload = { ...rec, owner_id: VV.user.id };
          for (let tries = 0; tries < 6; tries++) {
            const { data, error } = await VV.sb.from(table).upsert(payload).select().single();
            if (!error) return data;
            // Columna nueva que aún no existe en la base de datos (falta volver a ejecutar schema_pro.sql): se guarda sin ella
            const col = error.code === "PGRST204" && /'([^']+)' column/.exec(error.message || "")?.[1];
            if (col && col in payload) { delete payload[col]; continue; }
            checkMissing(error, table);
            if (!missingTables.has(table)) throw error;
            break;
          }
        }
        const all = LS.get(lsKey(table), []);
        const i = all.findIndex((r) => r.id === rec.id);
        if (i >= 0) all[i] = rec; else all.unshift(rec);
        LS.set(lsKey(table), all);
        return rec;
      },
      async remove(table, id) {
        if (useRemote(table)) {
          const { error } = await VV.sb.from(table).delete().eq("id", id);
          if (!error) return;
          checkMissing(error, table);
          if (!missingTables.has(table)) throw error;
        }
        LS.set(lsKey(table), LS.get(lsKey(table), []).filter((r) => r.id !== id));
      }
    };
    const storageNote = () => (useRemote()
      ? `<div class="pro-muted">☁️ Guardado en tu cuenta (Supabase): lo verás en cualquier dispositivo.</div>`
      : VV.sb && VV.user && remoteMissing
        ? `<div class="pro-warn">Se está guardando solo en este navegador: falta ejecutar <strong>supabase/schema_pro.sql</strong> en tu proyecto de Supabase.</div>`
        : `<div class="pro-muted">💾 Guardado en este navegador. ${VV.sb ? "Inicia sesión para guardarlo en tu cuenta y verlo en otros dispositivos." : ""}</div>`);

    // ---------------------------------------------------------------- comunidades e impuestos
    // Tipos generales orientativos (2025). Varían por tramos y casos (jóvenes, familias, vivienda habitual...): son editables.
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
    const ccaaOfProv = (prov) => Object.keys(CCAA).find((k) => CCAA[k].p.split(" ").includes(String(prov || "").padStart(2, "0"))) || "Cataluña";

    // ---------------------------------------------------------------- calculadoras
    function calcGastos(o) {
      const price = o.price || 0;
      const rows = [];
      if (o.nueva) {
        const ivaRate = o.ivaRate ?? (CCAA[o.ccaa]?.igic ? 7 : 10);
        rows.push([`${CCAA[o.ccaa]?.igic ? "IGIC" : "IVA"} (${pctTxt(ivaRate)})`, price * ivaRate / 100]);
        rows.push([`AJD (${pctTxt(o.ajd)})`, price * o.ajd / 100]);
      } else {
        rows.push([`ITP (${pctTxt(o.itp)})`, price * o.itp / 100]);
      }
      rows.push(["Notaría (aprox.)", o.notaria], ["Registro de la Propiedad (aprox.)", o.registro], ["Gestoría (aprox.)", o.gestoria]);
      if (o.hipoteca) rows.push(["Tasación para la hipoteca (aprox.)", o.tasacion]);
      const total = rows.reduce((a, [, v]) => a + (v || 0), 0);
      return { rows, total, pctOfPrice: price ? (total / price) * 100 : null };
    }
    function calcHipoteca({ price, entradaPct = 20, interes = 3, anos = 30 }) {
      const prestamo = price * (1 - entradaPct / 100);
      const n = anos * 12, r = interes / 100 / 12;
      const cuota = r ? (prestamo * r) / (1 - (1 + r) ** -n) : prestamo / n;
      return { prestamo, entrada: price - prestamo, cuota, totalIntereses: cuota * n - prestamo, n };
    }
    function calcRentabilidad({ price, gastosCompra = 0, alquiler, comunidad = 0, ibi = 0, seguro = 0, vacioPct = 5, mantPct = 5 }) {
      const inversion = price + gastosCompra;
      const ingresos = alquiler * 12;
      const gastos = comunidad * 12 + ibi + seguro + ingresos * (vacioPct + mantPct) / 100;
      return {
        inversion, ingresos, gastos,
        bruta: inversion ? (ingresos / inversion) * 100 : null,
        neta: inversion ? ((ingresos - gastos) / inversion) * 100 : null,
        per: ingresos ? price / ingresos : null
      };
    }

    // ---------------------------------------------------------------- comparables
    function comparables(lat, lng, { op = "comprar", maxKm = 3, limit = 8, excludeRc } = {}) {
      let items = [];
      try { items = VV.getAllListings() || []; } catch (_) { items = []; }
      const list = items
        .filter((i) => i && i.op === op && Number.isFinite(i.lat) && Number.isFinite(i.lng) && i.price > 0 && i.area > 0)
        .filter((i) => !excludeRc || !i.rc || String(i.rc).slice(0, 14) !== String(excludeRc).slice(0, 14))
        .map((i) => ({ ...i, km: distKm(lat, lng, i.lat, i.lng), pm2: i.price / i.area }))
        .filter((i) => i.km <= maxKm)
        .sort((a, b) => a.km - b.km)
        .slice(0, limit);
      return { list, medianPm2: median(list.map((i) => i.pm2)) };
    }

    // ---------------------------------------------------------------- ajustes de valoración
    const ADJ = [
      ["alta", "Planta alta con ascensor", 5],
      ["baja", "Planta baja / entresuelo", -8],
      ["sinasc", "3.ª planta o más sin ascensor", -10],
      ["reformar", "Necesita reforma integral", -15],
      ["reformado", "Reformado recientemente", 10],
      ["terraza", "Terraza o jardín", 5],
      ["parking", "Plaza de parking incluida", 4],
      ["vistas", "Exterior / buenas vistas", 3],
      ["interior", "Interior / poca luz", -5],
      ["piscina", "Piscina o zonas comunes", 4]
    ];

    // ---------------------------------------------------------------- informe: configuración
    const SECTIONS = [
      ["ident", "Identificación del inmueble", true],
      ["catastro", "Datos catastrales", true],
      ["fachada", "Foto de fachada", true],
      ["valor", "Precio recomendado y ajustes", true],
      ["comparables", "Comparables cercanos", true],
      ["mercado", "Mercado de la zona (venta y alquiler)", true],
      ["evolucion", "Gráfico de evolución del precio", true],
      ["cee", "Certificado energético", true],
      ["afecciones", "Afecciones y terreno", false],
      ["urbanismo", "Urbanismo", false],
      ["entorno", "Servicios y distancias", true],
      ["gastos", "Gastos de compraventa", false],
      ["hipoteca", "Simulación de hipoteca", false],
      ["rentabilidad", "Rentabilidad como inversión", false],
      ["docs", "Documentación para vender", false],
      ["notas", "Notas del agente", true]
    ];
    const BASIC = ["ident", "catastro", "fachada", "valor", "comparables", "notas"];
    const DOCS = [
      ["nota", "Nota simple actualizada"],
      ["escritura", "Escritura de propiedad"],
      ["cee", "Certificado de eficiencia energética"],
      ["cedula", "Cédula de habitabilidad / licencia de primera ocupación"],
      ["ibi", "Último recibo del IBI"],
      ["comunidad", "Certificado de deudas con la comunidad"],
      ["ite", "Inspección técnica del edificio (ITE/IEE)"],
      ["suministros", "Últimas facturas de suministros"],
      ["hipoteca", "Certificado de deuda hipotecaria (si la hay)"],
      ["dni", "DNI de los propietarios"]
    ];
    const RCFG_KEY = "viviendia_report_cfg_v1";
    const RRC_KEY = "viviendia_report_rc_v1";
    const defaultCfg = () => ({
      sections: Object.fromEntries(SECTIONS.map(([k, , on]) => [k, on])),
      adjPct: Object.fromEntries(ADJ.map(([k, , p]) => [k, p])),
      range: null, entrada: 20, interes: 3, anos: 30, comunidad: 60, ibi: 400, seguro: 250,
      notaria: 900, registro: 550, gestoria: 400, tasacion: 400
    });
    let rcfg = (() => { const d = defaultCfg(), saved = LS.get(RCFG_KEY, {}); return { ...d, ...saved, sections: { ...d.sections, ...(saved.sections || {}) } }; })();
    rcfg.sections = { ...defaultCfg().sections, ...(rcfg.sections || {}) };
    rcfg.adjPct = { ...defaultCfg().adjPct, ...(rcfg.adjPct || {}) };
    if (!rcfg.rangeV2) { if (rcfg.range === 5) rcfg.range = null; rcfg.rangeV2 = 1; }
    const saveCfg = () => LS.set(RCFG_KEY, rcfg);
    const rcKey = () => (state.rc ? String(state.rc).slice(0, 20) : `${(+state.lat).toFixed(5)},${(+state.lng).toFixed(5)}`);
    const getRc = () => ({ adj: {}, docs: {}, notes: "", client: "", kind: "venta", base: "zona", pm2: null, sup: null, nueva: false, hipoteca: true, alquiler: null, ...(LS.get(RRC_KEY, {})[rcKey()] || {}) });
    const saveRc = (data) => { const all = LS.get(RRC_KEY, {}); all[rcKey()] = data; LS.set(RRC_KEY, all); };

    // ---------------------------------------------------------------- informe: datos
    function sameSpot(o) {
      const refLat = state.catastro?.parcel?.ref?.[0] ?? state.lat;
      return o && Math.abs(o.lat - refLat) < 0.01;
    }
    async function provCcaa() {
      try {
        const z = await VV.zoneCodes(state.lat, state.lng);
        return { ccaa: ccaaOfProv(z?.prov), muni: z?.name || "" };
      } catch (_) { return { ccaa: "Cataluña", muni: "" }; }
    }
    // Margen de confianza de la valoración: depende de la calidad del dato de partida
    // (valor tasado oficial, estimación o media provincial), de cuántos comparables hay y de lo dispersos
    // que están, y de los ajustes manuales. Validación: la estimación por alquiler se desvía ≈10 % (mediana).
    function confidence(rc, comp, zonePm2, nAdj) {
      const why = [];
      let pct;
      const kind = state.market?.kind;
      const pm2s = comp.list.map((i) => i.pm2).sort((a, b) => a - b);
      const q = (p) => pm2s[Math.min(pm2s.length - 1, Math.max(0, Math.round(p * (pm2s.length - 1))))];
      const compSpread = pm2s.length >= 3 ? ((q(0.75) - q(0.25)) / (median(pm2s) || 1)) * 50 : null;
      if (rc.base === "manual") { pct = 10; why.push("precio por m² introducido a mano"); }
      else if (rc.base === "comparables" && pm2s.length >= 3) {
        pct = Math.max(5, compSpread) + 12 / Math.sqrt(pm2s.length);
        why.push(`${pm2s.length} comparables con una dispersión del ${Math.round(compSpread * 2)} % entre el cuartil bajo y el alto`);
      } else {
        pct = kind === "o" ? 8 : kind === "e" ? 12 : 18;
        why.push(kind === "o" ? "valor tasado oficial del municipio" : kind === "e" ? "valor estimado del municipio (desviación típica ≈10 %)" : "media de la provincia, sin dato del municipio");
        if (pm2s.length >= 3 && zonePm2) {
          const gap = Math.abs(median(pm2s) - zonePm2) / zonePm2;
          if (gap < 0.1) { pct -= 2; why.push(`${pm2s.length} anuncios cercanos lo confirman`); }
          else if (gap > 0.25) { pct += 3; why.push(`los ${pm2s.length} anuncios cercanos se alejan un ${Math.round(gap * 100)} % del dato oficial`); }
        }
      }
      if (nAdj) { pct += nAdj; why.push(`${nAdj} ${nAdj === 1 ? "ajuste manual" : "ajustes manuales"}`); }
      pct = Math.round(Math.min(25, Math.max(4, pct)));
      const level = pct <= 7 ? "alta" : pct <= 12 ? "media" : "baja";
      return { pct, level, why };
    }
    function valuation(rc) {
      const zonePm2 = state.market?.price && sameSpot(state.market) ? state.market.price : null;
      const comp = comparables(state.lat, state.lng, { excludeRc: state.rc });
      const basePm2 = rc.base === "manual" ? num(rc.pm2) : rc.base === "comparables" ? comp.medianPm2 : zonePm2;
      const sup = num(rc.sup) ?? (state.valSup > 0 ? state.valSup : null);
      const adjs = ADJ.filter(([k]) => rc.adj[k]).map(([k, label]) => [label, Number(rcfg.adjPct[k]) || 0]);
      const adjTotal = adjs.reduce((a, [, p]) => a + p, 0);
      const pm2 = basePm2 ? basePm2 * (1 + adjTotal / 100) : null;
      const total = pm2 && sup ? Math.round((pm2 * sup) / 1000) * 1000 : null;
      const conf = confidence(rc, comp, zonePm2, adjs.length);
      const r = num(rcfg.range) ?? conf.pct;
      return {
        zonePm2, comp, basePm2, sup, adjs, adjTotal, pm2, total, conf, rangePct: r, rangeAuto: num(rcfg.range) == null,
        min: total ? Math.round((total * (1 - r / 100)) / 1000) * 1000 : null,
        confText: `Confianza ${num(rcfg.range) == null ? conf.level : "fijada por el agente"} (±${r} %)${num(rcfg.range) == null ? `: ${conf.why.join(", ")}` : ""}`,
        max: total ? Math.round((total * (1 + r / 100)) / 1000) * 1000 : null,
        baseLabel: rc.base === "manual" ? "Precio por m² introducido por el agente" : rc.base === "comparables" ? `Mediana de ${comp.list.length} comparables cercanos` : (state.market?.label ? `Precio de la zona · ${state.market.label}` : "Precio de la zona")
      };
    }

    // ---------------------------------------------------------------- informe: HTML imprimible
    const VV_GREEN = "#15803d";
    const VV_SITE = location.host ? (location.host + location.pathname.replace(/[^/]*$/, "")).replace(/\/$/, "") : "Viviendia";
    const VV_LOGO_SVG = `<svg viewBox="0 0 120 120" width="40" height="40" fill="none" aria-hidden="true"><polygon points="60,64 98,82 60,100 22,82" stroke="${VV_GREEN}" stroke-width="5" stroke-linejoin="round"/><path d="M36 57 L60 35 L84 57 V79 H67 V63 H53 V79 H36 Z" fill="#fff" stroke="${VV_GREEN}" stroke-width="6" stroke-linejoin="round"/><circle cx="22" cy="82" r="6" fill="#0f172a"/><circle cx="98" cy="82" r="6" fill="#0f172a"/><circle cx="60" cy="100" r="6" fill="#0f172a"/></svg>`;
    const REPORT_CSS = `
      @page { size: A4; margin: 13mm 12mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Inter, "Segoe UI", Arial, sans-serif; color: #111827; font-size: 10pt; line-height: 1.4; background: #fff; }
      .paper { max-width: 186mm; margin: 0 auto; padding: 0; }
      @media screen { body { background: #e5e7eb; padding: 14px; } .paper { background: #fff; padding: 14mm 12mm; box-shadow: 0 4px 24px rgba(0,0,0,.15); border-radius: 4px; } }
      .top { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; border-bottom: 3px solid var(--brand); padding-bottom: 10px; margin-bottom: 12px; }
      .top img { max-height: 54px; max-width: 170px; object-fit: contain; }
      .vvb { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 17pt; font-weight: 900; color: #15803d; letter-spacing: -0.02em; }
      .print-bar { display: none; }
      @media screen { .print-bar { display: flex; position: sticky; top: 0; z-index: 9; justify-content: center; gap: 10px; padding: 10px; margin: -14px -14px 14px; background: #111827; color: #fff; font: 600 14px system-ui, sans-serif; align-items: center; flex-wrap: wrap; }
        .print-bar button { font: inherit; font-weight: 800; background: var(--brand); color: #fff; border: 0; border-radius: 8px; padding: 9px 16px; cursor: pointer; } }
      .agent { text-align: right; font-size: 8.5pt; color: #374151; }
      .agent b { font-size: 10.5pt; color: #111827; display: block; }
      h1 { font-size: 17pt; margin: 0 0 2px; color: var(--brand); letter-spacing: -0.01em; }
      .sub { font-size: 8.5pt; color: #6b7280; }
      .sec { border: 1px solid #e5e7eb; border-radius: 8px; padding: 9px 11px; margin-bottom: 9px; break-inside: avoid; page-break-inside: avoid; }
      .sec h2 { font-size: 10.5pt; margin: 0 0 6px; color: var(--brand); text-transform: uppercase; letter-spacing: 0.03em; }
      .row { display: flex; justify-content: space-between; gap: 12px; padding: 2.5px 0; border-bottom: 1px dotted #e5e7eb; }
      .row:last-child { border-bottom: 0; }
      .row span { color: #6b7280; }
      .row b { text-align: right; }
      .row.total { border-top: 1.5px solid #9ca3af; font-size: 10.5pt; padding-top: 5px; }
      .src { font-size: 7.5pt; color: #9ca3af; margin-top: 5px; }
      .price { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; background: color-mix(in srgb, var(--brand) 8%, #fff); border: 1.5px solid var(--brand); border-radius: 8px; padding: 10px 12px; }
      .price .big { font-size: 22pt; font-weight: 900; color: var(--brand); line-height: 1.1; }
      .price .rng { font-size: 9.5pt; color: #374151; }
      table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
      th, td { border-bottom: 1px solid #e5e7eb; padding: 4px 5px; text-align: left; }
      th { color: #6b7280; font-weight: 700; }
      td.n, th.n { text-align: right; }
      .two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
      .fach { max-width: 100%; max-height: 240px; object-fit: contain; border-radius: 6px; }
      .doc-ok { color: #15803d; font-weight: 700; } .doc-no { color: #b45309; font-weight: 700; }
      .notes { white-space: pre-wrap; font-size: 9.5pt; }
      .foot { margin-top: 10px; font-size: 7.5pt; color: #6b7280; border-top: 1px solid #e5e7eb; padding-top: 6px; }
      .muted { color: #6b7280; }
    `;
    const rRow = (k, v) => `<div class="row"><span>${esc(k)}</span><b>${esc(v ?? "—")}</b></div>`;
    const rSec = (title, body, src) => `<div class="sec"><h2>${esc(title)}</h2>${body}${src ? `<div class="src">${esc(src)}</div>` : ""}</div>`;
    // Adapta el HTML del certificado (pensado para pantalla) al papel
    const ceeLine = (k, v) => `<div class="row"><span>${esc(k)}</span><b>${esc(v || "—")}</b></div>`;

    let ceeCache = { key: "", html: "" };
    async function ceeHtml() {
      const key = rcKey();
      if (ceeCache.key === key && ceeCache.html) return ceeCache.html;
      try {
        const html = await Promise.race([VV.ceeReportHtml(ceeLine), new Promise((r) => setTimeout(() => r(""), 12000))]);
        ceeCache = { key, html: html || `<div class="muted">No se pudo consultar el registro de certificados.</div>` };
      } catch (_) {
        ceeCache = { key, html: `<div class="muted">No se pudo consultar el registro de certificados.</div>` };
      }
      return ceeCache.html;
    }

    function buildReportHtml(rc, extra) {
      const S = rcfg.sections;
      const v = valuation(rc);
      const cat = state.catastro;
      const free = currentPlan() === "free";
      const showBrand = !free && agent.show !== false && (agent.name || agent.agency || agent.logo);
      const brand = showBrand && /^#[0-9a-f]{6}$/i.test(agent.color) ? agent.color : VV_GREEN;
      const kindTitle = rc.kind === "comprador" ? "Dossier del inmueble" : rc.kind === "alquiler" ? "Informe de alquiler" : "Informe de valoración";
      const parts = [];
      parts.push(`<div class="top">
        <div>
          ${showBrand && agent.logo ? `<img src="${esc(agent.logo)}" alt="Logo" /><br/>` : ""}
          ${showBrand ? "" : `<div class="vvb">${VV_LOGO_SVG}<span>Viviendia</span></div>`}
          <h1>${esc(kindTitle)}</h1>
          <div class="sub">${esc(state.direccion || "Inmueble")} · ${esc(today())}${rc.client ? ` · Preparado para ${esc(rc.client)}` : ""}</div>
        </div>
        ${showBrand ? "" : `<div class="agent"><b>Viviendia</b>Portal inmobiliario y datos catastrales<br/>${esc(VV_SITE)}</div>`}
        ${showBrand ? `<div class="agent"><b>${esc(agent.name || agent.agency)}</b>${agent.name && agent.agency ? `${esc(agent.agency)}<br/>` : ""}${agent.phone ? `${esc(agent.phone)}<br/>` : ""}${agent.email ? `${esc(agent.email)}<br/>` : ""}${agent.web ? esc(agent.web) : ""}</div>` : ""}
      </div>`);

      if (S.ident) parts.push(rSec("Identificación", `<div class="two">
          ${rRow("Dirección", state.direccion)}${rRow("Referencia catastral", state.rc || "—")}
          ${rRow("Municipio", `${state.municipio || "—"}${state.provincia ? ` (${state.provincia})` : ""}`)}${rRow("Coordenadas", `${(+state.lat).toFixed(5)}, ${(+state.lng).toFixed(5)}`)}
        </div>`));
      if (S.catastro) parts.push(rSec("Datos catastrales", `<div class="two">
          ${rRow("Clase", VV.txt("pubClase"))}${rRow("Uso principal", VV.txt("pubUsoSup"))}
          ${rRow("Superficie construida", VV.txt("pubSupConstruida"))}${rRow("Superficie de la parcela", VV.txt("pubSupParcela"))}
          ${rRow("Año de construcción", VV.txt("pubYear"))}${rRow("Plantas", VV.txt("pubFloors"))}
          ${rRow("Inmuebles / viviendas", VV.txt("pubUnits"))}
        </div>`, "Fuente: Dirección General del Catastro (datos públicos, sin datos protegidos)."));
      if (S.fachada && cat?.building?.hasFachada && state.rc) {
        parts.push(rSec("Fachada", `<img class="fach" src="${esc(VV.CAT_FACHADA_URL + encodeURIComponent(String(state.rc).slice(0, 14)))}" alt="Fachada" onerror="this.closest('.sec').remove()" />`, "Foto: Dirección General del Catastro."));
      }
      if (S.valor) {
        parts.push(rSec("Precio recomendado", v.total ? `
          <div class="price"><div><div class="big">${esc(eur(v.total))}</div><div class="rng">Horquilla: ${esc(eur(v.min))} – ${esc(eur(v.max))}</div><div class="rng" style="font-size:8pt;color:#6b7280;">${esc(v.confText)}</div></div>
          <div class="rng">${esc(eurM2(v.pm2))} × ${esc(fmtInt(Math.round(v.sup)))} m²</div></div>
          <div style="margin-top:7px;">${rRow("Base", `${eurM2(v.basePm2)} · ${v.baseLabel}`)}
          ${v.adjs.map(([l, p]) => rRow(l, `${p > 0 ? "+" : ""}${p} %`)).join("")}
          ${v.adjs.length ? rRow("Ajuste total", `${v.adjTotal > 0 ? "+" : ""}${v.adjTotal} %`) : ""}</div>`
          : `<div class="muted">Faltan datos para calcular el precio (superficie o precio por m²).</div>`,
          "Estimación orientativa preparada por el agente. No es una tasación oficial."));
      }
      if (S.comparables) {
        const c = v.comp;
        parts.push(rSec("Comparables cercanos", c.list.length ? `<table><thead><tr><th>Inmueble</th><th class="n">Dist.</th><th class="n">m²</th><th class="n">Precio</th><th class="n">€/m²</th></tr></thead><tbody>
            ${c.list.map((i) => `<tr><td>${esc(i.title || i.type || "Inmueble")}${i.isDemo || i.demo ? " (ejemplo)" : ""}</td><td class="n">${esc(i.km < 1 ? `${fmtInt(Math.round(i.km * 1000))} m` : `${i.km.toFixed(1).replace(".", ",")} km`)}</td><td class="n">${esc(fmtInt(i.area))}</td><td class="n">${esc(eur(i.price))}</td><td class="n">${esc(fmtInt(Math.round(i.pm2)))}</td></tr>`).join("")}
          </tbody></table><div style="margin-top:5px;">${rRow("Mediana €/m²", eurM2(c.medianPm2))}</div>`
          : `<div class="muted">No hay inmuebles en venta publicados a menos de 3 km.</div>`, "Fuente: anuncios publicados en Viviendia."));
      }
      if (S.mercado) {
        const rows = sameSpot(state.marketReport) ? state.marketReport.rows : [];
        parts.push(rSec("Mercado de la zona", rows.length ? rows.map(([k, val]) => rRow(k, val)).join("") : `<div class="muted">Sin datos de mercado para este punto.</div>`,
          "Fuentes: Ministerio de Vivienda (valor tasado y SERPAVI), INE."));
      }
      if (S.evolucion) {
        const h = sameSpot(state.marketReport) ? state.marketReport.hist : null;
        const chart = h && window.VVChart ? window.VVChart.staticHtml(h, { years: 10 }) : "";
        parts.push(rSec("Evolución del precio (10 años)", chart || `<div class="muted">Sin serie histórica para este punto.</div>`,
          "Fuente: Ministerio de Vivienda y Agenda Urbana, valor tasado medio de vivienda libre (trimestral)."));
      }
      if (S.cee) parts.push(rSec("Certificado energético", extra.cee || `<div class="muted">Consultando…</div>`));
      if (S.afecciones) {
        const af = state.afecciones;
        parts.push(rSec("Afecciones y terreno", af && sameSpot(af) ? af.rows.map(([k, val]) => rRow(k, val)).join("") : `<div class="muted">Sin consultar para este punto.</div>`,
          "Fuentes: MITECO, IGN, Generalitat y otros organismos oficiales."));
      }
      if (S.urbanismo) {
        const af = state.afecciones;
        parts.push(rSec("Urbanismo", af?.urban?.length && sameSpot(af) ? af.urban.map(([k, val]) => rRow(k, val)).join("") : `<div class="muted">Sin datos de planeamiento integrados para esta ubicación.</div>`,
          "Fuente: Mapa Urbanístico de Catalunya. Confirmar con el planeamiento vigente."));
      }
      if (S.entorno) {
        const w = state.walk && Math.abs(state.walk.lat - state.lat) < 1e-6 ? state.walk : null;
        parts.push(rSec("Servicios y distancias", w ? `<div class="two">${w.cards.map(([k, val]) => rRow(k, val)).join("")}</div><div style="margin-top:4px;">${w.distances.map(([k, val]) => rRow(k, val)).join("")}</div>`
          : `<div class="muted">Sin datos del entorno para este punto.</div>`, "Distancias en línea recta. Fuentes: ArcGIS y Guía de Playas (MITECO)."));
      }
      const salePrice = v.total || null;
      if (S.gastos && salePrice) {
        const g = calcGastos({ price: salePrice, ccaa: extra.ccaa, nueva: rc.nueva, itp: rc.itp ?? CCAA[extra.ccaa]?.itp, ajd: rc.ajd ?? CCAA[extra.ccaa]?.ajd,
          notaria: rcfg.notaria, registro: rcfg.registro, gestoria: rcfg.gestoria, tasacion: rcfg.tasacion, hipoteca: rc.hipoteca });
        parts.push(rSec("Gastos de compraventa (comprador)", `${rRow("Precio de compra", eur(salePrice))}${g.rows.map(([k, val]) => rRow(k, eur(val))).join("")}
          <div class="row total"><span>Total gastos</span><b>${esc(eur(g.total))} (${esc(pctTxt(g.pctOfPrice))})</b></div>`,
          `${extra.ccaa}: tipos generales orientativos. Pueden variar según tramos y bonificaciones.`));
      }
      if (S.hipoteca && salePrice) {
        const h = calcHipoteca({ price: salePrice, entradaPct: rcfg.entrada, interes: rcfg.interes, anos: rcfg.anos });
        parts.push(rSec("Simulación de hipoteca", `<div class="two">${rRow("Entrada", `${eur(h.entrada)} (${rcfg.entrada} %)`)}${rRow("Préstamo", eur(h.prestamo))}
          ${rRow("Interés", `${pctTxt(rcfg.interes, 2)} fijo`)}${rRow("Plazo", `${rcfg.anos} años`)}</div>
          <div class="row total"><span>Cuota mensual</span><b>${esc(eur(h.cuota))}</b></div>${rRow("Intereses totales", eur(h.totalIntereses))}`,
          "Simulación orientativa con cuota constante. Las condiciones las fija cada banco."));
      }
      if (S.rentabilidad && salePrice) {
        const alq = num(rc.alquiler) ?? extra.alquiler;
        if (alq) {
          const g = calcGastos({ price: salePrice, ccaa: extra.ccaa, nueva: rc.nueva, itp: rc.itp ?? CCAA[extra.ccaa]?.itp, ajd: rc.ajd ?? CCAA[extra.ccaa]?.ajd,
            notaria: rcfg.notaria, registro: rcfg.registro, gestoria: rcfg.gestoria, tasacion: 0, hipoteca: false });
          const r = calcRentabilidad({ price: salePrice, gastosCompra: g.total, alquiler: alq, comunidad: rcfg.comunidad, ibi: rcfg.ibi, seguro: rcfg.seguro });
          parts.push(rSec("Rentabilidad como inversión", `<div class="two">${rRow("Alquiler estimado", `${eur(alq)}/mes`)}${rRow("Inversión total", eur(r.inversion))}
            ${rRow("Ingresos al año", eur(r.ingresos))}${rRow("Gastos al año", eur(r.gastos))}</div>
            <div class="row total"><span>Rentabilidad bruta / neta</span><b>${esc(pctTxt(r.bruta))} / ${esc(pctTxt(r.neta))}</b></div>${rRow("Años de alquiler para pagar el precio (PER)", r.per ? r.per.toFixed(1).replace(".", ",") : "—")}`,
            "Gastos: comunidad, IBI, seguro y un 10 % de los ingresos para vacíos y mantenimiento. Sin impuestos sobre la renta."));
        }
      }
      if (S.docs) {
        parts.push(rSec("Documentación para vender", `<div class="two">${DOCS.map(([k, l]) => `<div class="row"><span>${esc(l)}</span><b class="${rc.docs[k] ? "doc-ok" : "doc-no"}">${rc.docs[k] ? "✓ Aportado" : "Pendiente"}</b></div>`).join("")}</div>`));
      }
      if (S.notas && rc.notes?.trim()) parts.push(rSec("Notas del agente", `<div class="notes">${esc(rc.notes)}</div>`));
      parts.push(`<div class="foot">Datos procedentes de fuentes oficiales públicas (Catastro, Ministerio de Vivienda, INE, MITECO, IGN). La valoración es una estimación orientativa y no sustituye a una tasación homologada. Generado con Viviendia el ${esc(today())}.${showBrand ? "" : ` · ${esc(VV_SITE)}`}</div>`);
      return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(kindTitle)} ${esc(state.rc || "")}</title>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet">
        <style>:root{--brand:${brand};}${REPORT_CSS} h1,h2,h3{font-family:"Space Grotesk",Inter,sans-serif;letter-spacing:-0.01em}</style></head><body><div class="paper">${parts.join("")}</div></body></html>`;
    }

    // ---------------------------------------------------------------- informe: constructor
    async function resizeLogo(file) {
      const dataUrl = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = dataUrl; });
      const scale = Math.min(1, 360 / img.width, 140 / img.height);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/png");
    }

    async function openReport() {
      if (!state.catastro) { showToast("Primero abre la ficha de una parcela"); return; }
      const rc = getRc();
      const extra = { cee: "", ccaa: "Cataluña", alquiler: null };
      const v0 = valuation(rc);
      if (rc.sup == null && v0.sup) rc.sup = Math.round(v0.sup);
      const rentRate = state.rentEst?.rate;
      extra.alquiler = rentRate && v0.sup ? Math.round((rentRate * v0.sup) / 10) * 10 : null;

      const secChecks = SECTIONS.map(([k, label]) => `<label class="pro-check"><input type="checkbox" data-sec="${k}" ${rcfg.sections[k] ? "checked" : ""}/> ${esc(label)}</label>`).join("");
      const adjChecks = ADJ.map(([k, label]) => `<label class="pro-check"><input type="checkbox" data-adj="${k}" ${rc.adj[k] ? "checked" : ""}/> ${esc(label)}
        <input class="pro-input pct" type="number" step="1" data-adjpct="${k}" value="${esc(rcfg.adjPct[k])}" aria-label="% ${esc(label)}"/></label>`).join("");
      const docChecks = DOCS.map(([k, label]) => `<label class="pro-check"><input type="checkbox" data-doc="${k}" ${rc.docs[k] ? "checked" : ""}/> ${esc(label)}</label>`).join("");

      const box = openModal(`${head("📄 Informe para el cliente", "Elige qué incluir; la vista previa se actualiza al momento",
        `<button type="button" class="pro-btn primary" id="rbPrint">⬇️ Descargar PDF</button>`)}
        <div class="pro-body" style="padding-bottom:10px;">
          <div class="rb-tabs" style="margin-bottom:8px;"><button type="button" class="of-tab active" data-rbview="config">⚙️ Configurar</button><button type="button" class="of-tab" data-rbview="preview">👁 Vista previa</button></div>
          <div class="rb-layout" data-view="config">
            <div class="rb-side">
              <div class="pro-card">
                <h3>Tipo de informe</h3>
                <div class="pro-grid2">
                  <label class="pro-field">Para
                    <select id="rbKind"><option value="venta">Propietario (valoración)</option><option value="comprador">Comprador (dossier)</option><option value="alquiler">Alquiler</option></select></label>
                  <label class="pro-field">Nombre del cliente<input id="rbClient" value="${esc(rc.client)}" placeholder="Opcional" /></label>
                </div>
              </div>
              <div class="pro-card">
                <h3>Qué incluir</h3>
                <div class="rb-quick"><button type="button" class="pro-btn sm ghost" data-quick="all">Todo</button><button type="button" class="pro-btn sm ghost" data-quick="basic">Lo básico</button><button type="button" class="pro-btn sm ghost" data-quick="none">Nada</button></div>
                <div class="rb-sections">${secChecks}</div>
              </div>
              <div class="pro-card">
                <h3>Precio recomendado</h3>
                <div class="pro-grid2">
                  <label class="pro-field">Base del precio
                    <select id="rbBase">
                      <option value="zona">Zona: ${esc(eurM2(v0.zonePm2))}</option>
                      <option value="comparables" ${v0.comp.medianPm2 ? "" : "disabled"}>Comparables: ${esc(eurM2(v0.comp.medianPm2))}</option>
                      <option value="manual">Introducir €/m²</option>
                    </select></label>
                  <label class="pro-field">€/m² (manual)<input id="rbPm2" inputmode="decimal" value="${esc(rc.pm2 ?? "")}" placeholder="${esc(v0.zonePm2 ? Math.round(v0.zonePm2) : "")}" /></label>
                  <label class="pro-field">Superficie (m²)<input id="rbSup" inputmode="decimal" value="${esc(rc.sup ?? "")}" /></label>
                  <label class="pro-field">Horquilla ±% <small>(vacío = automática)</small><input id="rbRange" type="number" min="0" max="30" value="${esc(rcfg.range ?? "")}" placeholder="Auto: ±${esc(v0.conf.pct)} %" /></label>
                </div>
                <div class="pro-muted">Ajustes (marca los que aplican; el % es editable):</div>
                <div>${adjChecks}</div>
                <div class="rb-result" id="rbResult"></div>
              </div>
              <details class="pro-card">
                <summary>Gastos, hipoteca y rentabilidad</summary>
                <div class="pro-grid2">
                  <label class="pro-check"><input type="checkbox" id="rbNueva" ${rc.nueva ? "checked" : ""}/> Obra nueva (IVA)</label>
                  <label class="pro-check"><input type="checkbox" id="rbHip" ${rc.hipoteca ? "checked" : ""}/> Con hipoteca</label>
                  <label class="pro-field">ITP %<input id="rbItp" inputmode="decimal" placeholder="auto" value="${esc(rc.itp ?? "")}" /></label>
                  <label class="pro-field">AJD %<input id="rbAjd" inputmode="decimal" placeholder="auto" value="${esc(rc.ajd ?? "")}" /></label>
                  <label class="pro-field">Entrada %<input data-cfg="entrada" inputmode="decimal" value="${esc(rcfg.entrada)}" /></label>
                  <label class="pro-field">Interés %<input data-cfg="interes" inputmode="decimal" value="${esc(rcfg.interes)}" /></label>
                  <label class="pro-field">Años<input data-cfg="anos" inputmode="numeric" value="${esc(rcfg.anos)}" /></label>
                  <label class="pro-field">Alquiler €/mes<input id="rbAlq" inputmode="decimal" value="${esc(rc.alquiler ?? "")}" placeholder="${esc(extra.alquiler ?? "")}" /></label>
                  <label class="pro-field">Comunidad €/mes<input data-cfg="comunidad" inputmode="decimal" value="${esc(rcfg.comunidad)}" /></label>
                  <label class="pro-field">IBI €/año<input data-cfg="ibi" inputmode="decimal" value="${esc(rcfg.ibi)}" /></label>
                </div>
                <div class="pro-muted" id="rbCcaa"></div>
              </details>
              <details class="pro-card">
                <summary>Documentación aportada</summary>
                <div>${docChecks}</div>
              </details>
              <div class="pro-card">
                <h3>Notas para el cliente</h3>
                <label class="pro-field"><textarea id="rbNotes" placeholder="Ej.: piso muy luminoso, finca con ascensor nuevo, posibilidad de negociar…">${esc(rc.notes)}</textarea></label>
              </div>
              <details class="pro-card" ${agent.name || agent.agency ? "" : "open"}>
                <summary>Tu marca en el informe</summary>
                ${currentPlan() === "free" ? `<div class="pro-warn">Con el plan Gratis el informe sale con el nombre y el logo de Viviendia. Para poner tu marca: <a href="#" id="rbPlans">ver planes</a></div>` : ""}
                <label class="pro-check"><input type="checkbox" id="agShow" ${agent.show !== false ? "checked" : ""}/> Mostrar mi logo y mis datos</label>
                <div class="pro-grid2">
                  <label class="pro-field">Nombre<input data-ag="name" value="${esc(agent.name)}" /></label>
                  <label class="pro-field">Inmobiliaria<input data-ag="agency" value="${esc(agent.agency)}" /></label>
                  <label class="pro-field">Teléfono<input data-ag="phone" value="${esc(agent.phone)}" inputmode="tel" /></label>
                  <label class="pro-field">Email<input data-ag="email" value="${esc(agent.email)}" inputmode="email" /></label>
                  <label class="pro-field">Web<input data-ag="web" value="${esc(agent.web)}" /></label>
                  <label class="pro-field">Color<input type="color" data-ag="color" value="${esc(agent.color || "#6d28d9")}" /></label>
                </div>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <label class="pro-btn sm ghost" style="cursor:pointer;">🖼 Subir logo<input type="file" accept="image/*" id="agLogo" hidden /></label>
                  ${agent.logo ? `<img class="rb-logo-prev" src="${esc(agent.logo)}" alt="Logo" /><button type="button" class="pro-btn sm danger" id="agLogoDel">Quitar</button>` : `<span class="pro-muted">PNG o JPG; se reduce automáticamente.</span>`}
                </div>
              </details>
            </div>
            <div class="rb-preview"><iframe id="rbFrame" title="Vista previa del informe"></iframe></div>
          </div>
        </div>`, { wide: true });

      $("#rbKind", box).value = rc.kind || "venta";
      $("#rbBase", box).value = rc.base === "comparables" && !v0.comp.medianPm2 ? "zona" : (rc.base || "zona");

      const frame = $("#rbFrame", box);
      const render = () => {
        const v = valuation(rc);
        const res = $("#rbResult", box);
        if (res) res.innerHTML = v.total
          ? `<div class="pro-muted">${esc(eurM2(v.basePm2))} ${v.adjTotal ? `${v.adjTotal > 0 ? "+" : ""}${v.adjTotal} %` : ""} → ${esc(eurM2(v.pm2))}</div><div class="pro-big">${esc(eur(v.total))}</div><div class="pro-muted">Horquilla ${esc(eur(v.min))} – ${esc(eur(v.max))}</div><div class="pro-muted conf-${esc(v.conf.level)}">${esc(v.confText)}</div>`
          : `<div class="pro-muted">Indica la superficie y un precio por m² para calcular el precio.</div>`;
        const ccaaEl = $("#rbCcaa", box);
        if (ccaaEl) ccaaEl.textContent = `${extra.ccaa}: ITP ${pctTxt(rc.itp ?? CCAA[extra.ccaa]?.itp)} · AJD ${pctTxt(rc.ajd ?? CCAA[extra.ccaa]?.ajd)} (tipos generales orientativos).`;
        const html = buildReportHtml(rc, extra);
        const y = frame.contentWindow?.scrollY || 0;
        frame.onload = () => { try { window.VVIcons?.apply(frame.contentDocument); } catch (_) {} };
        frame.srcdoc = html;
        frame.onload = () => { try { frame.contentWindow.scrollTo(0, y); } catch (_) { /* nada */ } };
      };
      const renderSoon = debounce(render, 200);
      const persist = () => { saveRc(rc); saveCfg(); renderSoon(); };

      box.addEventListener("input", (e) => {
        const t = e.target;
        if (t.dataset.sec) rcfg.sections[t.dataset.sec] = t.checked;
        else if (t.dataset.adj) rc.adj[t.dataset.adj] = t.checked;
        else if (t.dataset.adjpct) rcfg.adjPct[t.dataset.adjpct] = num(t.value) ?? 0;
        else if (t.dataset.doc) rc.docs[t.dataset.doc] = t.checked;
        else if (t.dataset.cfg) rcfg[t.dataset.cfg] = num(t.value) ?? rcfg[t.dataset.cfg];
        else if (t.dataset.ag) { saveAgent({ [t.dataset.ag]: t.value }); }
        else if (t.id === "agShow") saveAgent({ show: t.checked });
        else if (t.id === "rbKind") rc.kind = t.value;
        else if (t.id === "rbClient") rc.client = t.value;
        else if (t.id === "rbBase") rc.base = t.value;
        else if (t.id === "rbPm2") { rc.pm2 = t.value; if (t.value) { rc.base = "manual"; $("#rbBase", box).value = "manual"; } }
        else if (t.id === "rbSup") rc.sup = t.value;
        else if (t.id === "rbRange") rcfg.range = num(t.value);
        else if (t.id === "rbNueva") rc.nueva = t.checked;
        else if (t.id === "rbHip") rc.hipoteca = t.checked;
        else if (t.id === "rbItp") rc.itp = num(t.value);
        else if (t.id === "rbAjd") rc.ajd = num(t.value);
        else if (t.id === "rbAlq") rc.alquiler = t.value;
        else if (t.id === "rbNotes") rc.notes = t.value;
        else return;
        persist();
      });
      box.addEventListener("change", (e) => { if (e.target.tagName === "SELECT") box.dispatchEvent(new Event("input", { bubbles: true })); });
      $("#rbKind", box).addEventListener("change", (e) => { rc.kind = e.target.value; persist(); });
      $("#rbBase", box).addEventListener("change", (e) => { rc.base = e.target.value; persist(); });
      $$("[data-quick]", box).forEach((b) => b.addEventListener("click", () => {
        const q = b.dataset.quick;
        SECTIONS.forEach(([k]) => { rcfg.sections[k] = q === "all" ? true : q === "basic" ? BASIC.includes(k) : false; });
        $$("[data-sec]", box).forEach((c) => { c.checked = rcfg.sections[c.dataset.sec]; });
        persist();
      }));
      $$("[data-rbview]", box).forEach((b) => b.addEventListener("click", () => {
        $(".rb-layout", box).dataset.view = b.dataset.rbview;
        $$("[data-rbview]", box).forEach((x) => x.classList.toggle("active", x === b));
        if (b.dataset.rbview === "preview") render();
      }));
      $("#agLogo", box)?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try { saveAgent({ logo: await resizeLogo(f), show: true }); showToast("Logo guardado"); closeModal(); openReport(); }
        catch (_) { showToast("No se pudo leer la imagen"); }
      });
      $("#agLogoDel", box)?.addEventListener("click", () => { saveAgent({ logo: "" }); closeModal(); openReport(); });
      $("#rbPlans", box)?.addEventListener("click", (e) => { e.preventDefault(); window.VVPro?.openOffice?.("plan"); });
      $("#rbPrint", box).addEventListener("click", async () => {
        // La ventana se abre en el mismo clic: si se abre después de esperar, el navegador la bloquea
        const win = window.open("", "_blank");
        if (win) win.document.write(`<p style="font:16px system-ui,sans-serif;padding:24px;">Preparando el informe…</p>`);
        if (rcfg.sections.cee && !extra.cee) {
          showToast("Esperando el certificado energético…");
          extra.cee = await Promise.race([ceeHtml().catch(() => ""), new Promise((r) => setTimeout(() => r(""), 6000))]);
        }
        render();
        const html = buildReportHtml(rc, extra);
        window.VVPro?.logEvent?.({ kind: "informe", title: `Informe · ${state.direccion || getRc() || "parcela"}`, text: getRc() || "" });
        if (win && !win.closed) printInWindow(win, html);
        else { showToast("Tu navegador bloqueó la ventana del informe: se imprime desde aquí"); setTimeout(() => printFrame(frame), 400); }
      });

      render();
      provCcaa().then(({ ccaa }) => { extra.ccaa = ccaa; render(); });
      ceeHtml().then((h) => { extra.cee = h; render(); });
    }

    function printInWindow(win, html) {
      const bar = `<div class="print-bar"><span>Para guardarlo en PDF, elige «Guardar como PDF» en la ventana de imprimir.</span><button type="button" onclick="window.print()">🖨️ Imprimir o guardar en PDF</button></div>`;
      // Imprime cuando han cargado las imágenes (logo, fachada) o, como mucho, a los 5 s
      const auto = `<script>(function(){var done=false;function go(){if(done)return;done=true;setTimeout(function(){try{window.focus();window.print();}catch(e){}},300);}
        var p=[].slice.call(document.images).filter(function(i){return !i.complete;});var n=p.length;if(!n)return go();
        p.forEach(function(i){i.addEventListener("load",function(){if(--n<=0)go();});i.addEventListener("error",function(){if(--n<=0)go();});});setTimeout(go,5000);})();<\/script>`;
      const doc = html.replace("<body>", `<body>${bar}`).replace("</body>", `${auto}</body>`);
      win.document.open();
      win.document.write(doc);
      win.document.close();
      try { window.VVIcons?.apply(win.document); } catch (_) {}
    }

    function printFrame(frame) {
      const w = frame.contentWindow;
      if (!w) return;
      const imgs = [...(w.document?.images || [])];
      Promise.race([
        Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; })))),
        new Promise((r) => setTimeout(r, 4000))
      ]).then(() => { try { w.focus(); w.print(); } catch (_) { showToast("Tu navegador no permite imprimir desde aquí"); } });
    }

    // ---------------------------------------------------------------- calculadoras (ventana)
    async function openCalculators(tab = "gastos", opts = {}) {
      const v = !opts.price && state.catastro ? valuation(getRc()) : null;
      let ccaa = opts.ccaa || "Cataluña";
      if (!opts.ccaa && opts.prov && window.VVMortgage) ccaa = window.VVMortgage.ccaaOfProv(opts.prov) || ccaa;
      else if (!opts.ccaa && state.lat) ccaa = (await provCcaa()).ccaa;
      const price0 = Math.round(+opts.price || v?.total || 300000);
      const alq0 = state.rentEst?.rate && v?.sup ? Math.round((state.rentEst.rate * v.sup) / 10) * 10 : 1100;
      const ccaaOpts = Object.keys(CCAA).map((k) => `<option ${k === ccaa ? "selected" : ""}>${esc(k)}</option>`).join("");
      const box = openModal(`${head("🧮 Calculadoras", opts.title ? `Con el precio de: ${opts.title}` : "Para responder al momento a compradores e inversores")}
        <div class="of-tabs"><button type="button" class="of-tab" data-ct="gastos">Gastos de compraventa</button><button type="button" class="of-tab" data-ct="hipoteca">Hipoteca</button><button type="button" class="of-tab" data-ct="rent">Rentabilidad</button></div>
        <div class="pro-body">
          <div data-cpane="gastos" class="pro-card">
            <div class="pro-grid3">
              <label class="pro-field">Precio (€)<input id="cgPrice" inputmode="decimal" value="${price0}" /></label>
              <label class="pro-field">Comunidad autónoma<select id="cgCcaa">${ccaaOpts}</select></label>
              <label class="pro-field">Tipo<select id="cgNueva"><option value="0">Segunda mano (ITP)</option><option value="1" ${opts.nueva ? "selected" : ""}>Obra nueva (IVA + AJD)</option></select></label>
              <label class="pro-field">ITP %<input id="cgItp" inputmode="decimal" /></label>
              <label class="pro-field">AJD %<input id="cgAjd" inputmode="decimal" /></label>
              <label class="pro-field">Hipoteca<select id="cgHip"><option value="1">Sí</option><option value="0">No</option></select></label>
              <label class="pro-field">Notaría €<input id="cgNot" inputmode="decimal" placeholder="según arancel" /></label>
              <label class="pro-field">Registro €<input id="cgReg" inputmode="decimal" placeholder="según arancel" /></label>
              <label class="pro-field">Gestoría €<input id="cgGes" inputmode="decimal" value="${rcfg.gestoria}" /></label>
            </div>
            <div id="cgOut"></div>
            <div class="pro-muted">Tipos generales orientativos de cada comunidad; hay tipos reducidos (jóvenes, familia numerosa, vivienda habitual…) y tramos. El vendedor paga la plusvalía municipal y, si la hay, la cancelación de su hipoteca.</div>
          </div>
          <div data-cpane="hipoteca" class="pro-card" hidden>
            <div id="chWidget"></div>
          </div>
          <div data-cpane="rent" class="pro-card" hidden>
            <div class="pro-grid3">
              <label class="pro-field">Precio (€)<input id="crPrice" inputmode="decimal" value="${price0}" /></label>
              <label class="pro-field">Alquiler €/mes<input id="crAlq" inputmode="decimal" value="${alq0}" /></label>
              <label class="pro-field">Gastos de compra €<input id="crGc" inputmode="decimal" value="${Math.round(price0 * 0.12)}" /></label>
              <label class="pro-field">Comunidad €/mes<input id="crCom" inputmode="decimal" value="${rcfg.comunidad}" /></label>
              <label class="pro-field">IBI €/año<input id="crIbi" inputmode="decimal" value="${rcfg.ibi}" /></label>
              <label class="pro-field">Seguro €/año<input id="crSeg" inputmode="decimal" value="${rcfg.seguro}" /></label>
              <label class="pro-field">Vacíos %<input id="crVac" inputmode="decimal" value="5" /></label>
              <label class="pro-field">Mantenimiento %<input id="crMan" inputmode="decimal" value="5" /></label>
            </div>
            <div id="crOut"></div>
          </div>
        </div>`);
      const g = (id) => num($(`#${id}`, box)?.value);
      const recalc = () => {
        const c = $("#cgCcaa", box).value;
        $("#cgItp", box).placeholder = String(CCAA[c].itp).replace(".", ",");
        $("#cgAjd", box).placeholder = String(CCAA[c].ajd).replace(".", ",");
        const M = window.VVMortgage, pz = g("cgPrice") || 0;
        const autoNot = M ? Math.round(M.notaria(pz)) : rcfg.notaria, autoReg = M ? Math.round(M.registro(pz)) : rcfg.registro;
        $("#cgNot", box).placeholder = `${autoNot} (arancel)`; $("#cgReg", box).placeholder = `${autoReg} (arancel)`;
        const gg = calcGastos({ price: pz, ccaa: c, nueva: $("#cgNueva", box).value === "1", itp: g("cgItp") ?? CCAA[c].itp, ajd: g("cgAjd") ?? CCAA[c].ajd,
          notaria: g("cgNot") ?? autoNot, registro: g("cgReg") ?? autoReg, gestoria: g("cgGes") || 0, tasacion: rcfg.tasacion, hipoteca: $("#cgHip", box).value === "1" });
        $("#cgOut", box).innerHTML = gg.rows.map(([k, val]) => `<div class="pro-row"><span>${esc(k)}</span><strong>${esc(eur(val))}</strong></div>`).join("")
          + `<div class="pro-row total"><span>Total gastos</span><strong>${esc(eur(gg.total))} · ${esc(pctTxt(gg.pctOfPrice))}</strong></div>`
          + `<div class="pro-row"><span>Total a pagar (precio + gastos)</span><strong>${esc(eur((g("cgPrice") || 0) + gg.total))}</strong></div>`;
        const r = calcRentabilidad({ price: g("crPrice") || 0, gastosCompra: g("crGc") || 0, alquiler: g("crAlq") || 0, comunidad: g("crCom") || 0, ibi: g("crIbi") || 0, seguro: g("crSeg") || 0, vacioPct: g("crVac") ?? 5, mantPct: g("crMan") ?? 5 });
        $("#crOut", box).innerHTML = `<div class="pro-row total"><span>Rentabilidad bruta</span><strong>${esc(pctTxt(r.bruta))}</strong></div>
          <div class="pro-row total"><span>Rentabilidad neta</span><strong>${esc(pctTxt(r.neta))}</strong></div>
          <div class="pro-row"><span>Inversión total</span><strong>${esc(eur(r.inversion))}</strong></div>
          <div class="pro-row"><span>Ingresos / gastos al año</span><strong>${esc(eur(r.ingresos))} / ${esc(eur(r.gastos))}</strong></div>
          <div class="pro-row"><span>PER (años de alquiler)</span><strong>${r.per ? esc(r.per.toFixed(1).replace(".", ",")) : "—"}</strong></div>`;
      };
      box.addEventListener("input", (e) => { if (!e.target.closest("#chWidget")) recalc(); });
      box.addEventListener("change", (e) => { if (!e.target.closest("#chWidget")) recalc(); });
      if (window.VVMortgage) window.VVMortgage.mount($("#chWidget", box), { price: price0, ccaa, nueva: !!opts.nueva, listing: !!opts.listing });
      else $("#chWidget", box).textContent = "No se pudo cargar la calculadora.";
      const showTab = (t) => {
        $$("[data-ct]", box).forEach((b) => b.classList.toggle("active", b.dataset.ct === t));
        $$("[data-cpane]", box).forEach((p) => { p.hidden = p.dataset.cpane !== t; });
      };
      $$("[data-ct]", box).forEach((b) => b.addEventListener("click", () => showTab(b.dataset.ct)));
      showTab(tab);
      recalc();
    }

    window.VVPro = { openReport, openCalculators, _internals: { calcGastos, calcHipoteca, calcRentabilidad, comparables, valuation, buildReportHtml, CCAA }, _ui: { openModal, closeModal, head, requirePro: (n) => requirePro(n) } };
    const P = { VV, CFG, $, $$, LS, num, eur, eurM2, pctTxt, uid, norm, today, debounce, distKm, median, openModal, closeModal, head,
      currentPlan, requirePro, PLAN_NAMES, Store, storageNote, useRemote, checkMissing, loadRemoteProfile, saveAgent, getAgent: () => agent,
      comparables, openReport, openCalculators, DOCS, getSubscription: () => subscription, startTrial, trialAvailable, valuation, getRc, sameSpot, VV_LOGO_SVG, printInWindow, VV_GREEN, VV_SITE };
    window.VVPro._p = P;
    window.__vvProPart2?.(P);
    window.__vvProPart3?.(P);
    window.__vvProPart4?.(P);
  }

  // La parte 2 (oficina, prospección, plan) se registra abajo y se ejecuta en boot()
  if (window.VV) setTimeout(boot, 0);
  else document.addEventListener("vv:ready", () => setTimeout(boot, 0), { once: true });

  // =========================================================================
  // Parte 2: oficina (cartera, compradores, contactos), prospección y plan
  // =========================================================================
  window.__vvProPart2 = function (P) {
    const { VV, CFG, $, $$, LS, num, eur, uid, norm, debounce, distKm, openModal, closeModal, head,
      currentPlan, requirePro, PLAN_NAMES, Store, storageNote, useRemote, loadRemoteProfile, saveAgent, getAgent, DOCS } = P;
    const { state, esc, fmtInt, showToast } = VV;

    const STATUS = [["captacion", "Captación"], ["encargo", "Encargo firmado"], ["en_venta", "En venta"], ["reservado", "Reservado"], ["vendido", "Vendido"], ["descartado", "Descartado"]];
    const statusLabel = (s) => (STATUS.find(([k]) => k === s) || STATUS[0])[1];
    const TYPES = ["Cualquiera", "Piso", "Casa o chalet", "Ático", "Local o nave", "Terreno"];
    const isDemoListing = (i) => String(i?.id || "").startsWith("viv-");
    const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("es-ES") : "");
    const tel = (p) => String(p || "").replace(/[^\d+]/g, "");

    // ---------- ir a una parcela del mapa y esperar a que cargue su ficha ----------
    async function goToParcel(lat, lng, rc) {
      closeModal();
      if (state.mode !== "data") VV.setAppMode("data");
      await new Promise((r) => setTimeout(r, 150));
      VV.inspectPointData(+lat, +lng, rc ? String(rc).slice(0, 14) : "");
      VV.setDataPopupVisible?.(true);
    }
    async function waitForFicha(rc, ms = 15000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if (state.catastro && (!rc || String(state.rc || "").slice(0, 14) === String(rc).slice(0, 14))) return true;
        await new Promise((r) => setTimeout(r, 300));
      }
      return false;
    }

    // ---------- cartera ----------
    async function saveCurrentToCartera() {
      if (!requirePro("Cartera de inmuebles")) return;
      if (!state.catastro) { showToast("Abre primero la ficha de una parcela"); return; }
      const all = await Store.list("crm_properties").catch(() => []);
      const rc = state.rc ? String(state.rc) : "";
      const dup = rc && all.find((p) => String(p.rc || "") === rc);
      if (dup) { showToast("Este inmueble ya está en tu cartera"); openOffice("cartera"); return; }
      await Store.save("crm_properties", {
        rc, address: state.direccion || "", municipio: state.municipio || "", lat: +state.lat, lng: +state.lng,
        status: "captacion", sup: state.valSup > 0 ? Math.round(state.valSup) : null, price: null,
        owner_name: "", owner_phone: "", notes: "", docs: {}
      });
      showToast("💼 Guardado en tu cartera (Captación)");
      updateNavBadge();
    }

    function propertyForm(p = {}) {
      const st = STATUS.map(([k, l]) => `<option value="${k}" ${p.status === k ? "selected" : ""}>${esc(l)}</option>`).join("");
      const docs = DOCS.map(([k, l]) => `<label class="pro-check"><input type="checkbox" data-pdoc="${k}" ${p.docs?.[k] ? "checked" : ""}/> ${esc(l)}</label>`).join("");
      return `<form class="pro-card" id="ofPropForm">
        <h3>${p.id ? "Editar inmueble" : "Nuevo inmueble"}</h3>
        <div class="pro-grid2">
          <label class="pro-field">Dirección<input name="address" value="${esc(p.address || "")}" required /></label>
          <label class="pro-field">Municipio<input name="municipio" value="${esc(p.municipio || "")}" /></label>
          <label class="pro-field">Referencia catastral<input name="rc" value="${esc(p.rc || "")}" maxlength="20" /></label>
          <label class="pro-field">Estado<select name="status">${st}</select></label>
          <label class="pro-field">Precio (€)<input name="price" inputmode="decimal" value="${esc(p.price ?? "")}" /></label>
          <label class="pro-field">Superficie (m²)<input name="sup" inputmode="decimal" value="${esc(p.sup ?? "")}" /></label>
          <label class="pro-field">Propietario<input name="owner_name" value="${esc(p.owner_name || "")}" /></label>
          <label class="pro-field">Teléfono del propietario<input name="owner_phone" value="${esc(p.owner_phone || "")}" inputmode="tel" /></label>
          <label class="pro-field">Honorarios (% del precio)<input name="commission_pct" inputmode="decimal" value="${esc(p.docs?.commission_pct ?? "")}" placeholder="3" /></label>
        </div>
        <label class="pro-field">Notas<textarea name="notes">${esc(p.notes || "")}</textarea></label>
        <details><summary class="pro-muted" style="cursor:pointer;">Documentación aportada</summary><div class="of-docs">${docs}</div></details>
        <div class="of-item-actions"><button type="submit" class="pro-btn primary">Guardar</button><button type="button" class="pro-btn ghost" data-of-back>Cancelar</button></div>
        <div class="pro-muted">Los datos del propietario son personales: trátalos según el RGPD y solo con su consentimiento.</div>
      </form>`;
    }

    // ---------- compradores y coincidencias ----------
    function buyerMatches(b) {
      let items = [];
      try { items = VV.getAllListings() || []; } catch (_) { items = []; }
      const zones = String(b.zones || "").split(",").map(norm).filter(Boolean);
      return items.filter((i) => {
        if (i.op !== (b.op || "comprar")) return false;
        if (b.type && b.type !== "Cualquiera" && i.type !== b.type) return false;
        if (b.max_price && i.price > b.max_price) return false;
        if (b.min_area && i.area < b.min_area) return false;
        if (b.min_rooms && (i.rooms || 0) < b.min_rooms) return false;
        if (zones.length) {
          const hay = norm(`${i.city} ${i.zone} ${i.province}`);
          if (!zones.some((z) => hay.includes(z))) return false;
        }
        return true;
      });
    }
    const newMatches = (b) => buyerMatches(b).filter((i) => !(b.seen_ids || []).includes(String(i.id)));

    function buyerForm(b = {}) {
      const types = TYPES.map((t) => `<option ${b.type === t ? "selected" : ""}>${esc(t)}</option>`).join("");
      return `<form class="pro-card" id="ofBuyerForm">
        <h3>${b.id ? "Editar comprador" : "Nuevo comprador"}</h3>
        <div class="pro-grid2">
          <label class="pro-field">Nombre<input name="name" value="${esc(b.name || "")}" required /></label>
          <label class="pro-field">Teléfono<input name="phone" value="${esc(b.phone || "")}" inputmode="tel" /></label>
          <label class="pro-field">Email<input name="email" value="${esc(b.email || "")}" inputmode="email" /></label>
          <label class="pro-field">Busca<select name="op"><option value="comprar" ${b.op !== "alquilar" ? "selected" : ""}>Comprar</option><option value="alquilar" ${b.op === "alquilar" ? "selected" : ""}>Alquilar</option></select></label>
          <label class="pro-field">Tipo<select name="type">${types}</select></label>
          <label class="pro-field">Zonas (separadas por comas)<input name="zones" value="${esc(b.zones || "")}" placeholder="Alella, El Masnou" /></label>
          <label class="pro-field">Precio máximo (€)<input name="max_price" inputmode="decimal" value="${esc(b.max_price ?? "")}" /></label>
          <label class="pro-field">Superficie mínima (m²)<input name="min_area" inputmode="decimal" value="${esc(b.min_area ?? "")}" /></label>
          <label class="pro-field">Habitaciones mínimas<input name="min_rooms" inputmode="numeric" value="${esc(b.min_rooms ?? "")}" /></label>
        </div>
        <label class="pro-field">Notas<textarea name="notes">${esc(b.notes || "")}</textarea></label>
        <label class="pro-check" style="margin-top:6px;"><input type="checkbox" name="alert_email" ${b.alert_email ? "checked" : ""}/> Enviarle por email los inmuebles nuevos que encajen</label>
        <div class="pro-muted" style="margin:0 0 8px 26px;">Solo si el comprador te ha dado permiso. Cada email lleva un enlace para darse de baja.${CFG.alertsEnabled ? "" : " Los envíos automáticos se activan siguiendo AVISOS.md; mientras tanto puedes enviarlos tú con «✉️ Enviar por email»."}</div>
        <div class="of-item-actions"><button type="submit" class="pro-btn primary">Guardar</button><button type="button" class="pro-btn ghost" data-of-back>Cancelar</button></div>
      </form>`;
    }

    // ---------- oficina ----------
    let officeTab = "resumen";
    let cache = { props: [], buyers: [], leads: [], events: [] };
    // ---------- agenda e historial ----------
    const EV_KINDS = [["visita", "🏠 Visita"], ["llamada", "📞 Llamada"], ["nota", "📝 Nota"], ["precio", "💶 Cambio de precio"], ["estado", "🔄 Cambio de estado"], ["email", "✉️ Email"], ["hoja", "✍️ Hoja de visita"], ["informe", "📄 Informe"], ["carta", "✉️ Cartas"], ["documento", "🖋️ Documento"]];
    const evIcon = (k) => (EV_KINDS.find(([x]) => x === k) || EV_KINDS[2])[1].split(" ")[0];
    const evLabel = (k) => (EV_KINDS.find(([x]) => x === k) || EV_KINDS[2])[1].slice(3);
    const pad2 = (n) => String(n).padStart(2, "0");
    const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
    const hhmm = (d) => { const x = new Date(d); return `${pad2(x.getHours())}:${pad2(x.getMinutes())}`; };
    const isAppt = (e) => e.kind === "visita" || e.kind === "llamada";
    const propName = (id) => cache.props.find((p) => p.id === id)?.address || "";
    const buyerName = (id) => cache.buyers.find((b) => b.id === id)?.name || "";
    function dayTitle(k) {
      const t = dayKey(Date.now()), tm = dayKey(Date.now() + 86400000);
      if (k === t) return "Hoy";
      if (k === tm) return "Mañana";
      const [y, m, d] = k.split("-").map(Number);
      return new Date(y, m - 1, d).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    }
    async function logEvent(ev) {
      try { await Store.save("crm_events", { kind: "nota", at: new Date().toISOString(), title: "", text: "", done: true, property_id: null, buyer_id: null, duration: null, ...ev }); }
      catch (err) { console.warn("No se pudo guardar el historial", err); }
    }
    function icsFor(e) {
      const st = new Date(e.at), en = new Date(st.getTime() + (e.duration || 30) * 60000);
      const f = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
      const escI = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
      const loc = propName(e.property_id);
      const desc = [buyerName(e.buyer_id) ? `Comprador: ${buyerName(e.buyer_id)}` : "", e.text].filter(Boolean).join("\n");
      const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Viviendia//Agenda//ES", "BEGIN:VEVENT", `UID:${e.id}@viviendia`, `DTSTAMP:${f(new Date())}`,
        `DTSTART:${f(st)}`, `DTEND:${f(en)}`, `SUMMARY:${escI(e.title || evLabel(e.kind))}`, loc ? `LOCATION:${escI(loc)}` : "", desc ? `DESCRIPTION:${escI(desc)}` : "",
        "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Recordatorio", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
      a.download = `${(e.title || "cita").replace(/[^\wáéíóúñü -]/gi, "").slice(0, 40) || "cita"}.ics`;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    function eventForm(e = {}) {
      const at = e.at ? new Date(e.at) : new Date(Math.ceil(Date.now() / 1800000) * 1800000 + 86400000);
      const kinds = EV_KINDS.filter(([k]) => ["visita", "llamada", "nota"].includes(k) || k === e.kind);
      return `<form class="pro-card" id="ofEvForm">
        <h3>${e.id ? "Editar" : "Nueva cita o nota"}</h3>
        <div class="pro-grid3">
          <label class="pro-field">Tipo<select name="kind">${kinds.map(([k, l]) => `<option value="${k}" ${(e.kind || "visita") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
          <label class="pro-field">Fecha<input type="date" name="date" value="${dayKey(at)}" required /></label>
          <label class="pro-field">Hora<input type="time" name="time" value="${hhmm(at)}" step="300" /></label>
          <label class="pro-field">Inmueble<select name="property_id"><option value="">—</option>${cache.props.map((p) => `<option value="${esc(p.id)}" ${e.property_id === p.id ? "selected" : ""}>${esc(p.address || p.rc || "Inmueble")}</option>`).join("")}</select></label>
          <label class="pro-field">Comprador<select name="buyer_id"><option value="">—</option>${cache.buyers.map((b) => `<option value="${esc(b.id)}" ${e.buyer_id === b.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>
          <label class="pro-field">Duración (min)<input name="duration" inputmode="numeric" value="${esc(e.duration ?? 30)}" /></label>
        </div>
        <label class="pro-field">Título<input name="title" maxlength="200" value="${esc(e.title || "")}" placeholder="Ej.: Visita con Ana al piso de Alella" /></label>
        <label class="pro-field">Notas<textarea name="text" rows="3" maxlength="4000">${esc(e.text || "")}</textarea></label>
        <div class="of-item-actions"><button type="submit" class="pro-btn primary">Guardar</button><button type="button" class="pro-btn ghost" data-of-back>Cancelar</button></div>
      </form>`;
    }
    function editEvent(body, back, e = {}) {
      body.innerHTML = eventForm(e);
      $("[data-of-back]", body).addEventListener("click", back);
      $("#ofEvForm", body).addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.target);
        const [y, m, d] = String(f.get("date")).split("-").map(Number);
        const [hh, mm] = String(f.get("time") || "09:00").split(":").map(Number);
        const kind = f.get("kind");
        const dur = Math.min(600, Math.max(5, num(f.get("duration")) || 30));
        const title = String(f.get("title") || "").trim() || [evLabel(kind), propName(f.get("property_id")), buyerName(f.get("buyer_id"))].filter(Boolean).join(" · ");
        try {
          await Store.save("crm_events", { ...e, kind, at: new Date(y, m - 1, d, hh || 0, mm || 0).toISOString(), duration: isAppt({ kind }) ? dur : null,
            property_id: f.get("property_id") || null, buyer_id: f.get("buyer_id") || null, title, text: f.get("text"), done: kind === "nota" ? true : Boolean(e.done) });
          showToast("Guardado");
        } catch (err) { showToast(`No se pudo guardar: ${err.message || err}`); }
        await refreshData();
        back();
      });
    }
    function eventRow(e, { showDay = false } = {}) {
      const ctx = [propName(e.property_id) && `🏠 ${propName(e.property_id)}`, buyerName(e.buyer_id) && `👤 ${buyerName(e.buyer_id)}`].filter(Boolean).join(" · ");
      const late = isAppt(e) && !e.done && new Date(e.at) < new Date();
      return `<div class="ag-ev ${e.done && isAppt(e) ? "done" : ""} ${late ? "late" : ""}" data-ev="${esc(e.id)}">
        <div class="ag-time">${showDay ? `${esc(new Date(e.at).toLocaleDateString("es-ES"))}<br/>` : ""}${esc(hhmm(e.at))}</div>
        <div class="ag-main"><b>${evIcon(e.kind)} ${esc(e.title || evLabel(e.kind))}</b>${ctx ? `<div class="of-item-meta">${esc(ctx)}</div>` : ""}${e.text ? `<div class="of-item-meta">${esc(e.text)}</div>` : ""}</div>
        <div class="ag-acts">
          ${isAppt(e) ? `<button type="button" class="pro-btn sm ${e.done ? "ghost" : ""}" data-done title="Marcar como hecha">${e.done ? "↺" : "✓"}</button><button type="button" class="pro-btn sm ghost" data-ics title="Añadir a mi calendario">📅</button>` : ""}
          ${e.kind === "visita" ? `<button type="button" class="pro-btn sm ghost" data-hv title="Hoja de visita firmada">✍️</button>` : ""}
          ${(e.kind === "hoja" || e.kind === "documento") && e.doc ? `<button type="button" class="pro-btn sm ghost" data-hv-view title="Ver el documento firmado">📄</button>` : ""}
          <button type="button" class="pro-btn sm ghost" data-ev-edit title="Editar">✏️</button>
          <button type="button" class="pro-btn sm danger" data-ev-del title="Borrar">🗑</button>
        </div>
      </div>`;
    }
    function bindEventRows(root, rerender, body) {
      $$("[data-ev]", root).forEach((el) => {
        const e = cache.events.find((x) => x.id === el.dataset.ev);
        if (!e) return;
        $("[data-done]", el)?.addEventListener("click", async () => { await Store.save("crm_events", { ...e, done: !e.done }); await refreshData(); rerender(); });
        $("[data-ics]", el)?.addEventListener("click", () => icsFor(e));
        $("[data-hv]", el)?.addEventListener("click", () => openVisitSheet({ property_id: e.property_id, buyer_id: e.buyer_id, at: e.at, event_id: e.id }));
        $("[data-hv-view]", el)?.addEventListener("click", () => (e.kind === "documento" ? printDoc(e.doc) : printHoja(e.doc)));
        $("[data-ev-edit]", el)?.addEventListener("click", () => editEvent(body, rerender, e));
        $("[data-ev-del]", el)?.addEventListener("click", async () => { if (!confirm("¿Borrar esta entrada?")) return; await Store.remove("crm_events", e.id); await refreshData(); rerender(); });
      });
    }
    let agView = "proximas", agMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1), agDay = null;
    function renderAgenda(body, box) {
      const rerender = () => renderAgenda(body, box);
      const appts = cache.events.filter(isAppt).sort((a, b) => new Date(a.at) - new Date(b.at));
      const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
      const late = appts.filter((e) => !e.done && new Date(e.at) < startToday);
      const upcoming = appts.filter((e) => new Date(e.at) >= startToday);
      let content = "";
      if (agView === "proximas") {
        const groups = {};
        upcoming.slice(0, 80).forEach((e) => { (groups[dayKey(e.at)] ||= []).push(e); });
        content = `${late.length ? `<div class="ag-day"><h4 class="ag-late">⚠️ Pendientes de días anteriores</h4>${late.map((e) => eventRow(e, { showDay: true })).join("")}</div>` : ""}
          ${Object.keys(groups).length ? Object.entries(groups).map(([k, list]) => `<div class="ag-day"><h4>${esc(dayTitle(k))}</h4>${list.map((e) => eventRow(e)).join("")}</div>`).join("")
            : `<div class="of-empty">No tienes citas próximas. Pulsa «➕ Nueva cita» para apuntar una visita o una llamada.</div>`}`;
      } else {
        const y = agMonth.getFullYear(), m = agMonth.getMonth();
        const first = (new Date(y, m, 1).getDay() + 6) % 7; // lunes = 0
        const days = new Date(y, m + 1, 0).getDate();
        const byDay = {};
        appts.forEach((e) => { (byDay[dayKey(e.at)] ||= []).push(e); });
        const todayK = dayKey(Date.now());
        let cells = "";
        for (let i = 0; i < first; i++) cells += `<div class="ag-cell empty"></div>`;
        for (let d = 1; d <= days; d++) {
          const k = `${y}-${pad2(m + 1)}-${pad2(d)}`;
          const list = byDay[k] || [];
          cells += `<button type="button" class="ag-cell ${k === todayK ? "today" : ""} ${k === agDay ? "sel" : ""}" data-day="${k}"><span>${d}</span>${list.slice(0, 3).map((e) => `<i class="ag-dot k-${e.kind} ${e.done ? "done" : ""}">${esc(hhmm(e.at))} ${esc((e.title || "").slice(0, 18))}</i>`).join("")}${list.length > 3 ? `<i class="ag-more">+${list.length - 3}</i>` : ""}</button>`;
        }
        const sel = agDay ? (byDay[agDay] || []) : [];
        content = `<div class="ag-month-head"><button type="button" class="pro-btn sm ghost" data-mprev>‹</button><b>${esc(agMonth.toLocaleDateString("es-ES", { month: "long", year: "numeric" }).replace(/^./, (c) => c.toUpperCase()))}</b><button type="button" class="pro-btn sm ghost" data-mnext>›</button></div>
          <div class="ag-grid">${["L", "M", "X", "J", "V", "S", "D"].map((d) => `<div class="ag-wd">${d}</div>`).join("")}${cells}</div>
          ${agDay ? `<div class="ag-day"><h4>${esc(dayTitle(agDay))}</h4>${sel.length ? sel.map((e) => eventRow(e)).join("") : `<div class="pro-muted">Sin citas este día.</div>`}</div>` : ""}`;
      }
      body.innerHTML = `
        <div class="of-toolbar">
          <button type="button" class="pro-btn sm" data-new-ev>➕ Nueva cita</button>
          <div class="set-seg ag-seg"><button type="button" data-agv="proximas" class="${agView === "proximas" ? "on" : ""}">Próximas</button><button type="button" data-agv="mes" class="${agView === "mes" ? "on" : ""}">Mes</button></div>
          <span class="pro-muted">📅 en cada cita la añade a tu calendario (Google, Apple, Outlook).</span>
        </div>
        ${content}
        <div style="margin-top:10px;">${storageNote()}</div>`;
      $("[data-new-ev]", body).addEventListener("click", () => {
        const pre = agView === "mes" && agDay ? { at: new Date(`${agDay}T10:00`).toISOString() } : {};
        editEvent(body, rerender, pre);
      });
      $$("[data-agv]", body).forEach((b) => b.addEventListener("click", () => { agView = b.dataset.agv; rerender(); }));
      $("[data-mprev]", body)?.addEventListener("click", () => { agMonth = new Date(agMonth.getFullYear(), agMonth.getMonth() - 1, 1); agDay = null; rerender(); });
      $("[data-mnext]", body)?.addEventListener("click", () => { agMonth = new Date(agMonth.getFullYear(), agMonth.getMonth() + 1, 1); agDay = null; rerender(); });
      $$("[data-day]", body).forEach((c) => c.addEventListener("click", () => { agDay = c.dataset.day; rerender(); }));
      bindEventRows(body, rerender, body);
    }
    // Historial de un inmueble o de un comprador, desplegable dentro de su tarjeta
    function toggleHistory(el, filter, rerender, body, preset) {
      const box = $("[data-hist]", el);
      if (!box) return;
      if (!box.hidden) { box.hidden = true; return; }
      const list = cache.events.filter(filter).sort((a, b) => new Date(b.at) - new Date(a.at));
      box.hidden = false;
      box.innerHTML = `<div class="ag-quick"><input class="pro-input" data-qnote placeholder="Añadir una nota rápida…" maxlength="1000" /><button type="button" class="pro-btn sm" data-qadd>Añadir</button><button type="button" class="pro-btn sm ghost" data-qvisit>➕ Cita</button></div>
        ${list.length ? list.map((e) => eventRow(e, { showDay: true })).join("") : `<div class="pro-muted">Sin historial todavía.</div>`}`;
      const add = async () => {
        const t = $("[data-qnote]", box).value.trim();
        if (!t) return;
        await logEvent({ ...preset, kind: "nota", text: t, title: "Nota" });
        await refreshData();
        rerender();
      };
      $("[data-qadd]", box).addEventListener("click", add);
      $("[data-qnote]", box).addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); add(); } });
      $("[data-qvisit]", box).addEventListener("click", () => editEvent(body, rerender, { kind: "visita", ...preset }));
      bindEventRows(box, rerender, body);
    }

    // ---------- hoja de visita firmada ----------
    function signaturePad(canvas) {
      const ctx = canvas.getContext("2d");
      let drawing = false, empty = true, last = null;
      const fit = () => {
        const r = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.max(1, Math.round(r.width * dpr));
        canvas.height = Math.max(1, Math.round(r.height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0f172a";
        empty = true;
      };
      const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e); ctx.beginPath(); ctx.arc(last[0], last[1], 1.1, 0, Math.PI * 2); ctx.fillStyle = "#0f172a"; ctx.fill(); empty = false; });
      canvas.addEventListener("pointermove", (e) => {
        if (!drawing) return;
        e.preventDefault();
        const p = pos(e);
        ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
        last = p; empty = false;
      });
      const end = () => { drawing = false; };
      canvas.addEventListener("pointerup", end);
      canvas.addEventListener("pointercancel", end);
      requestAnimationFrame(fit);
      return { clear: fit, isEmpty: () => empty, toDataURL: () => (empty ? "" : canvas.toDataURL("image/png")) };
    }
    const defaultClause = (who) => `El/la visitante declara haber visitado el inmueble indicado en la fecha de este documento por mediación de ${who}, que le ha facilitado la información del mismo. Se compromete a comunicar a ${who} cualquier interés en su compra o alquiler y a no tratar sobre este inmueble directamente con la propiedad ni a través de otro intermediario durante los 12 meses siguientes a la visita.`;
    function hojaHtml(d) {
      const color = /^#[0-9a-f]{6}$/i.test(d.agent?.color || "") ? d.agent.color : "#15803d";
      const who = d.agent?.agency || d.agent?.name || "Viviendia";
      const row = (k, v) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : "");
      return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Hoja de visita · ${esc(d.visitor.name)}</title><style>
        @page { size: A4; margin: 16mm; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 12.5px; max-width: 760px; margin: 0 auto; }
        .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid ${color}; padding-bottom: 8px; }
        .top b { font-size: 18px; color: ${color}; } .top img { max-height: 46px; max-width: 160px; }
        h1 { font-size: 20px; margin: 16px 0 4px; } h2 { font-size: 13px; color: ${color}; margin: 16px 0 6px; text-transform: uppercase; letter-spacing: .04em; }
        table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; } th { width: 34%; background: #f1f5f9; }
        .clause { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; line-height: 1.5; }
        .sigs { display: flex; gap: 16px; margin-top: 10px; } .sig { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; min-height: 120px; }
        .sig img, .sig .blank { max-width: 100%; height: 90px; object-fit: contain; display: block; } .sig small { color: #475569; display: block; }
        .foot { margin-top: 18px; font-size: 10px; color: #64748b; line-height: 1.45; }
        .print-bar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px; text-align: center; } .print-bar button { margin-left: 8px; }
        @media print { .print-bar { display: none; } }
      </style></head><body>
        <div class="top"><div>${d.agent?.logo ? `<img src="${esc(d.agent.logo)}" alt=""><br>` : ""}<b>${esc(who)}</b></div><div style="text-align:right;">${esc([d.agent?.name && d.agent?.agency ? d.agent.name : "", d.agent?.phone, d.agent?.email].filter(Boolean).join(" · "))}</div></div>
        <h1>Hoja de visita</h1>
        <div>Fecha y hora de la visita: <b>${esc(new Date(d.at).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" }))}</b></div>
        <h2>Inmueble</h2><table>${row("Dirección", d.property.address)}${row("Municipio", d.property.municipio)}${row("Referencia catastral", d.property.rc)}${row("Precio", d.property.price ? eur(+d.property.price) : "")}</table>
        <h2>Visitante</h2><table>${row("Nombre y apellidos", d.visitor.name)}${row("DNI / NIE", d.visitor.dni)}${row("Teléfono", d.visitor.phone)}${row("Email", d.visitor.email)}</table>
        <h2>Declaración</h2><div class="clause">${esc(d.clause)}</div>
        <div class="sigs">
          <div class="sig"><small>Firma del visitante</small>${d.sigV ? `<img src="${d.sigV}" alt="Firma del visitante">` : ""}<small>${esc(d.visitor.name)}</small></div>
          <div class="sig"><small>Firma del agente</small>${d.sigA ? `<img src="${d.sigA}" alt="Firma del agente">` : `<div class="blank"></div>`}<small>${esc(d.agent?.name || who)}</small></div>
        </div>
        <div class="foot">Protección de datos: ${esc(who)} trata estos datos para gestionar la visita y el seguimiento del inmueble, con el consentimiento del visitante, que puede pedir su acceso, rectificación o supresión en cualquier momento${d.agent?.email ? ` escribiendo a ${esc(d.agent.email)}` : ""}. Firmado electrónicamente en un dispositivo del agente el ${esc(new Date(d.signedAt).toLocaleString("es-ES"))}.</div>
      </body></html>`;
    }
    function printHoja(d) {
      const win = window.open("", "_blank");
      if (!win) { showToast("Permite las ventanas emergentes para ver la hoja"); return; }
      win.document.open();
      win.document.write(hojaHtml(d).replace("<body>", `<body><div class="print-bar">Hoja de visita firmada<button type="button" onclick="window.print()">🖨️ Imprimir o guardar en PDF</button></div>`));
      win.document.close();
    }
    function openVisitSheet(pre = {}, back) {
      const ag = getAgent();
      const free = currentPlan() === "free";
      const who = !free && (ag.agency || ag.name) ? ag.agency || ag.name : "la agencia";
      const prop = cache.props.find((p) => p.id === pre.property_id) || {};
      const buyer = cache.buyers.find((b) => b.id === pre.buyer_id) || {};
      const at = pre.at ? new Date(pre.at) : new Date();
      const local = new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const box = openModal(`${head("✍️ Hoja de visita", "El visitante firma con el dedo en la pantalla")}
        <div class="pro-body"><form class="pro-card" id="hvForm">
          <h3>Inmueble</h3>
          <div class="pro-grid2">
            <label class="pro-field">De tu cartera<select name="property_id"><option value="">— Escribir a mano —</option>${cache.props.map((p) => `<option value="${esc(p.id)}" ${p.id === prop.id ? "selected" : ""}>${esc(p.address || p.rc || "Inmueble")}</option>`).join("")}</select></label>
            <label class="pro-field">Fecha y hora<input type="datetime-local" name="at" value="${local}" required /></label>
            <label class="pro-field">Dirección<input name="address" value="${esc(prop.address || "")}" required /></label>
            <label class="pro-field">Referencia catastral<input name="rc" value="${esc(prop.rc || "")}" maxlength="20" /></label>
          </div>
          <h3 style="margin-top:10px;">Visitante</h3>
          <div class="pro-grid2">
            <label class="pro-field">Comprador de tu lista<select name="buyer_id"><option value="">— Nuevo —</option>${cache.buyers.map((b) => `<option value="${esc(b.id)}" ${b.id === buyer.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>
            <label class="pro-field">Nombre y apellidos<input name="name" value="${esc(buyer.name || "")}" required /></label>
            <label class="pro-field">DNI / NIE<input name="dni" maxlength="12" autocomplete="off" /></label>
            <label class="pro-field">Teléfono<input name="phone" inputmode="tel" value="${esc(buyer.phone || "")}" /></label>
            <label class="pro-field">Email<input name="email" type="email" value="${esc(buyer.email || "")}" /></label>
          </div>
          <label class="pro-field" style="margin-top:8px;">Declaración<textarea name="clause" rows="4">${esc(LS.get("viviendia_hoja_clause_v1", "") || defaultClause(who))}</textarea></label>
          <div class="pro-muted">Puedes adaptar el texto; se recordará para la próxima vez. Conviene que lo revise tu asesor legal.</div>
          <label class="pro-check" style="margin-top:8px;"><input type="checkbox" name="consent" required /> El visitante acepta que ${esc(who)} trate sus datos para gestionar esta visita</label>
          <div class="hv-sigs">
            <div><div class="hv-sig-head"><b>Firma del visitante</b><button type="button" class="pro-btn sm ghost" data-clr="v">Borrar</button></div><canvas class="hv-pad" data-pad="v"></canvas></div>
            <div><div class="hv-sig-head"><b>Firma del agente</b> <span class="pro-muted">(opcional)</span><button type="button" class="pro-btn sm ghost" data-clr="a">Borrar</button></div><canvas class="hv-pad" data-pad="a"></canvas></div>
          </div>
          <div class="of-item-actions" style="margin-top:10px;"><button type="submit" class="pro-btn primary">✅ Firmar y guardar</button>${back ? `<button type="button" class="pro-btn ghost" data-hv-back>Volver</button>` : ""}</div>
        </form></div>`);
      const form = $("#hvForm", box);
      const pads = { v: signaturePad($("[data-pad=v]", box)), a: signaturePad($("[data-pad=a]", box)) };
      $$("[data-clr]", box).forEach((b) => b.addEventListener("click", () => pads[b.dataset.clr].clear()));
      $("[data-hv-back]", box)?.addEventListener("click", back);
      form.elements.property_id.addEventListener("change", (e) => {
        const p = cache.props.find((x) => x.id === e.target.value);
        if (p) { form.elements.address.value = p.address || ""; form.elements.rc.value = p.rc || ""; }
      });
      form.elements.buyer_id.addEventListener("change", (e) => {
        const b = cache.buyers.find((x) => x.id === e.target.value);
        if (b) { form.elements.name.value = b.name || ""; form.elements.phone.value = b.phone || ""; form.elements.email.value = b.email || ""; }
      });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (pads.v.isEmpty()) { showToast("Falta la firma del visitante"); return; }
        const f = new FormData(form);
        const p = cache.props.find((x) => x.id === f.get("property_id")) || {};
        const clause = String(f.get("clause") || "").trim();
        if (clause !== defaultClause(who)) LS.set("viviendia_hoja_clause_v1", clause); else LS.set("viviendia_hoja_clause_v1", "");
        const doc = {
          v: 1, at: new Date(f.get("at")).toISOString(), signedAt: new Date().toISOString(), clause,
          property: { address: f.get("address"), municipio: p.municipio || "", rc: String(f.get("rc") || "").toUpperCase(), price: p.price || null },
          visitor: { name: f.get("name"), dni: String(f.get("dni") || "").toUpperCase(), phone: f.get("phone"), email: f.get("email") },
          agent: !free && ag.show !== false ? { name: ag.name, agency: ag.agency, phone: ag.phone, email: ag.email, color: ag.color, logo: ag.logo && ag.logo.length < 120000 ? ag.logo : "" } : null,
          sigV: pads.v.toDataURL(), sigA: pads.a.toDataURL()
        };
        try {
          await Store.save("crm_events", { kind: "hoja", at: doc.at, done: true, property_id: f.get("property_id") || null, buyer_id: f.get("buyer_id") || null,
            title: `Hoja de visita · ${doc.visitor.name}`, text: doc.property.address, doc, duration: null });
          // Si había una cita de visita pendiente para este inmueble y comprador, se marca como hecha
          if (pre.event_id) { const ev = cache.events.find((x) => x.id === pre.event_id); if (ev && !ev.done) await Store.save("crm_events", { ...ev, done: true }); }
          showToast("✍️ Hoja de visita guardada en el historial");
        } catch (err) { showToast(`No se pudo guardar: ${err.message || err}`); return; }
        await refreshData();
        printHoja(doc);
        if (back) back(); else closeModal();
      });
    }

    // ---------- documentos firmables: nota de encargo, reserva y arras ----------
    const eurTxt = (v) => (Number.isFinite(+v) && +v > 0 ? eur(+v) : "____ €");
    const pctTxt = (v) => String(v ?? "__").replace(".", ",");
    const dateTxt = (v) => (v ? new Date(v).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "__ de ______ de ____");
    const DOC_TYPES = {
      encargo: {
        icon: "📝", title: "Nota de encargo de venta", short: "Encargo",
        groups: [
          ["La propiedad", [["owner_name", "Nombre y apellidos", "text", true], ["owner_dni", "DNI / NIE"], ["owner_phone", "Teléfono", "tel"], ["owner_email", "Email", "email"]]],
          ["Condiciones", [["price", "Precio de venta (€)", "num", true], ["commission_pct", "Honorarios (% del precio)", "num", true], ["iva", "Honorarios más IVA", "check"], ["months", "Duración (meses)", "num", true], ["exclusiva", "En exclusiva", "check"]]]
        ],
        defaults: { commission_pct: 3, iva: true, months: 6, exclusiva: true },
        clause: (v, who) => `La propiedad encarga a ${who} la intermediación para la venta del inmueble descrito por un precio de ${eurTxt(v.price)}. ${v.exclusiva ? `El encargo es en exclusiva: mientras esté vigente, la propiedad no encargará la venta a otros intermediarios y comunicará a ${who} cualquier persona interesada que contacte con ella.` : "El encargo no es en exclusiva."} Los honorarios de ${who} serán el ${pctTxt(v.commission_pct || "__")} % del precio final de venta${v.iva ? " más el IVA correspondiente" : ", impuestos incluidos"}, y se cobrarán a la firma del contrato de arras o, si no lo hay, de la escritura de compraventa. El encargo dura ${v.months || "__"} meses desde su firma y se prorroga por periodos iguales salvo que una de las partes comunique lo contrario con 15 días de antelación.`,
        sigs: [["p1", "Firma de la propiedad", true, "owner_name"], ["ag", "Firma del agente", false, null]]
      },
      reserva: {
        icon: "🔖", title: "Documento de reserva y oferta de compra", short: "Reserva",
        groups: [
          ["Comprador/a", [["buyer_name", "Nombre y apellidos", "text", true], ["buyer_dni", "DNI / NIE"], ["buyer_phone", "Teléfono", "tel"], ["buyer_email", "Email", "email"]]],
          ["Oferta", [["price", "Precio ofrecido (€)", "num", true], ["amount", "Importe de la reserva (€)", "num", true], ["days", "Plazo para aceptar (días)", "num", true]]]
        ],
        defaults: { days: 10 },
        clause: (v, who) => `El/la comprador/a entrega a ${who} la cantidad de ${eurTxt(v.amount)} en concepto de reserva del inmueble descrito y como garantía de su oferta de compra por un precio de ${eurTxt(v.price)}. ${who} trasladará la oferta a la propiedad. Si la propiedad la acepta en un plazo de ${v.days || "__"} días, la cantidad entregada se descontará del precio en el contrato de arras. Si no la acepta en ese plazo, se devolverá íntegra al comprador. Si, aceptada la oferta, el comprador desiste de la compra, perderá la cantidad entregada.`,
        sigs: [["p1", "Firma del comprador/a", true, "buyer_name"], ["ag", "Firma del agente", false, null]]
      },
      arras: {
        icon: "🤝", title: "Contrato de arras penitenciales", short: "Arras",
        groups: [
          ["Parte vendedora", [["owner_name", "Nombre y apellidos", "text", true], ["owner_dni", "DNI / NIE", "text", true]]],
          ["Parte compradora", [["buyer_name", "Nombre y apellidos", "text", true], ["buyer_dni", "DNI / NIE", "text", true]]],
          ["Condiciones", [["price", "Precio total (€)", "num", true], ["amount", "Arras entregadas (€)", "num", true], ["deadline", "Fecha límite de la escritura", "date", true]]]
        ],
        defaults: {},
        clause: (v, who) => {
          const rest = Number.isFinite(+v.price) && Number.isFinite(+v.amount) && +v.price > 0 ? eur(+v.price - (+v.amount || 0)) : "____ €";
          return `La parte vendedora vende a la parte compradora el inmueble descrito, libre de cargas, arrendatarios y ocupantes, y al corriente de pago de impuestos y gastos de comunidad, por un precio total de ${eurTxt(v.price)}. En este acto la parte compradora entrega ${eurTxt(v.amount)} en concepto de arras penitenciales, según el artículo 1454 del Código Civil, que se descontarán del precio. Si la parte compradora desiste de la compra, perderá las arras entregadas; si desiste la parte vendedora, deberá devolverlas duplicadas. La escritura pública de compraventa se firmará como máximo el ${dateTxt(v.deadline)} ante el notario que elija la parte compradora, y en ese momento se pagará el resto del precio, ${rest}. Los gastos e impuestos se pagarán según la ley. La operación se ha realizado por mediación de ${who}.`;
        },
        sigs: [["p1", "Firma de la parte vendedora", true, "owner_name"], ["p2", "Firma de la parte compradora", true, "buyer_name"], ["ag", "Firma del agente (intermediario)", false, null]]
      }
    };
    function docHtml(d) {
      const T = DOC_TYPES[d.type] || DOC_TYPES.encargo;
      const color = /^#[0-9a-f]{6}$/i.test(d.agent?.color || "") ? d.agent.color : "#15803d";
      const who = d.agent?.agency || d.agent?.name || "Viviendia";
      const v = d.values || {};
      const row = (k, x) => (x ? `<tr><th>${esc(k)}</th><td>${esc(x)}</td></tr>` : "");
      const fmtV = (f, x) => (f[2] === "num" ? (/pct/.test(f[0]) ? `${pctTxt(x)} %` : f[0] === "days" ? `${x} días` : f[0] === "months" ? `${x} meses` : eur(+x)) : f[2] === "check" ? (x ? "Sí" : "No") : f[2] === "date" ? dateTxt(x) : String(x));
      const groups = T.groups.map(([g, fs]) => {
        const rows = fs.filter((f) => v[f[0]] !== "" && v[f[0]] != null && !(f[2] === "num" && !Number.isFinite(+v[f[0]]))).map((f) => row(f[1].replace(/ \(.*\)$/, ""), fmtV(f, v[f[0]]))).join("");
        return rows ? `<h2>${esc(g)}</h2><table>${rows}</table>` : "";
      }).join("");
      const sigs = T.sigs.map(([k, label, , nameKey]) => `<div class="sig"><small>${esc(label)}</small>${d.sigs?.[k] ? `<img src="${d.sigs[k]}" alt="${esc(label)}">` : `<div class="blank"></div>`}<small>${esc(nameKey ? v[nameKey] || "" : d.agent?.name || who)}</small></div>`).join("");
      return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(T.title)} · ${esc(d.property.address || "")}</title><style>
        @page { size: A4; margin: 16mm; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 12.5px; max-width: 760px; margin: 0 auto; }
        .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid ${color}; padding-bottom: 8px; }
        .top b { font-size: 18px; color: ${color}; } .top img { max-height: 46px; max-width: 160px; }
        h1 { font-size: 20px; margin: 16px 0 4px; } h2 { font-size: 13px; color: ${color}; margin: 16px 0 6px; text-transform: uppercase; letter-spacing: .04em; }
        table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; } th { width: 34%; background: #f1f5f9; }
        .clause { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; line-height: 1.55; white-space: pre-wrap; }
        .sigs { display: flex; gap: 12px; margin-top: 12px; } .sig { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; min-height: 120px; }
        .sig img, .sig .blank { max-width: 100%; height: 90px; object-fit: contain; display: block; } .sig small { color: #475569; display: block; }
        .foot { margin-top: 18px; font-size: 10px; color: #64748b; line-height: 1.45; }
        .print-bar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px; text-align: center; } .print-bar button { margin-left: 8px; }
        @media print { .print-bar { display: none; } }
      </style></head><body>
        <div class="top"><div>${d.agent?.logo ? `<img src="${esc(d.agent.logo)}" alt=""><br>` : ""}<b>${esc(who)}</b></div><div style="text-align:right;">${esc([d.agent?.name && d.agent?.agency ? d.agent.name : "", d.agent?.phone, d.agent?.email].filter(Boolean).join(" · "))}</div></div>
        <h1>${esc(T.title)}</h1>
        <div>En ${esc(d.place || "________")}, a ${esc(dateTxt(d.signedAt))}</div>
        <h2>Inmueble</h2><table>${row("Dirección", d.property.address)}${row("Municipio", d.property.municipio)}${row("Referencia catastral", d.property.rc)}</table>
        ${groups}
        <h2>Condiciones pactadas</h2><div class="clause">${esc(d.clause)}</div>
        <div class="sigs">${sigs}</div>
        <div class="foot">Documento firmado electrónicamente en un dispositivo del agente el ${esc(new Date(d.signedAt).toLocaleString("es-ES"))}. Plantilla orientativa generada con Viviendia: no sustituye el asesoramiento jurídico. Protección de datos: ${esc(who)} trata estos datos para gestionar la operación${d.agent?.email ? `; puedes ejercer tus derechos escribiendo a ${esc(d.agent.email)}` : ""}.</div>
      </body></html>`;
    }
    function printDoc(d) {
      const win = window.open("", "_blank");
      if (!win) { showToast("Permite las ventanas emergentes para ver el documento"); return; }
      win.document.open();
      win.document.write(docHtml(d).replace("<body>", `<body><div class="print-bar">${esc((DOC_TYPES[d.type] || {}).title || "Documento")}<button type="button" onclick="window.print()">🖨️ Imprimir o guardar en PDF</button></div>`));
      win.document.close();
    }
    function chooseDocument(pre = {}, back) {
      const box = openModal(`${head("📑 Documentos", "Plantillas que se rellenan solas y se firman en la pantalla")}
        <div class="pro-body"><div class="pro-card">
          <div class="doc-choices">${Object.entries(DOC_TYPES).map(([k, T]) => `<button type="button" class="doc-choice" data-doc="${k}"><span>${T.icon}</span><b>${esc(T.title)}</b></button>`).join("")}
            <button type="button" class="doc-choice" data-doc="hoja"><span>✍️</span><b>Hoja de visita</b></button></div>
          <div class="pro-note" style="margin-top:10px;">⚖️ Son plantillas orientativas. Antes de usarlas con clientes, pide a tu asesor legal que revise los textos; puedes adaptarlos y se recordarán.</div>
          ${back ? `<div style="margin-top:10px;"><button type="button" class="pro-btn ghost" data-doc-back>Volver</button></div>` : ""}
        </div></div>`);
      $("[data-doc-back]", box)?.addEventListener("click", back);
      $$("[data-doc]", box).forEach((b) => b.addEventListener("click", () => (b.dataset.doc === "hoja" ? openVisitSheet(pre, back) : openDocument(b.dataset.doc, pre, back))));
    }
    function openDocument(type, pre = {}, back) {
      const T = DOC_TYPES[type];
      if (!T) return;
      const ag = getAgent();
      const free = currentPlan() === "free";
      const who = !free && (ag.agency || ag.name) ? ag.agency || ag.name : "la agencia";
      const prop = cache.props.find((p) => p.id === pre.property_id) || {};
      const buyer = cache.buyers.find((b) => b.id === pre.buyer_id) || {};
      const init = { ...T.defaults, owner_name: prop.owner_name || "", owner_phone: prop.owner_phone || "", price: prop.price || "", buyer_name: buyer.name || "", buyer_phone: buyer.phone || "", buyer_email: buyer.email || "" };
      if (type === "encargo" && +prop.docs?.commission_pct) init.commission_pct = +prop.docs.commission_pct;
      const clauseKey = `viviendia_doc_clause_${type}_v1`;
      const savedClause = LS.get(clauseKey, "");
      const input = (f) => {
        const [k, label, t = "text", req] = f;
        if (t === "check") return `<label class="pro-check"><input type="checkbox" name="${k}" ${init[k] ? "checked" : ""}/> ${esc(label)}</label>`;
        const typ = t === "num" ? "text\" inputmode=\"decimal" : t === "tel" ? "text\" inputmode=\"tel" : t;
        return `<label class="pro-field">${esc(label)}<input type="${typ}" name="${k}" value="${esc(init[k] ?? "")}" ${req ? "required" : ""} ${/dni/.test(k) ? 'maxlength="12" autocomplete="off"' : ""}/></label>`;
      };
      const box = openModal(`${head(`${T.icon} ${T.title}`, "Revisa los datos, adapta el texto si hace falta y firmad en la pantalla")}
        <div class="pro-body"><form class="pro-card" id="docForm">
          <h3>Inmueble</h3>
          <div class="pro-grid2">
            <label class="pro-field">De tu cartera<select name="property_id"><option value="">— Escribir a mano —</option>${cache.props.map((p) => `<option value="${esc(p.id)}" ${p.id === prop.id ? "selected" : ""}>${esc(p.address || p.rc || "Inmueble")}</option>`).join("")}</select></label>
            <label class="pro-field">Lugar de la firma<input name="place" value="${esc(prop.municipio || LS.get("viviendia_doc_place_v1", ""))}" /></label>
            <label class="pro-field">Dirección<input name="address" value="${esc(prop.address || "")}" required /></label>
            <label class="pro-field">Referencia catastral<input name="rc" value="${esc(prop.rc || "")}" maxlength="20" /></label>
          </div>
          ${T.groups.map(([g, fs]) => `<h3 style="margin-top:10px;">${esc(g)}</h3>${g.startsWith("Comprador") || g === "Parte compradora" ? `<label class="pro-field">Comprador de tu lista<select name="buyer_id"><option value="">— Nuevo —</option>${cache.buyers.map((b) => `<option value="${esc(b.id)}" ${b.id === buyer.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>` : ""}<div class="pro-grid2">${fs.map(input).join("")}</div>`).join("")}
          <label class="pro-field" style="margin-top:10px;">Condiciones pactadas<textarea name="clause" rows="7"></textarea></label>
          <div class="of-item-actions"><button type="button" class="pro-btn sm ghost" data-regen>↺ Volver al texto de la plantilla</button><span class="pro-muted" data-clause-note></span></div>
          <div class="pro-muted">El texto se rellena con los datos de arriba. Si lo cambias, se recordará tu versión para la próxima vez. Plantilla orientativa: que la revise tu asesor legal.</div>
          <label class="pro-check" style="margin-top:8px;"><input type="checkbox" name="consent" required /> Las partes aceptan que ${esc(who)} trate sus datos para gestionar esta operación</label>
          <div class="hv-sigs ${T.sigs.length > 2 ? "three" : ""}">${T.sigs.map(([k, label, req]) => `<div><div class="hv-sig-head"><b>${esc(label)}</b>${req ? "" : ' <span class="pro-muted">(opcional)</span>'}<button type="button" class="pro-btn sm ghost" data-clr="${k}">Borrar</button></div><canvas class="hv-pad" data-pad="${k}"></canvas></div>`).join("")}</div>
          <div class="of-item-actions" style="margin-top:10px;"><button type="submit" class="pro-btn primary">✅ Firmar y guardar</button>${back ? `<button type="button" class="pro-btn ghost" data-doc-back>Volver</button>` : ""}</div>
        </form></div>`);
      const form = $("#docForm", box);
      const pads = {};
      T.sigs.forEach(([k]) => { pads[k] = signaturePad($(`[data-pad="${k}"]`, box)); });
      $$("[data-clr]", box).forEach((b) => b.addEventListener("click", () => pads[b.dataset.clr].clear()));
      $("[data-doc-back]", box)?.addEventListener("click", back);
      const values = () => {
        const v = {};
        T.groups.forEach(([, fs]) => fs.forEach(([k, , t]) => { const el = form.elements[k]; v[k] = t === "check" ? !!el.checked : t === "num" ? (num(el.value) ?? "") : String(el.value || "").trim(); }));
        ["owner_dni", "buyer_dni"].forEach((k) => { if (v[k]) v[k] = v[k].toUpperCase(); });
        return v;
      };
      let edited = !!savedClause;
      const ta = form.elements.clause;
      const note = $("[data-clause-note]", box);
      const regen = () => { ta.value = T.clause(values(), who); edited = false; note.textContent = ""; };
      if (savedClause) { ta.value = savedClause; note.textContent = "Usando tu versión del texto"; } else regen();
      ta.addEventListener("input", () => { edited = true; note.textContent = "Texto modificado a mano"; });
      $("[data-regen]", box).addEventListener("click", () => { LS.set(clauseKey, ""); regen(); });
      form.addEventListener("input", (e) => { if (e.target !== ta && !edited) ta.value = T.clause(values(), who); });
      form.addEventListener("change", (e) => { if (e.target !== ta && !edited) ta.value = T.clause(values(), who); });
      form.elements.property_id.addEventListener("change", (e) => {
        const p = cache.props.find((x) => x.id === e.target.value);
        if (!p) return;
        form.elements.address.value = p.address || ""; form.elements.rc.value = p.rc || "";
        if (p.municipio) form.elements.place.value = p.municipio;
        if (form.elements.owner_name && p.owner_name) form.elements.owner_name.value = p.owner_name;
        if (form.elements.owner_phone && p.owner_phone) form.elements.owner_phone.value = p.owner_phone;
        if (form.elements.price && p.price) form.elements.price.value = p.price;
        if (!edited) ta.value = T.clause(values(), who);
      });
      form.elements.buyer_id?.addEventListener("change", (e) => {
        const b = cache.buyers.find((x) => x.id === e.target.value);
        if (!b) return;
        form.elements.buyer_name.value = b.name || "";
        if (form.elements.buyer_phone) form.elements.buyer_phone.value = b.phone || "";
        if (form.elements.buyer_email) form.elements.buyer_email.value = b.email || "";
        if (!edited) ta.value = T.clause(values(), who);
      });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const missing = T.sigs.find(([k, label, req]) => req && pads[k].isEmpty());
        if (missing) { showToast(`Falta: ${missing[1].toLowerCase()}`); return; }
        const f = new FormData(form);
        const v = values();
        const clause = String(f.get("clause") || "").trim();
        LS.set(clauseKey, edited ? clause : "");
        LS.set("viviendia_doc_place_v1", f.get("place") || "");
        const pid = f.get("property_id") || null;
        const p = cache.props.find((x) => x.id === pid) || {};
        const sigs = {};
        T.sigs.forEach(([k]) => { sigs[k] = pads[k].toDataURL(); });
        const doc = {
          v: 1, type, signedAt: new Date().toISOString(), place: f.get("place") || "", clause, values: v,
          property: { address: f.get("address"), municipio: p.municipio || "", rc: String(f.get("rc") || "").toUpperCase() },
          agent: !free && ag.show !== false ? { name: ag.name, agency: ag.agency, phone: ag.phone, email: ag.email, color: ag.color, logo: ag.logo && ag.logo.length < 120000 ? ag.logo : "" } : null,
          sigs
        };
        const party = v.buyer_name || v.owner_name || "";
        try {
          await Store.save("crm_events", { kind: "documento", at: doc.signedAt, done: true, property_id: pid, buyer_id: f.get("buyer_id") || null,
            title: `${T.short} firmado${party ? ` · ${party}` : ""}`, text: doc.property.address, doc, duration: null });
          // El documento actualiza la cartera: encargo → «Encargo firmado» con sus honorarios; reserva y arras → «Reservado»
          if (p.id) {
            const to = type === "encargo" ? (["captacion"].includes(p.status) ? "encargo" : p.status) : (["vendido"].includes(p.status) ? p.status : "reservado");
            const upd = { ...p, status: to, docs: { ...(p.docs || {}) } };
            if (type === "encargo") { upd.docs.commission_pct = +v.commission_pct || null; if (+v.price) upd.price = +v.price; if (v.owner_name) upd.owner_name = v.owner_name; if (v.owner_phone) upd.owner_phone = v.owner_phone; }
            if (type !== "encargo" && +v.price) upd.docs.sale_price = +v.price;
            await Store.save("crm_properties", upd);
            if (to !== p.status) await logEvent({ kind: "estado", property_id: p.id, title: `Estado: ${statusLabel(p.status)} → ${statusLabel(to)}` });
          }
          showToast(`${T.icon} ${T.short} guardado en el historial`);
        } catch (err) { showToast(`No se pudo guardar: ${err.message || err}`); return; }
        await refreshData();
        printDoc(doc);
        if (back) back(); else closeModal();
      });
    }

    async function refreshData() {
      const [props, buyers, leads, events] = await Promise.all([
        Store.list("crm_properties").catch(() => []),
        Store.list("crm_buyers").catch(() => []),
        Store.list("leads").catch(() => []),
        Store.list("crm_events").catch(() => [])
      ]);
      cache = { props, buyers, leads, events };
      updateNavBadge();
      return cache;
    }
    function updateNavBadge() {
      const btn = document.getElementById("btnNavOffice");
      if (!btn) return;
      const n = cache.buyers.reduce((a, b) => a + newMatches(b).length, 0) + cache.leads.filter((l) => !l.seen).length;
      let badge = btn.querySelector(".of-nav-badge");
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "of-nav-badge";
        badge.style.cssText = "position:absolute;top:2px;right:18%;min-width:16px;height:16px;border-radius:8px;background:#dc2626;color:#fff;font-size:10px;font-weight:900;line-height:16px;padding:0 4px;";
        btn.style.position = "relative";
        btn.appendChild(badge);
      }
      badge.hidden = n === 0;
      badge.textContent = n > 9 ? "9+" : String(n);
    }

    async function openOffice(tab) {
      if (tab) officeTab = tab;
      await loadRemoteProfile();
      const box = openModal(`${head("💼 Oficina", useRemote() ? "Tu cuenta" : "Guardado en este navegador")}
        <div class="of-tabs" id="ofTabs">
          <button type="button" class="of-tab" data-oft="resumen">Resumen</button>
          <button type="button" class="of-tab" data-oft="agenda">Agenda</button>
          <button type="button" class="of-tab" data-oft="cartera">Cartera</button>
          <button type="button" class="of-tab" data-oft="compradores">Compradores</button>
          <button type="button" class="of-tab" data-oft="contactos">Contactos web</button>
          <button type="button" class="of-tab" data-oft="estadisticas">Estadísticas</button>
          <button type="button" class="of-tab" data-oft="agencia">Agencia</button>
          <button type="button" class="of-tab" data-oft="herramientas">Herramientas</button>
          <button type="button" class="of-tab" data-oft="plan">Mi marca y plan</button>
        </div>
        <div class="pro-body" id="ofBody"><div class="of-empty">Cargando…</div></div>`, { wide: false });
      box.style.width = "min(980px, 100%)";
      $$("[data-oft]", box).forEach((b) => b.addEventListener("click", () => { officeTab = b.dataset.oft; renderTab(box); }));
      await refreshData();
      renderTab(box);
    }

    function renderTab(box) {
      $$("[data-oft]", box).forEach((b) => {
        b.classList.toggle("active", b.dataset.oft === officeTab);
        const n = b.dataset.oft === "compradores" ? cache.buyers.reduce((a, x) => a + newMatches(x).length, 0)
          : b.dataset.oft === "contactos" ? cache.leads.filter((l) => !l.seen).length
          : b.dataset.oft === "agenda" ? cache.events.filter((e) => isAppt(e) && !e.done && dayKey(e.at) <= dayKey(Date.now())).length : 0;
        b.querySelector(".badge")?.remove();
        if (n) b.insertAdjacentHTML("beforeend", `<span class="badge">${n}</span>`);
      });
      const body = $("#ofBody", box);
      const gated = { agenda: "Agenda y visitas", cartera: "Cartera de inmuebles", compradores: "Compradores y avisos", contactos: "Widget de captación", estadisticas: "Estadísticas de tu actividad", agencia: "Panel de agencia" };
      if (gated[officeTab] && currentPlan() === "free") {
        body.innerHTML = `<div class="pro-card"><h3>🔒 ${esc(gated[officeTab])}</h3><p class="pro-muted" style="margin:0;">Disponible en el plan Pro.</p><div><button type="button" class="pro-btn primary" data-oft-go="plan">Ver planes</button></div></div>`;
        $("[data-oft-go]", body)?.addEventListener("click", () => { officeTab = "plan"; renderTab(box); });
        return;
      }
      ({ resumen: renderResumen, agenda: renderAgenda, cartera: renderCartera, compradores: renderCompradores, contactos: renderContactos, herramientas: renderHerramientas, plan: renderPlan, estadisticas: renderEstadisticas, agencia: renderAgencia }[officeTab] || renderResumen)(body, box);
    }

    function renderResumen(body, box) {
      const active = cache.props.filter((p) => !["vendido", "descartado"].includes(p.status));
      const nm = cache.buyers.reduce((a, b) => a + newMatches(b).length, 0);
      const nl = cache.leads.filter((l) => !l.seen).length;
      const todayAppts = cache.events.filter((e) => isAppt(e) && dayKey(e.at) === dayKey(Date.now()));
      const nextAppts = cache.events.filter((e) => isAppt(e) && !e.done && new Date(e.at) >= new Date(Date.now() - 3600000)).sort((a, b) => new Date(a.at) - new Date(b.at)).slice(0, 4);
      body.innerHTML = `
        <div class="of-kpis">
          <div class="of-kpi"><b>${active.length}</b><span>Inmuebles activos</span></div>
          <div class="of-kpi"><b>${cache.props.filter((p) => p.status === "captacion").length}</b><span>En captación</span></div>
          <div class="of-kpi"><b>${cache.buyers.length}</b><span>Compradores · ${nm} coincidencias nuevas</span></div>
          <div class="of-kpi"><b>${cache.leads.length}</b><span>Contactos web · ${nl} sin ver</span></div>
          <div class="of-kpi"><b>${todayAppts.length}</b><span>Citas hoy</span></div>
        </div>
        ${nextAppts.length ? `<div class="pro-card" style="margin-top:10px;"><h3>Próximas citas</h3>${nextAppts.map((e) => `<div class="pro-row"><span>${evIcon(e.kind)} ${esc(e.title || evLabel(e.kind))}</span><strong>${esc(dayTitle(dayKey(e.at)))} · ${esc(hhmm(e.at))}</strong></div>`).join("")}<div style="margin-top:6px;"><button type="button" class="pro-btn sm ghost" data-act="agenda">Ver agenda</button></div></div>` : ""}
        <div class="pro-card" style="margin-top:10px;">
          <h3>Acciones rápidas</h3>
          <div class="of-item-actions">
            ${state.catastro ? `<button type="button" class="pro-btn" data-act="save">💼 Guardar la parcela abierta</button><button type="button" class="pro-btn" data-act="report">📄 Informe de la parcela abierta</button>` : ""}
            <button type="button" class="pro-btn" data-act="hoja">✍️ Hoja de visita</button>
            <button type="button" class="pro-btn" data-act="docs">📑 Encargo, reserva o arras</button>
            <button type="button" class="pro-btn" data-act="buyer">➕ Nuevo comprador</button>
            <button type="button" class="pro-btn" data-act="prospect">🎯 Prospección en el mapa</button>
            <button type="button" class="pro-btn" data-act="calc">🧮 Calculadoras</button>
          </div>
        </div>
        ${nm ? `<div class="pro-note" style="margin-top:10px;">🔔 Hay <strong>${nm}</strong> inmuebles nuevos que encajan con tus compradores. Míralos en <strong>Compradores</strong>.</div>` : ""}
        ${nl ? `<div class="pro-note" style="margin-top:10px;">📩 Tienes <strong>${nl}</strong> contactos nuevos desde tu widget. Míralos en <strong>Contactos web</strong>.</div>` : ""}
        <div style="margin-top:10px;">${storageNote()}</div>`;
      $$("[data-act]", body).forEach((b) => b.addEventListener("click", async () => {
        const a = b.dataset.act;
        if (a === "save") { await saveCurrentToCartera(); await refreshData(); renderTab(box); }
        else if (a === "report") { closeModal(); window.VVPro.openReport(); }
        else if (a === "buyer") { officeTab = "compradores"; renderTab(box); $("[data-new-buyer]", box)?.click(); }
        else if (a === "prospect") { closeModal(); openProspect(); }
        else if (a === "calc") window.VVPro.openCalculators();
        else if (a === "agenda") { officeTab = "agenda"; renderTab(box); }
        else if (a === "hoja") openVisitSheet({});
        else if (a === "docs") chooseDocument({});
      }));
    }

    function renderCartera(body, box) {
      const filter = body.dataset.filter || "";
      const q = body.dataset.q || "";
      const list = cache.props.filter((p) => (!filter || p.status === filter) && (!q || norm(`${p.address} ${p.municipio} ${p.rc} ${p.owner_name}`).includes(norm(q))));
      body.innerHTML = `
        <div class="of-toolbar">
          <input class="pro-input" id="ofQ" placeholder="Buscar dirección, RC, propietario…" value="${esc(q)}" />
          <select class="pro-input" id="ofF" style="max-width:180px;"><option value="">Todos los estados</option>${STATUS.map(([k, l]) => `<option value="${k}" ${filter === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
          ${state.catastro ? `<button type="button" class="pro-btn sm" id="ofAddCur">➕ Añadir la parcela abierta</button>` : ""}
          <button type="button" class="pro-btn sm ghost" id="ofAddMan">➕ Añadir a mano</button>
        </div>
        <div class="of-list">${list.length ? list.map((p) => `
          <div class="of-item" data-id="${esc(p.id)}">
            <div class="of-item-top">
              <div><div class="of-item-title">${esc(p.address || "Sin dirección")}</div>
                <div class="of-item-meta">${esc([p.municipio, p.rc, p.sup ? `${fmtInt(p.sup)} m²` : "", p.price ? eur(+p.price) : ""].filter(Boolean).join(" · "))}</div></div>
              <span class="of-status st-${esc(p.status || "captacion")}">${esc(statusLabel(p.status))}</span>
            </div>
            ${p.owner_name || p.owner_phone ? `<div class="of-item-meta">👤 ${esc(p.owner_name || "")} ${p.owner_phone ? `· <a href="tel:${esc(tel(p.owner_phone))}">${esc(p.owner_phone)}</a>` : ""}</div>` : ""}
            ${p.notes ? `<div class="of-item-meta">📝 ${esc(p.notes)}</div>` : ""}
            <div class="of-item-meta">📂 Documentos: ${DOCS.filter(([k]) => p.docs?.[k]).length}/${DOCS.length}${+p.docs?.commission_pct ? ` · honorarios ${String(p.docs.commission_pct).replace(".", ",")} %` : ""} · actualizado ${esc(fmtDate(p.updated_at))}</div>
            <div class="of-item-actions">
              <select class="pro-input" data-st style="max-width:170px;min-height:30px;padding:4px 8px;font-size:0.76rem;">${STATUS.map(([k, l]) => `<option value="${k}" ${p.status === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
              ${Number.isFinite(+p.lat) && p.lat ? `<button type="button" class="pro-btn sm" data-go>📍 Mapa</button><button type="button" class="pro-btn sm" data-rep>📄 Informe</button><button type="button" class="pro-btn sm" data-share>📤 Compartir</button>` : ""}
              <button type="button" class="pro-btn sm ghost" data-hv-p>✍️ Hoja de visita</button>
              <button type="button" class="pro-btn sm ghost" data-doc-p>📑 Documentos</button>
              <button type="button" class="pro-btn sm ghost" data-hist-btn>🕘 Historial (${cache.events.filter((e) => e.property_id === p.id).length})</button>
              <button type="button" class="pro-btn sm ghost" data-edit>✏️ Editar</button>
              <button type="button" class="pro-btn sm danger" data-del>🗑</button>
            </div>
            <div class="ag-hist" data-hist hidden></div>
          </div>`).join("") : `<div class="of-empty">${cache.props.length ? "Ningún inmueble con ese filtro." : "Tu cartera está vacía. Abre una parcela en el mapa y pulsa «💼 Guardar en cartera», o añade uno a mano."}</div>`}</div>
        <div style="margin-top:10px;">${storageNote()}</div>`;
      const rerender = () => renderCartera(body, box);
      $("#ofQ", body).addEventListener("input", debounce((e) => { body.dataset.q = e.target.value; rerender(); $("#ofQ", body)?.focus(); }, 300));
      $("#ofF", body).addEventListener("change", (e) => { body.dataset.filter = e.target.value; rerender(); });
      $("#ofAddCur", body)?.addEventListener("click", async () => { await saveCurrentToCartera(); await refreshData(); rerender(); });
      $("#ofAddMan", body).addEventListener("click", () => editProperty(body, box, {}));
      $$(".of-item", body).forEach((el) => {
        const p = cache.props.find((x) => x.id === el.dataset.id);
        $("[data-st]", el)?.addEventListener("change", async (e) => {
          const to = e.target.value;
          await Store.save("crm_properties", { ...p, status: to });
          await logEvent({ kind: "estado", property_id: p.id, title: `Estado: ${statusLabel(p.status)} → ${statusLabel(to)}` });
          await refreshData(); rerender();
        });
        $("[data-hist-btn]", el)?.addEventListener("click", () => toggleHistory(el, (x) => x.property_id === p.id, rerender, body, { property_id: p.id }));
        $("[data-hv-p]", el)?.addEventListener("click", () => openVisitSheet({ property_id: p.id }));
        $("[data-doc-p]", el)?.addEventListener("click", () => chooseDocument({ property_id: p.id }));
        $("[data-go]", el)?.addEventListener("click", () => goToParcel(p.lat, p.lng, p.rc));
        $("[data-rep]", el)?.addEventListener("click", async () => { await goToParcel(p.lat, p.lng, p.rc); if (await waitForFicha(p.rc)) window.VVPro.openReport(); else showToast("No se pudo cargar la ficha del Catastro"); });
        $("[data-share]", el)?.addEventListener("click", async () => {
          await goToParcel(p.lat, p.lng, p.rc);
          if (await waitForFicha(p.rc)) window.VVPro.openShare({ title: p.address || "", price: p.price ? +p.price : null, op: p.status === "vendido" ? "info" : "venta" });
          else showToast("No se pudo cargar la ficha del Catastro");
        });
        $("[data-edit]", el)?.addEventListener("click", () => editProperty(body, box, p));
        $("[data-del]", el)?.addEventListener("click", async () => { if (!confirm("¿Borrar este inmueble de tu cartera?")) return; await Store.remove("crm_properties", p.id); await refreshData(); rerender(); });
      });
    }
    function editProperty(body, box, p) {
      body.innerHTML = propertyForm(p);
      $("[data-of-back]", body).addEventListener("click", () => renderCartera(body, box));
      $("#ofPropForm", body).addEventListener("submit", async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const docs = { ...(p.docs || {}) };
        $$("[data-pdoc]", body).forEach((c) => { docs[c.dataset.pdoc] = c.checked; });
        docs.commission_pct = num(f.get("commission_pct")) || null;
        try {
          const saved = await Store.save("crm_properties", { ...p, address: f.get("address"), municipio: f.get("municipio"), rc: String(f.get("rc") || "").toUpperCase().trim(),
            status: f.get("status"), price: num(f.get("price")), sup: num(f.get("sup")), owner_name: f.get("owner_name"), owner_phone: f.get("owner_phone"), notes: f.get("notes"), docs });
          const pid = saved?.id || p.id;
          if (p.id && (num(p.price) || null) !== (num(f.get("price")) || null)) await logEvent({ kind: "precio", property_id: pid, title: `Precio: ${p.price ? eur(+p.price) : "sin precio"} → ${num(f.get("price")) ? eur(num(f.get("price"))) : "sin precio"}` });
          if (p.id && p.status !== f.get("status")) await logEvent({ kind: "estado", property_id: pid, title: `Estado: ${statusLabel(p.status)} → ${statusLabel(f.get("status"))}` });
          showToast("Guardado");
        } catch (err) { showToast(`No se pudo guardar: ${err.message || err}`); }
        await refreshData();
        renderCartera(body, box);
      });
    }

    function renderCompradores(body, box) {
      body.innerHTML = `
        <div class="of-toolbar"><button type="button" class="pro-btn sm" data-new-buyer>➕ Nuevo comprador</button>
          <span class="pro-muted">Cada comprador se cruza con los anuncios publicados; te avisamos de las coincidencias nuevas.</span></div>
        <div class="of-list">${cache.buyers.length ? cache.buyers.map((b) => {
          const all = buyerMatches(b), nw = newMatches(b);
          const crit = [b.op === "alquilar" ? "Alquilar" : "Comprar", b.type && b.type !== "Cualquiera" ? b.type : "", b.zones, b.max_price ? `hasta ${eur(+b.max_price)}` : "", b.min_area ? `≥ ${fmtInt(b.min_area)} m²` : "", b.min_rooms ? `≥ ${b.min_rooms} hab.` : ""].filter(Boolean).join(" · ");
          return `<div class="of-item" data-id="${esc(b.id)}">
            <div class="of-item-top"><div><div class="of-item-title">${esc(b.name)}</div><div class="of-item-meta">${esc(crit)}</div></div>
              <span class="of-status" style="color:${nw.length ? "#dc2626" : "#64748b"}">${all.length} coincidencias${nw.length ? ` · ${nw.length} nuevas` : ""}${b.alert_email ? " · ✉️ avisos" : ""}</span></div>
            <div class="of-item-meta">${b.phone ? `📞 <a href="tel:${esc(tel(b.phone))}">${esc(b.phone)}</a> ` : ""}${b.email ? `✉️ <a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : ""}</div>
            ${b.notes ? `<div class="of-item-meta">📝 ${esc(b.notes)}</div>` : ""}
            <div class="of-item-actions">
              <button type="button" class="pro-btn sm" data-matches ${all.length ? "" : "disabled"}>🏠 Ver coincidencias</button>
              ${nw.length ? `<button type="button" class="pro-btn sm ghost" data-seen>✓ Marcar como vistas</button>` : ""}
              ${b.email && all.length ? `<button type="button" class="pro-btn sm ghost" data-mail>✉️ Enviar por email</button>` : ""}
              <button type="button" class="pro-btn sm ghost" data-hist-btn>🕘 Historial (${cache.events.filter((e) => e.buyer_id === b.id).length})</button>
              <button type="button" class="pro-btn sm ghost" data-edit>✏️ Editar</button>
              <button type="button" class="pro-btn sm danger" data-del>🗑</button>
            </div>
            <div class="of-list" data-mlist hidden></div>
            <div class="ag-hist" data-hist hidden></div>
          </div>`;
        }).join("") : `<div class="of-empty">Aún no tienes compradores. Añade lo que busca cada uno y te avisaremos cuando entre un inmueble que encaje.</div>`}</div>
        <div style="margin-top:10px;">${storageNote()}</div>`;
      const rerender = () => renderCompradores(body, box);
      $("[data-new-buyer]", body).addEventListener("click", () => editBuyer(body, box, {}));
      $$(".of-item", body).forEach((el) => {
        const b = cache.buyers.find((x) => x.id === el.dataset.id);
        $("[data-matches]", el)?.addEventListener("click", () => {
          const ml = $("[data-mlist]", el);
          ml.hidden = !ml.hidden;
          const seen = b.seen_ids || [];
          ml.innerHTML = buyerMatches(b).map((i) => `<div class="pro-row"><span>${seen.includes(String(i.id)) ? "" : "🆕 "}${esc(i.title || i.type)}${isDemoListing(i) ? " (ejemplo)" : ""}<br/><small>${esc(i.city || "")} · ${esc(fmtInt(i.area))} m² · ${esc(String(i.rooms ?? "—"))} hab.</small></span>
            <strong>${esc(eur(i.price))}${i.op === "alquilar" ? "/mes" : ""}<br/><button type="button" class="pro-btn sm ghost" data-golist="${esc(i.lat)},${esc(i.lng)}">📍</button></strong></div>`).join("");
          $$("[data-golist]", ml).forEach((g) => g.addEventListener("click", () => { const [la, ln] = g.dataset.golist.split(",").map(Number); closeModal(); VV.setAppMode("viviendia"); setTimeout(() => VV.map.setView([la, ln], 17), 200); }));
        });
        $("[data-hist-btn]", el)?.addEventListener("click", () => toggleHistory(el, (x) => x.buyer_id === b.id, rerender, body, { buyer_id: b.id }));
        $("[data-mail]", el)?.addEventListener("click", () => mailMatches(b, rerender));
        $("[data-seen]", el)?.addEventListener("click", async () => { await Store.save("crm_buyers", { ...b, seen_ids: buyerMatches(b).map((i) => String(i.id)) }); await refreshData(); rerender(); });
        $("[data-edit]", el)?.addEventListener("click", () => editBuyer(body, box, b));
        $("[data-del]", el)?.addEventListener("click", async () => { if (!confirm("¿Borrar este comprador?")) return; await Store.remove("crm_buyers", b.id); await refreshData(); rerender(); });
      });
    }
    // Email preparado con las coincidencias, para enviarlo desde el correo del agente
    async function mailMatches(b, rerender) {
      const nw = newMatches(b);
      const list = (nw.length ? nw : buyerMatches(b)).slice(0, 10);
      const site = location.href.replace(/[?#].*$/, "");
      const ag = getAgent();
      const lines = list.map((i) => `• ${i.title || i.type} — ${eur(i.price)}${i.op === "alquilar" ? "/mes" : ""} · ${fmtInt(i.area)} m²${i.rooms ? ` · ${i.rooms} hab.` : ""}${i.city ? ` · ${i.city}` : ""}\n  ${isDemoListing(i) ? site : `${site}?anuncio=${encodeURIComponent(i.id)}`}`);
      const bodyTxt = `Hola ${String(b.name || "").split(" ")[0]},\n\n${nw.length ? "Han entrado inmuebles nuevos" : "Te paso inmuebles"} que encajan con lo que buscas:\n\n${lines.join("\n\n")}\n\nSi alguno te interesa, dime y organizamos una visita.\n\nUn saludo,\n${[ag.name, ag.agency, ag.phone].filter(Boolean).join("\n")}`;
      const subject = `${list.length} inmueble${list.length === 1 ? "" : "s"} que encaja${list.length === 1 ? "" : "n"} con tu búsqueda`;
      location.href = `mailto:${encodeURIComponent(b.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyTxt)}`;
      await Store.save("crm_buyers", { ...b, seen_ids: [...new Set([...(b.seen_ids || []), ...list.map((i) => String(i.id))])] }).catch(() => {});
      await logEvent({ kind: "email", buyer_id: b.id, title: `Email con ${list.length} inmueble${list.length === 1 ? "" : "s"}`, text: list.map((i) => i.title || i.type).join(", ") });
      await refreshData();
      rerender();
    }
    function editBuyer(body, box, b) {
      body.innerHTML = buyerForm(b);
      $("[data-of-back]", body).addEventListener("click", () => renderCompradores(body, box));
      $("#ofBuyerForm", body).addEventListener("submit", async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const rec = { ...b, name: f.get("name"), phone: f.get("phone"), email: f.get("email"), op: f.get("op"), type: f.get("type"), zones: f.get("zones"),
          max_price: num(f.get("max_price")), min_area: num(f.get("min_area")), min_rooms: num(f.get("min_rooms")), notes: f.get("notes"),
          alert_email: f.get("alert_email") === "on" };
        if (rec.alert_email && !String(rec.email || "").includes("@")) { showToast("Para enviarle avisos, añade el email del comprador"); return; }
        if (rec.alert_email && !b.alert_email) rec.alert_consent_at = new Date().toISOString();
        // Un comprador nuevo empieza con lo que ya está publicado como "visto": los avisos son para lo que entre después
        if (!b.id) rec.seen_ids = buyerMatches(rec).map((i) => String(i.id));
        try { await Store.save("crm_buyers", rec); showToast("Comprador guardado"); } catch (err) { showToast(`No se pudo guardar: ${err.message || err}`); }
        await refreshData();
        renderCompradores(body, box);
      });
    }

    // ---------- Estadísticas del agente ----------
    async function renderEstadisticas(body) {
      body.innerHTML = `<div class="of-empty">Calculando…</div>`;
      const shares = await (window.VVPro?._p3?.listShares?.() || Promise.resolve([])).catch(() => []);
      const now = new Date();
      const mStart = (k) => new Date(now.getFullYear(), now.getMonth() - k, 1).getTime();
      const inMonth = (d, k) => { const t = new Date(d).getTime(); return t >= mStart(k) && t < (k === 0 ? Infinity : mStart(k - 1)); };
      const ev = cache.events;
      const count = (k, fn) => ({ cur: fn(0), prev: fn(1) });
      const kpis = [
        ["📄", "Informes generados", count(0, (k) => ev.filter((e) => e.kind === "informe" && inMonth(e.at || e.created_at, k)).length)],
        ["📤", "Fichas compartidas", count(0, (k) => shares.filter((s) => inMonth(s.created, k)).length)],
        ["👀", "Aperturas de tus fichas", { cur: shares.reduce((a, s) => a + (s.views || 0), 0), prev: null, note: "total acumulado" }],
        ["🌐", "Contactos del widget", count(0, (k) => cache.leads.filter((l) => inMonth(l.created_at, k)).length)],
        ["🏠", "Visitas hechas", count(0, (k) => ev.filter((e) => e.kind === "visita" && e.done && inMonth(e.at, k)).length)],
        ["✍️", "Hojas de visita firmadas", count(0, (k) => ev.filter((e) => e.kind === "hoja" && inMonth(e.at || e.created_at, k)).length)],
        ["✉️", "Cartas de captación", count(0, (k) => ev.filter((e) => e.kind === "carta" && inMonth(e.at || e.created_at, k)).reduce((a, e) => a + (parseInt(e.title, 10) || 1), 0))],
        ["💼", "Encargos nuevos", count(0, (k) => ev.filter((e) => e.kind === "estado" && /→\s*(Encargo|En venta)/i.test(e.title || "") && inMonth(e.at || e.created_at, k)).length)]
      ];
      const delta = (c) => {
        if (c.prev == null) return `<small class="pro-muted">${esc(c.note || "")}</small>`;
        const d = c.cur - c.prev;
        return `<small class="pro-muted">${d === 0 ? "igual que" : d > 0 ? `▲ ${d} más que` : `▼ ${-d} menos que`} el mes pasado (${c.prev})</small>`;
      };
      const monthName = now.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
      // Actividad de los últimos 6 meses (informes + fichas + visitas + contactos)
      const months = [5, 4, 3, 2, 1, 0].map((k) => {
        const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
        const n = ev.filter((e) => ["informe", "visita", "hoja", "carta"].includes(e.kind) && inMonth(e.at || e.created_at, k)).length
          + shares.filter((s) => inMonth(s.created, k)).length + cache.leads.filter((l) => inMonth(l.created_at, k)).length;
        return { label: d.toLocaleDateString("es-ES", { month: "short" }).replace(".", ""), n };
      });
      const max = Math.max(1, ...months.map((m) => m.n));
      const top = shares.filter((s) => s.views != null).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);
      body.innerHTML = `
        <div class="pro-card"><h3>Tu actividad en ${esc(monthName)}</h3>
          <div class="of-kpis st-kpis">${kpis.map(([ic, l, c]) => `<div class="of-kpi"><b>${ic} ${esc(fmtInt(c.cur))}</b><span>${esc(l)}</span>${delta(c)}</div>`).join("")}</div>
        </div>
        <div class="pro-card" style="margin-top:10px;"><h3>Actividad de los últimos 6 meses</h3>
          <div class="st-bars" role="img" aria-label="Acciones por mes">${months.map((m) => `<div class="st-bar" title="${esc(m.label)}: ${m.n} acciones"><b>${m.n}</b><i style="height:${Math.round((m.n / max) * 82)}%"></i><span>${esc(m.label)}</span></div>`).join("")}</div>
          <div class="pro-muted" style="font-size:.75rem;margin-top:6px;">Informes, fichas compartidas, visitas, hojas firmadas, cartas y contactos del widget.</div>
        </div>
        <div class="pro-card" style="margin-top:10px;"><h3>Fichas más vistas</h3>
          ${top.length ? top.map((s) => `<div class="pro-row"><span>${esc(s.title || "Inmueble")}</span><strong>${esc(fmtInt(s.views || 0))} aperturas</strong></div>`).join("") : `<div class="pro-muted">Cuando compartas fichas con enlace corto (con la sesión iniciada) verás aquí cuántas veces se abren.</div>`}
        </div>
        <div class="pro-card" style="margin-top:10px;" id="cmCard"></div>`;
      renderCommissions($("#cmCard", body));
    }

    // ---------- previsión de comisiones ----------
    const CM_PROB_DEFAULT = { captacion: 10, encargo: 30, en_venta: 45, reservado: 85 };
    function commissionRows(props) {
      const prob = { ...CM_PROB_DEFAULT, ...LS.get("viviendia_cm_prob_v1", {}) };
      const defPct = +LS.get("viviendia_cm_default_pct_v1", 3) || 3;
      const year = new Date().getFullYear();
      const fee = (p) => { const base = +p.docs?.sale_price || +p.price || 0; const pct = +p.docs?.commission_pct || defPct; return { base, pct, fee: base * pct / 100 }; };
      const rows = ["captacion", "encargo", "en_venta", "reservado"].map((st) => {
        const list = props.filter((p) => p.status === st);
        const pot = list.reduce((a, p) => a + fee(p).fee, 0);
        return { st, n: list.length, pot, prob: +prob[st] || 0, exp: pot * (+prob[st] || 0) / 100, noPrice: list.filter((p) => !fee(p).base).length };
      });
      const sold = props.filter((p) => p.status === "vendido" && new Date(p.updated_at || p.created_at || Date.now()).getFullYear() === year);
      const won = sold.reduce((a, p) => a + fee(p).fee, 0);
      return { rows, won, soldN: sold.length, defPct, prob, expected: rows.reduce((a, r) => a + r.exp, 0) };
    }
    function renderCommissions(card) {
      if (!card) return;
      const mine = cache.props.filter((p) => !p.owner_id || !VV.user || p.owner_id === VV.user.id);
      const c = commissionRows(mine);
      const maxPot = Math.max(1, ...c.rows.map((r) => r.pot));
      card.innerHTML = `<h3>💶 Previsión de comisiones</h3>
        <div class="of-kpis st-kpis">
          <div class="of-kpi"><b>${esc(eur(c.expected))}</b><span>Previsión ponderada de tu cartera</span><small class="pro-muted">honorarios × probabilidad de cierre</small></div>
          <div class="of-kpi"><b>${esc(eur(c.won))}</b><span>Cobradas en ${new Date().getFullYear()}</span><small class="pro-muted">${c.soldN} inmuebles vendidos</small></div>
          <div class="of-kpi"><b>${esc(eur(c.rows.reduce((a, r) => a + r.pot, 0)))}</b><span>Si se vendiera todo</span><small class="pro-muted">sin ponderar</small></div>
        </div>
        <div style="overflow-x:auto;margin-top:10px;"><table class="pro-table" style="width:100%;"><thead><tr><th>Estado</th><th class="n">Inmuebles</th><th class="n">Honorarios</th><th class="n">Prob. de cierre</th><th class="n">Previsión</th></tr></thead><tbody>
          ${c.rows.map((r) => `<tr><td>${esc(statusLabel(r.st))}${r.noPrice ? ` <small class="pro-muted">(${r.noPrice} sin precio)</small>` : ""}<div class="cm-bar"><i style="width:${Math.round(r.pot / maxPot * 100)}%"></i></div></td><td class="n">${r.n}</td><td class="n">${esc(eur(r.pot))}</td><td class="n"><input class="pro-input" data-cm-prob="${r.st}" value="${r.prob}" inputmode="numeric" style="width:64px;min-height:28px;padding:2px 6px;text-align:right;" aria-label="Probabilidad de cierre de ${esc(statusLabel(r.st))} en %" /> %</td><td class="n"><strong>${esc(eur(r.exp))}</strong></td></tr>`).join("")}
        </tbody></table></div>
        <div class="of-item-actions" style="margin-top:8px;"><label class="pro-field" style="max-width:220px;">Honorarios por defecto (%)<input class="pro-input" id="cmDefPct" value="${esc(String(c.defPct).replace(".", ","))}" inputmode="decimal" /></label></div>
        <div class="pro-muted" style="font-size:.75rem;">Se usa el precio de cada inmueble (o el precio de la reserva o las arras, si las has firmado) y sus honorarios; si no tiene, el porcentaje por defecto. Las probabilidades son tuyas: ajústalas a tu experiencia.</div>`;
      $$("[data-cm-prob]", card).forEach((i) => i.addEventListener("change", () => {
        const pr = LS.get("viviendia_cm_prob_v1", {});
        pr[i.dataset.cmProb] = Math.max(0, Math.min(100, num(i.value) || 0));
        LS.set("viviendia_cm_prob_v1", pr);
        renderCommissions(card);
      }));
      $("#cmDefPct", card).addEventListener("change", (e) => { LS.set("viviendia_cm_default_pct_v1", num(e.target.value) || 3); renderCommissions(card); });
    }

    // ---------- panel del responsable de agencia ----------
    async function renderAgencia(body, box) {
      if (!useRemote()) {
        body.innerHTML = `<div class="pro-card"><h3>🏢 Panel de agencia</h3><p class="pro-muted" style="margin:0;">Inicia sesión y crea tu agencia en <strong>Mi marca y plan</strong>. Tus agentes se unen con el código de invitación y aquí verás la actividad de cada uno.</p><div style="margin-top:8px;"><button type="button" class="pro-btn primary" data-ag-plan>Ir a Mi marca y plan</button></div></div>`;
        $("[data-ag-plan]", body).addEventListener("click", () => { officeTab = "plan"; renderTab(box); });
        return;
      }
      body.innerHTML = `<div class="of-empty">Cargando la agencia…</div>`;
      const { data: members, error } = await VV.sb.rpc("agency_members_info");
      if (error || !members?.length) {
        body.innerHTML = `<div class="pro-card"><h3>🏢 Panel de agencia</h3><p class="pro-muted" style="margin:0;">${error ? "No se pudo cargar la agencia. Si acabas de actualizar, ejecuta de nuevo <code>supabase/schema_pro.sql</code> en Supabase." : "Aún no perteneces a ninguna agencia. Créala en <strong>Mi marca y plan</strong> e invita a tus agentes con el código."}</p><div style="margin-top:8px;"><button type="button" class="pro-btn" data-ag-plan>Ir a Mi marca y plan</button></div></div>`;
        $("[data-ag-plan]", body).addEventListener("click", () => { officeTab = "plan"; renderTab(box); });
        return;
      }
      const me = members.find((m) => m.user_id === VV.user.id);
      const since = Date.now() - 30 * 86400000;
      const recent = (d) => new Date(d || 0).getTime() >= since;
      const rows = members.map((m) => {
        const props = cache.props.filter((p) => p.owner_id === m.user_id);
        const evs = cache.events.filter((e) => e.owner_id === m.user_id);
        const cm = commissionRows(props);
        return {
          m, active: props.filter((p) => !["vendido", "descartado"].includes(p.status)).length,
          encargos: evs.filter((e) => e.kind === "estado" && /→\s*Encargo/i.test(e.title || "") && recent(e.at || e.created_at)).length + evs.filter((e) => e.kind === "documento" && e.doc?.type === "encargo" && recent(e.at)).length,
          visitas: evs.filter((e) => e.kind === "visita" && e.done && recent(e.at)).length,
          docs: evs.filter((e) => (e.kind === "hoja" || e.kind === "documento") && recent(e.at || e.created_at)).length,
          buyers: cache.buyers.filter((b) => b.owner_id === m.user_id).length,
          sold: props.filter((p) => p.status === "vendido" && recent(p.updated_at)).length,
          expected: cm.expected
        };
      });
      const tot = (k) => rows.reduce((a, r) => a + r[k], 0);
      const isOwner = me?.role === "owner";
      body.innerHTML = `
        <div class="pro-card"><h3>🏢 Tu agencia · últimos 30 días</h3>
          <div class="of-kpis st-kpis">
            <div class="of-kpi"><b>${members.length}</b><span>Agentes</span></div>
            <div class="of-kpi"><b>${tot("active")}</b><span>Inmuebles activos</span></div>
            <div class="of-kpi"><b>${tot("visitas")}</b><span>Visitas hechas</span></div>
            <div class="of-kpi"><b>${tot("encargos")}</b><span>Encargos nuevos</span></div>
            <div class="of-kpi"><b>${tot("sold")}</b><span>Vendidos</span></div>
            <div class="of-kpi"><b>${esc(eur(tot("expected")))}</b><span>Previsión de comisiones</span></div>
          </div>
        </div>
        <div class="pro-card" style="margin-top:10px;overflow-x:auto;"><h3>Actividad por agente</h3>
          <table class="pro-table" style="width:100%;"><thead><tr><th>Agente</th><th class="n">Activos</th><th class="n">Compradores</th><th class="n">Visitas</th><th class="n">Encargos</th><th class="n">Documentos</th><th class="n">Vendidos</th><th class="n">Previsión</th></tr></thead><tbody>
            ${rows.sort((a, b) => b.expected - a.expected).map((r) => `<tr><td><b>${esc(r.m.name)}</b>${r.m.role === "owner" ? ' <small class="pro-muted">(responsable)</small>' : ""}${r.m.user_id === VV.user.id ? ' <small class="pro-muted">· tú</small>' : ""}${r.m.email ? `<br><small class="pro-muted">${esc(r.m.email)}</small>` : ""}</td><td class="n">${r.active}</td><td class="n">${r.buyers}</td><td class="n">${r.visitas}</td><td class="n">${r.encargos}</td><td class="n">${r.docs}</td><td class="n">${r.sold}</td><td class="n">${esc(eur(r.expected))}</td></tr>`).join("")}
          </tbody></table>
          <div class="pro-muted" style="font-size:.75rem;margin-top:6px;">Cada agente pone su nombre en <strong>Mi marca y plan</strong>. Se cuenta lo que cada uno guarda en su cartera, agenda e historial; los contactos del widget son privados de cada agente.${isOwner ? "" : " Como agente ves los mismos datos que el resto de la agencia."}</div>
        </div>`;
    }

    function renderContactos(body, box) {
      body.innerHTML = `
        <div class="pro-muted" style="margin-bottom:8px;">Propietarios que han pedido una valoración en tu widget «¿Cuánto vale tu casa?». Lo instalas en tu web desde <strong>Mi marca y plan</strong>.</div>
        <div class="of-list">${cache.leads.length ? cache.leads.map((l) => `
          <div class="of-item" data-id="${esc(l.id)}">
            <div class="of-item-top"><div><div class="of-item-title">${l.seen ? "" : "🆕 "}${esc(l.name || "Sin nombre")}</div>
              <div class="of-item-meta">${esc(l.address || "")}${l.sup ? ` · ${esc(fmtInt(l.sup))} m²` : ""}${l.estimate ? ` · estimación ${esc(eur(+l.estimate))}` : ""}</div></div>
              <span class="of-item-meta">${esc(fmtDate(l.created_at))}</span></div>
            <div class="of-item-meta">${l.phone ? `📞 <a href="tel:${esc(tel(l.phone))}">${esc(l.phone)}</a> ` : ""}${l.email ? `✉️ <a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : ""}</div>
            ${l.message ? `<div class="of-item-meta">💬 ${esc(l.message)}</div>` : ""}
            <div class="of-item-actions">
              <button type="button" class="pro-btn sm" data-tocart>💼 Pasar a cartera</button>
              ${l.seen ? "" : `<button type="button" class="pro-btn sm ghost" data-seen>✓ Visto</button>`}
              <button type="button" class="pro-btn sm danger" data-del>🗑</button>
            </div>
          </div>`).join("") : `<div class="of-empty">Aún no hay contactos. Cuando un propietario pida una valoración en tu widget, aparecerá aquí.</div>`}</div>`;
      const rerender = () => renderContactos(body, box);
      $$(".of-item", body).forEach((el) => {
        const l = cache.leads.find((x) => x.id === el.dataset.id);
        const markSeen = async () => {
          if (useRemote("leads")) await VV.sb.from("leads").update({ seen: true }).eq("id", l.id);
          else LS.set("viviendia_leads_v1", LS.get("viviendia_leads_v1", []).map((x) => (x.id === l.id ? { ...x, seen: true } : x)));
        };
        $("[data-seen]", el)?.addEventListener("click", async () => { await markSeen(); await refreshData(); rerender(); });
        $("[data-tocart]", el)?.addEventListener("click", async () => {
          await Store.save("crm_properties", { address: l.address || "", municipio: l.municipio || "", rc: l.rc || "", lat: l.lat, lng: l.lng, status: "captacion",
            sup: l.sup || null, price: null, owner_name: l.name || "", owner_phone: l.phone || "", notes: `Contacto del widget (${fmtDate(l.created_at)}). ${l.email ? `Email: ${l.email}. ` : ""}${l.message || ""}`.trim(), docs: {} });
          await markSeen();
          showToast("Añadido a tu cartera como captación");
          await refreshData();
          rerender();
        });
        $("[data-del]", el)?.addEventListener("click", async () => {
          if (!confirm("¿Borrar este contacto?")) return;
          if (useRemote("leads")) await VV.sb.from("leads").delete().eq("id", l.id);
          else LS.set("viviendia_leads_v1", LS.get("viviendia_leads_v1", []).filter((x) => x.id !== l.id));
          await refreshData();
          rerender();
        });
      });
    }

    function renderHerramientas(body) {
      body.innerHTML = `<div class="of-list">
        <div class="of-item"><div class="of-item-title">📄 Informe para el cliente</div><div class="of-item-meta">PDF con tu marca; eliges qué secciones imprimir. Se abre desde la ficha de una parcela.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="report" ${state.catastro ? "" : "disabled"}>Abrir con la parcela actual</button></div></div>
        <div class="of-item"><div class="of-item-title">🎯 Prospección</div><div class="of-item-meta">Encuentra edificios por año, uso, superficie y número de viviendas en la zona del mapa (datos del Catastro).</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="prospect">Abrir en el mapa</button></div></div>
        <div class="of-item"><div class="of-item-title">📤 Fichas compartidas</div><div class="of-item-meta">Los enlaces que has enviado por WhatsApp y cuántas veces se ha abierto cada uno.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="shares">Ver mis fichas</button></div></div>
        <div class="of-item"><div class="of-item-title">📦 Exportar e importar anuncios</div><div class="of-item-meta">XML Kyero, CSV o texto para publicar en otros portales, e importación de tu cartera desde XML o CSV.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="export">Exportar</button><button type="button" class="pro-btn sm ghost" data-t="import">Importar</button></div></div>
        <div class="of-item"><div class="of-item-title">📊 Demanda e índice Viviendia</div><div class="of-item-meta">Dónde buscan los compradores y con qué presupuesto, y el precio real de oferta, las rebajas y los días publicados por municipio.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="demand">Abrir</button></div></div>
        <div class="of-item"><div class="of-item-title">📰 Informe de mercado mensual</div><div class="of-item-meta">Un informe de la zona con tu marca para enviar a clientes y propietarios: precio, evolución, alquiler, rentabilidad, municipios cercanos y la actividad en Viviendia.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="market">Crear informe</button></div></div>
        <div class="of-item"><div class="of-item-title">🪪 Revisar documentos</div><div class="of-item-meta">Solo para el equipo de Viviendia: notas simples, certificados e ITE aportados por los anunciantes.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm ghost" data-t="docs">Abrir</button></div></div>
        <div class="of-item"><div class="of-item-title">🧮 Calculadoras</div><div class="of-item-meta">Gastos de compraventa por comunidad, cuota de hipoteca y rentabilidad.</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" data-t="calc">Abrir</button></div></div>
      </div>`;
      $$("[data-t]", body).forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.t === "report") { closeModal(); window.VVPro.openReport(); }
        else if (b.dataset.t === "prospect") { closeModal(); openProspect(); }
        else if (b.dataset.t === "shares") window.VVPro.openSharedList();
        else if (b.dataset.t === "demand") window.VVInmueble?.openDemand();
        else if (b.dataset.t === "docs") window.VVInmueble?.openReview();
        else if (b.dataset.t === "market") window.VVMarket?.open();
        else if (b.dataset.t === "export" || b.dataset.t === "import") window.VVPro.openExport({ tab: b.dataset.t === "import" ? "imp" : "exp" });
        else window.VVPro.openCalculators();
      }));
    }

    // ---------- mi marca, widget y plan ----------
    function widgetUrl() {
      const base = location.href.split("#")[0].split("?")[0].replace(/[^/]*$/, "");
      const a = getAgent();
      const params = new URLSearchParams();
      if (VV.user) params.set("agente", VV.user.id);
      if (a.agency || a.name) params.set("nombre", a.agency || a.name);
      if (a.color) params.set("color", a.color.replace("#", ""));
      return `${base}widget.html?${params}`;
    }
    function renderPlan(body, box) {
      const a = getAgent();
      const plan = currentPlan();
      const sub = P.getSubscription();
      const links = CFG.stripe || {};
      const payUrl = (u) => {
        if (!u) return "";
        const url = new URL(u);
        if (VV.user) { url.searchParams.set("client_reference_id", VV.user.id); if (VV.user.email) url.searchParams.set("prefilled_email", VV.user.email); }
        return url.toString();
      };
      const wUrl = widgetUrl();
      const embed = `<iframe src="${wUrl}" title="¿Cuánto vale tu casa?" style="width:100%;max-width:520px;height:640px;border:0;border-radius:16px;" loading="lazy"></iframe>`;
      body.innerHTML = `
        <div class="pro-card">
          <h3>Tus datos (aparecen en los informes y en el widget)</h3>
          <div class="pro-grid3">
            <label class="pro-field">Nombre<input data-ag="name" value="${esc(a.name)}" /></label>
            <label class="pro-field">Inmobiliaria<input data-ag="agency" value="${esc(a.agency)}" /></label>
            <label class="pro-field">Teléfono<input data-ag="phone" value="${esc(a.phone)}" inputmode="tel" /></label>
            <label class="pro-field">Email<input data-ag="email" value="${esc(a.email)}" inputmode="email" /></label>
            <label class="pro-field">Web<input data-ag="web" value="${esc(a.web)}" /></label>
            <label class="pro-field">Color de marca<input type="color" data-ag="color" value="${esc(a.color || "#6d28d9")}" /></label>
          </div>
          <div class="pro-muted">El logo se sube desde el informe (sección «Tu marca en el informe»).</div>
        </div>
        <div class="pro-card" style="margin-top:10px;">
          <h3>Widget «¿Cuánto vale tu casa?» para tu web</h3>
          <div class="pro-muted">Pega este código en tu web. El propietario obtiene una estimación y te deja su contacto, que llega a <strong>Contactos web</strong>.</div>
          ${VV.user ? "" : `<div class="pro-warn">Inicia sesión para que los contactos lleguen a tu cuenta. Sin sesión, el widget solo funciona como demostración en este navegador.</div>`}
          <div class="of-code" id="ofEmbed">${esc(embed)}</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm" id="ofCopyEmbed">📋 Copiar código</button><a class="pro-btn sm ghost" href="${esc(wUrl)}" target="_blank" rel="noopener">👁 Probar el widget</a></div>
        </div>
        <div class="pro-card" style="margin-top:10px;">
          <h3>Plan ${CFG.requirePlan ? `· actual: ${esc(PLAN_NAMES[plan] || plan)}` : ""}</h3>
          ${CFG.requirePlan ? "" : `<div class="pro-note">Todas las funciones están desbloqueadas porque el cobro aún no está activado (<code>requirePlan</code> en <code>config.js</code>). Cómo activarlo: <strong>PAGOS.md</strong>.</div>`}
          ${CFG.requirePlan && sub?.status === "trialing" ? `<div class="pro-note">🎁 Estás en la prueba gratis de Pro hasta el <strong>${esc(fmtDate(sub.current_period_end))}</strong>.</div>` : ""}
          ${CFG.requirePlan && plan === "free" && P.trialAvailable() ? `<div class="of-item-actions"><button type="button" class="pro-btn primary" id="ofTrial">🎁 Probar Pro ${CFG.trialDays || 14} días gratis, sin tarjeta</button></div>` : ""}
          <div class="of-item-actions"><a class="pro-btn sm ghost" href="precios.html" target="_blank" rel="noopener">Ver la página de planes</a></div>
          <div class="of-plan">
            <div class="pro-card ${plan === "free" && CFG.requirePlan ? "current" : ""}"><h3>Gratis</h3><ul><li>Visor de datos y portal</li><li>Ficha catastral, capas y calculadoras</li><li>Informe básico sin marca</li></ul></div>
            <div class="pro-card ${plan === "pro" && CFG.requirePlan ? "current" : ""}"><h3>Pro · agente${CFG.prices?.pro ? ` <small>${esc(CFG.prices.pro)}</small>` : ""}</h3><ul><li>Informe con tu marca y secciones a medida</li><li>Prospección por filtros catastrales</li><li>Cartera, compradores y avisos</li><li>Widget de captación para tu web</li></ul>
              ${links.pro ? `<a class="pro-btn primary sm" href="${esc(payUrl(links.pro))}" target="_blank" rel="noopener">Contratar Pro</a>` : ""}</div>
            <div class="pro-card ${plan === "agencia" && CFG.requirePlan ? "current" : ""}"><h3>Agencia${CFG.prices?.agencia ? ` <small>${esc(CFG.prices.agencia)}</small>` : ""}</h3><ul><li>Todo lo de Pro</li><li>Varios agentes con cartera compartida</li><li>Marca de la agencia</li></ul>
              ${links.agencia ? `<a class="pro-btn primary sm" href="${esc(payUrl(links.agencia))}" target="_blank" rel="noopener">Contratar Agencia</a>` : ""}</div>
          </div>
          ${sub ? `<div class="pro-muted">Suscripción: ${esc(PLAN_NAMES[sub.plan] || sub.plan)} · ${esc(sub.status)}${sub.current_period_end ? ` · hasta ${esc(fmtDate(sub.current_period_end))}` : ""}</div>` : ""}
          ${links.portal ? `<a class="pro-btn sm ghost" href="${esc(links.portal)}" target="_blank" rel="noopener">Gestionar mi suscripción</a>` : ""}
        </div>
        <div class="pro-card" style="margin-top:10px;">
          <h3>Agencia: compartir la cartera con tu equipo</h3>
          ${VV.user ? `<div class="pro-grid2">
              <label class="pro-field">Crear una agencia<input id="ofAgName" placeholder="Nombre de la agencia" /></label>
              <label class="pro-field">o unirte con un código<input id="ofAgCode" placeholder="Código de invitación" /></label>
            </div>
            <div class="of-item-actions"><button type="button" class="pro-btn sm" id="ofAgCreate">Crear agencia</button><button type="button" class="pro-btn sm ghost" id="ofAgJoin">Unirme</button></div>
            <div class="pro-muted" id="ofAgInfo"></div>`
          : `<div class="pro-muted">Inicia sesión para crear una agencia o unirte a una.</div>`}
        </div>`;
      $$("[data-ag]", body).forEach((el) => el.addEventListener("input", () => saveAgent({ [el.dataset.ag]: el.value })));
      $("#ofTrial", body)?.addEventListener("click", () => P.startTrial());
      $("#ofCopyEmbed", body)?.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(embed); showToast("Código copiado"); } catch (_) { showToast("Selecciona el código y cópialo a mano"); }
      });
      const info = $("#ofAgInfo", body);
      const loadAgency = async () => {
        if (!info || !useRemote()) { if (info) info.textContent = VV.user ? "Para usar agencias, ejecuta supabase/schema_pro.sql en tu proyecto." : ""; return; }
        const { data, error } = await VV.sb.from("agency_members").select("role, agencies(id,name,join_code)").eq("user_id", VV.user.id);
        if (error) { info.textContent = "Para usar agencias, ejecuta supabase/schema_pro.sql en tu proyecto."; return; }
        info.innerHTML = data?.length ? data.map((m) => `Agencia <strong>${esc(m.agencies?.name || "")}</strong> (${esc(m.role === "owner" ? "responsable" : "agente")})${m.role === "owner" ? ` · código para invitar: <code>${esc(m.agencies?.join_code || "")}</code>` : ""}`).join("<br/>") : "Aún no perteneces a ninguna agencia.";
      };
      $("#ofAgCreate", body)?.addEventListener("click", async () => {
        const name = $("#ofAgName", body).value.trim();
        if (!name) { showToast("Escribe el nombre de la agencia"); return; }
        const { error } = await VV.sb.rpc("create_agency", { p_name: name });
        showToast(error ? `No se pudo crear: ${error.message}` : "Agencia creada");
        loadAgency();
      });
      $("#ofAgJoin", body)?.addEventListener("click", async () => {
        const code = $("#ofAgCode", body).value.trim();
        if (!code) { showToast("Escribe el código"); return; }
        const { error } = await VV.sb.rpc("join_agency", { p_code: code });
        showToast(error ? `No se pudo unir: ${error.message}` : "Te has unido a la agencia");
        loadAgency();
      });
      loadAgency();
    }

    // =====================================================================
    // Prospección: edificios del Catastro (INSPIRE) en la zona visible
    // =====================================================================
    const USES = { "1_residential": "Residencial", "2_agriculture": "Agrario", "3_industrial": "Industrial", "4_1_office": "Oficinas", "4_2_retail": "Comercial", "4_3_publicServices": "Servicios públicos" };
    // UTM (ETRS89 ≈ WGS84) para pedir el área en el sistema que usa el Catastro
    const K0 = 0.9996, A = 6378137, F = 1 / 298.257222101, E2 = F * (2 - F), EP2 = E2 / (1 - E2);
    function ll2utm(lat, lng, zone) {
      const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180, p = lat * Math.PI / 180, l = lng * Math.PI / 180;
      const N = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = EP2 * Math.cos(p) ** 2, Aa = Math.cos(p) * (l - lon0);
      const M = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p)
        + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p));
      const x = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
      const y = K0 * (M + N * Math.tan(p) * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
      return [x, y];
    }
    function utm2ll(x, y, zone) {
      const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
      const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
      const mu = (y / K0) / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256));
      const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
        + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
      const N1 = A / Math.sqrt(1 - E2 * Math.sin(p1) ** 2), T1 = Math.tan(p1) ** 2, C1 = EP2 * Math.cos(p1) ** 2;
      const R1 = A * (1 - E2) / (1 - E2 * Math.sin(p1) ** 2) ** 1.5, D = (x - 500000) / (N1 * K0);
      const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
        + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
      const lng = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
      return [lat * 180 / Math.PI, lng * 180 / Math.PI];
    }
    const utmZone = (lng) => (lng < -12 ? 28 : lng < -6 ? 29 : lng < 0 ? 30 : 31);

    function parseBuildings(text, toLatLng) {
      if (/ExceptionReport|ExceptionText/i.test(text) && !/Building/.test(text)) throw new Error("El Catastro rechazó la consulta");
      const doc = VV.parseXml(text);
      if (doc.getElementsByTagName("parsererror").length) throw new Error("Respuesta no válida del Catastro");
      return VV.xmlAll(doc, "Building").map((b) => {
        const first = (n) => VV.xmlFirst(b, n)?.textContent?.trim() || "";
        const pos = first("posList").split(/\s+/).map(Number).filter(Number.isFinite);
        const pts = [];
        for (let i = 0; i + 1 < pos.length; i += 2) pts.push(toLatLng(pos[i], pos[i + 1]));
        const c = pts.length ? [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] : null;
        const ival = (n) => { const v = parseInt(first(n), 10); return Number.isFinite(v) ? v : null; };
        return {
          rc: first("localId"), use: first("currentUse"), year: parseInt(first("beginning").slice(0, 4), 10) || null,
          dwellings: ival("numberOfDwellings"), units: ival("numberOfBuildingUnits"),
          area: parseFloat(VV.xmlFirst(VV.xmlFirst(b, "officialArea") || b, "value")?.textContent || "") || null,
          cond: first("conditionOfConstruction"), pts, c
        };
      }).filter((b) => b.rc && b.c);
    }

    async function fetchBuildingsTile(s, w, n, e) {
      const z = utmZone((w + e) / 2);
      const [x1, y1] = ll2utm(s, w, z), [x2, y2] = ll2utm(n, e, z), [x3, y3] = ll2utm(s, e, z), [x4, y4] = ll2utm(n, w, z);
      const bb = [Math.min(x1, x4), Math.min(y1, y3), Math.max(x2, x3), Math.max(y2, y4)].map((v) => v.toFixed(1)).join(",");
      const base = `${VV.CAT_INSPIRE_BASE}/wfsBU.aspx?service=wfs&version=2.0.0&request=GetFeature&typenames=bu:Building`;
      try {
        const text = await VV.catFetch(`${base}&bbox=${bb}&srsname=EPSG::258${z}`, { json: false, timeout: 20000, retries: 1 });
        return parseBuildings(text, (a, b) => utm2ll(a, b, z));
      } catch (err) {
        // Alternativa: mismo recuadro en grados (latitud, longitud)
        const text = await VV.catFetch(`${base}&bbox=${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)}&srsname=EPSG::4326`, { json: false, timeout: 20000, retries: 1 });
        return parseBuildings(text, (a, b) => [a, b]);
      }
    }

    // La capa «Antigüedad de los edificios» del mapa reutiliza esta lectura
    if (window.VVPro?._internals) window.VVPro._internals.fetchBuildingsTile = fetchBuildingsTile;
    else window.VVBuildingsTile = fetchBuildingsTile;

    // Parcelas catastrales de la zona (para encontrar solares sin edificar)
    function parseParcels(text, toLatLng) {
      if (/ExceptionReport|ExceptionText/i.test(text) && !/CadastralParcel/.test(text)) {
        if (/No records/i.test(text)) return [];
        throw new Error("El Catastro rechazó la consulta");
      }
      const doc = VV.parseXml(text);
      if (doc.getElementsByTagName("parsererror").length) throw new Error("Respuesta no válida del Catastro");
      return VV.xmlAll(doc, "CadastralParcel").map((cp) => {
        const first = (n) => VV.xmlFirst(cp, n)?.textContent?.trim() || "";
        const pos = first("posList").split(/\s+/).map(Number).filter(Number.isFinite);
        const pts = [];
        for (let i = 0; i + 1 < pos.length; i += 2) pts.push(toLatLng(pos[i], pos[i + 1]));
        const c = pts.length ? [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] : null;
        return { rc: first("nationalCadastralReference") || first("localId"), area: parseFloat(first("areaValue")) || null, pts, c };
      }).filter((p) => p.rc && p.c);
    }
    async function fetchParcelsTile(s, w, n, e) {
      const z = utmZone((w + e) / 2);
      const [x1, y1] = ll2utm(s, w, z), [x2, y2] = ll2utm(n, e, z), [x3, y3] = ll2utm(s, e, z), [x4, y4] = ll2utm(n, w, z);
      const bb = [Math.min(x1, x4), Math.min(y1, y3), Math.max(x2, x3), Math.max(y2, y4)].map((v) => v.toFixed(1)).join(",");
      const text = await VV.catFetch(`${VV.CAT_INSPIRE_BASE}/wfsCP.aspx?service=wfs&version=2.0.0&request=GetFeature&typenames=cp:CadastralParcel&bbox=${bb}&srsname=EPSG::258${z}`, { json: false, timeout: 25000, retries: 1 });
      return parseParcels(text, (a, b) => utm2ll(a, b, z));
    }
    const isRustic = (rc) => /^\d{5}[A-Z]\d{8}/.test(String(rc || ""));
    // Solar: parcela urbana sin ningún edificio del Catastro
    function vacantParcels(parcels, buildings) {
      const built = new Set(buildings.map((b) => String(b.rc).slice(0, 14)));
      return parcels.filter((p) => !isRustic(p.rc) && !built.has(String(p.rc).slice(0, 14)))
        .map((p) => ({ rc: p.rc, use: "solar", solar: true, year: null, dwellings: 0, units: 0, area: p.area, cond: "", pts: p.pts, c: p.c }));
    }

    const PRESETS = {
      captacion: { label: "🧲 Mapa de captación (todo junto)", mode: "captacion", f: {} },
      solares: { label: "🟩 Solares sin edificar", mode: "solares", f: { areaMin: 100 } },
      casas: { label: "🏡 Casas grandes antiguas", f: { use: "1_residential", dwMin: 1, dwMax: 1, areaMin: 200, yearMax: 1985 } },
      rehab: { label: "🏚 Edificios a rehabilitar", f: { use: "1_residential", dwMin: 4, yearMax: 1965 } },
      sinviv: { label: "🏢 Edificios de un solo dueño", f: { use: "1_residential", dwMin: 2, unitsEqDw: true, yearMax: 1990 } },
      locales: { label: "🏪 Locales y naves", f: { use: "comercial_ind" } },
      ruina: { label: "⚠️ En ruina o mal estado", f: { cond: "bad" } },
      ite: { label: "📅 Les toca la ITE", mode: "ite", f: { use: "1_residential", dwMin: 2 } },
      estancados: { label: "⏳ Anuncios estancados", mode: "estancados", f: {} }
    };
    // ITE: edificios a los que les toca la inspección este año o el siguiente (primera o renovación cada 10 años)
    let iteZone = null;
    async function iteCandidates(list) {
      const c = VV.map.getCenter();
      const key = `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`;
      if (!iteZone || iteZone.key !== key) {
        const z = await VV.zoneCodes(c.lat, c.lng).catch(() => null);
        iteZone = { key, prov: z?.prov || "", muni: z?.muni || "" };
      }
      const now = new Date().getFullYear();
      return list.map((b) => {
        if (!b.year || !VV.iteStatus) return null;
        const st = VV.iteStatus({ prov: iteZone.prov, muni: iteZone.muni, year: b.year, units: b.dwellings || 0, resid: true });
        if (!st?.due) return null;
        let when = st.due;
        while (when < now) when += 10;
        return when <= now + 1 ? { ...b, iteYear: when, iteFirst: when === st.due, iteRule: st.rule?.name || "ITE" } : null;
      }).filter(Boolean);
    }
    // Anuncios de la zona visible que llevan mucho tiempo publicados o han bajado de precio
    async function stagnantListings() {
      const b = VV.map.getBounds();
      const items = (VV.getAllListings() || []).filter((it) => b.contains([it.lat, it.lng]));
      const out = [];
      for (const it of items.slice(0, 80)) {
        const h = await Promise.resolve(window.VVInmueble?.getHistory(it)).catch(() => null);
        const created = h?.created_at || it.createdAt;
        const days = created ? Math.floor((Date.now() - new Date(created)) / 86400000) : null;
        const prices = h?.prices || [];
        const first = prices.length ? +prices[0][1] : null;
        const drop = first && +it.price < first ? ((first - it.price) / first) * 100 : 0;
        if ((days != null && days >= 60) || drop >= 3) out.push({ it, days, drop, views: h?.views_total ?? null });
      }
      return out.sort((a, b2) => (b2.days || 0) - (a.days || 0));
    }
    let pp = null;      // panel
    let ppLayer = null; // capa del mapa
    let ppData = [];    // edificios descargados
    let ppKey = "";
    let ppParcels = []; // parcelas descargadas (modo solares)
    let ppParcelKey = "";
    function ppFilters() {
      const g = (id) => num($(`#${id}`, pp)?.value);
      return { use: $("#ppUse", pp).value, yearMin: g("ppYmin"), yearMax: g("ppYmax"), dwMin: g("ppDmin"), dwMax: g("ppDmax"), areaMin: g("ppAmin"), areaMax: g("ppAmax"), cond: $("#ppCond", pp).value, unitsEqDw: pp.dataset.unitsEqDw === "1" };
    }
    function applyFilters(list, f) {
      return list.filter((b) => {
        if (f.use === "comercial_ind") { if (!["3_industrial", "4_2_retail", "4_1_office"].includes(b.use)) return false; }
        else if (f.use && b.use !== f.use) return false;
        if (f.yearMin && (!b.year || b.year < f.yearMin)) return false;
        if (f.yearMax && (!b.year || b.year > f.yearMax)) return false;
        if (f.dwMin != null && (b.dwellings ?? 0) < f.dwMin) return false;
        if (f.dwMax != null && (b.dwellings ?? 0) > f.dwMax) return false;
        if (f.areaMin && (!b.area || b.area < f.areaMin)) return false;
        if (f.areaMax && (!b.area || b.area > f.areaMax)) return false;
        if (f.cond === "bad" && !["ruin", "declined"].includes(b.cond)) return false;
        return true;
      });
    }
    function openProspect() {
      if (!requirePro("Prospección")) return;
      if (state.mode !== "data") VV.setAppMode("data");
      VV.setDataPopupVisible?.(false);
      if (!pp) {
        pp = document.createElement("aside");
        pp.className = "pp-panel";
        pp.setAttribute("aria-label", "Prospección");
        document.body.appendChild(pp);
        ppLayer = L.layerGroup().addTo(VV.map);
      }
      pp.innerHTML = `${head("🎯 Prospección", "Edificios del Catastro en la zona visible")}
        <div class="pro-body">
          <div class="pp-presets">${Object.entries(PRESETS).map(([k, p]) => `<button type="button" class="pro-btn sm ghost" data-preset="${k}">${esc(p.label)}</button>`).join("")}</div>
          <div class="pro-grid2">
            <label class="pro-field">Uso<select id="ppUse"><option value="">Todos</option>${Object.entries(USES).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}<option value="comercial_ind">Comercial, oficinas o industrial</option></select></label>
            <label class="pro-field">Estado<select id="ppCond"><option value="">Cualquiera</option><option value="bad">Ruina o deficiente</option></select></label>
            <label class="pro-field">Año desde<input id="ppYmin" inputmode="numeric" /></label>
            <label class="pro-field">Año hasta<input id="ppYmax" inputmode="numeric" /></label>
            <label class="pro-field">Viviendas mín.<input id="ppDmin" inputmode="numeric" /></label>
            <label class="pro-field">Viviendas máx.<input id="ppDmax" inputmode="numeric" /></label>
            <label class="pro-field">m² construidos mín.<input id="ppAmin" inputmode="numeric" /></label>
            <label class="pro-field">m² construidos máx.<input id="ppAmax" inputmode="numeric" /></label>
          </div>
          <div class="of-item-actions"><button type="button" class="pro-btn primary" id="ppRun">🔍 Buscar en la zona visible</button><button type="button" class="pro-btn ghost sm" id="ppCsv" disabled>⬇ CSV</button><button type="button" class="pro-btn ghost sm" id="ppLetters" disabled>✉️ Cartas</button><button type="button" class="pro-btn ghost sm" id="ppClear">Limpiar</button></div>
          <div class="pro-muted" id="ppStatus">Mueve el mapa a la zona que quieres trabajar (un barrio o una urbanización) y pulsa Buscar.</div>
          <div class="pp-res" id="ppRes"></div>
          <div class="pro-muted">Datos públicos del Catastro (sin titulares). Úsalos para planificar buzoneo o visitas; respeta el RGPD y las listas Robinson.</div>
        </div>`;
      pp.classList.add("open");
      $("[data-pro-close]", pp).addEventListener("click", closeProspect);
      $$("[data-preset]", pp).forEach((b) => b.addEventListener("click", () => {
        const f = PRESETS[b.dataset.preset].f;
        $("#ppUse", pp).value = f.use || ""; $("#ppCond", pp).value = f.cond || "";
        $("#ppYmin", pp).value = f.yearMin ?? ""; $("#ppYmax", pp).value = f.yearMax ?? "";
        $("#ppDmin", pp).value = f.dwMin ?? ""; $("#ppDmax", pp).value = f.dwMax ?? "";
        $("#ppAmin", pp).value = f.areaMin ?? ""; $("#ppAmax", pp).value = f.areaMax ?? "";
        pp.dataset.unitsEqDw = f.unitsEqDw ? "1" : "";
        pp.dataset.mode = PRESETS[b.dataset.preset].mode || "";
        $$("[data-preset]", pp).forEach((x) => x.classList.toggle("ghost", x !== b));
        if (pp.dataset.mode === "estancados") { showStagnant(); return; }
        if (ppData.length && (pp.dataset.mode !== "solares" || ppParcels.length)) showResults(); else runProspect();
      }));
      $$("select, input", pp).forEach((el) => el.addEventListener("input", debounce(() => { pp.dataset.unitsEqDw = ""; if (el.id === "ppUse" || el.id === "ppCond") pp.dataset.mode = ""; if (ppData.length) showResults(); }, 350)));
      $("#ppRun", pp).addEventListener("click", runProspect);
      $("#ppClear", pp).addEventListener("click", () => { ppData = []; ppKey = ""; ppParcels = []; ppParcelKey = ""; $("#ppLetters", pp).disabled = true; ppLayer.clearLayers(); $("#ppRes", pp).innerHTML = ""; $("#ppStatus", pp).textContent = "Resultados borrados."; $("#ppCsv", pp).disabled = true; });
      $("#ppCsv", pp).addEventListener("click", exportCsv);
      $("#ppLetters", pp).addEventListener("click", () => openLetters(pp._res || [], pp.dataset.mode === "solares"));
    }
    function closeProspect() {
      pp?.classList.remove("open");
      ppLayer?.clearLayers();
    }
    async function showStagnant() {
      const status = $("#ppStatus", pp);
      status.textContent = "Buscando anuncios de la zona visible…";
      ppLayer.clearLayers();
      const list = await stagnantListings();
      status.textContent = list.length
        ? `${fmtInt(list.length)} anuncios llevan 60 días o más publicados o han bajado de precio. Son propietarios que quizá agradezcan ayuda profesional.`
        : "No hay anuncios estancados en la zona visible. Aleja el mapa o prueba en otra zona.";
      list.forEach(({ it }) => L.circleMarker([it.lat, it.lng], { radius: 8, color: "#d97706", weight: 2, fillColor: "#f59e0b", fillOpacity: 0.6 }).addTo(ppLayer).on("click", () => VV.openListing(it.id)));
      $("#ppRes", pp).innerHTML = list.map(({ it, days, drop, views }, i) => `<div class="pp-item" data-st="${i}">
          <b>${esc(it.title || it.type)}${it.demo ? " · ejemplo" : ""}</b>
          <div>${esc(VV.formatPrice ? VV.formatPrice(it) : fmtEur(it.price))} · ${days != null ? `${fmtInt(days)} días publicado` : "fecha desconocida"}${drop >= 1 ? ` · ha bajado ${esc(String(Math.round(drop)))} %` : ""}${views != null ? ` · ${fmtInt(views)} visitas` : ""}</div>
          <div>${esc(it.zone || it.city || "")}</div>
        </div>`).join("");
      $$("[data-st]", pp).forEach((el) => el.addEventListener("click", () => VV.openListing(list[+el.dataset.st].it.id)));
      $("#ppCsv", pp).disabled = true; $("#ppLetters", pp).disabled = true;
      pp._res = [];
    }
    async function runProspect() {
      if (pp.dataset.mode === "estancados") return showStagnant();
      const b = VV.map.getBounds();
      const s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast();
      const hKm = distKm(s, w, n, w), wKm = distKm(s, w, s, e);
      const area = hKm * wKm;
      const status = $("#ppStatus", pp);
      if (area > 9) { status.innerHTML = `<span style="color:var(--tx-warn)">La zona visible es muy grande (${area.toFixed(1).replace(".", ",")} km²). Acércate a un barrio o municipio pequeño (máx. ≈ 9 km²).</span>`; return; }
      const key = [s, w, n, e].map((v) => v.toFixed(4)).join(",");
      if (key !== ppKey) {
        const per = Math.max(1, Math.ceil(Math.sqrt(area / 0.8)));
        const tiles = [];
        for (let i = 0; i < per; i++) for (let j = 0; j < per; j++) tiles.push([s + (n - s) * i / per, w + (e - w) * j / per, s + (n - s) * (i + 1) / per, w + (e - w) * (j + 1) / per]);
        const byRc = new Map();
        let failed = 0;
        for (let k = 0; k < tiles.length; k++) {
          status.textContent = `Consultando el Catastro… ${k + 1}/${tiles.length}`;
          try { (await fetchBuildingsTile(...tiles[k])).forEach((bd) => byRc.set(bd.rc, bd)); } catch (_) { failed++; }
        }
        if (failed === tiles.length) { status.innerHTML = `<span style="color:var(--tx-err)">El Catastro no responde ahora mismo. Vuelve a intentarlo en unos minutos.</span>`; return; }
        ppData = [...byRc.values()];
        ppKey = key;
        ppParcels = []; ppParcelKey = "";
        if (failed) showToast(`${failed} de ${tiles.length} partes de la zona no respondieron`);
      }
      if (pp.dataset.mode === "solares" && ppParcelKey !== key) {
        const per = Math.max(1, Math.ceil(Math.sqrt(area / 0.5)));
        const byRc = new Map();
        let failed = 0, total = per * per;
        for (let i = 0; i < per; i++) for (let j = 0; j < per; j++) {
          status.textContent = `Consultando las parcelas del Catastro… ${i * per + j + 1}/${total}`;
          try { (await fetchParcelsTile(s + (n - s) * i / per, w + (e - w) * j / per, s + (n - s) * (i + 1) / per, w + (e - w) * (j + 1) / per)).forEach((p) => byRc.set(p.rc, p)); } catch (_) { failed++; }
        }
        if (failed === total) { status.innerHTML = `<span style="color:var(--tx-err)">El Catastro no devuelve las parcelas ahora mismo. Vuelve a intentarlo en unos minutos.</span>`; return; }
        ppParcels = [...byRc.values()];
        ppParcelKey = key;
      }
      await showResults();
    }
    // Mapa de captación: cada edificio suma puntos por cada señal de posible venta
    const CAP_COLORS = { 3: "#dc2626", 2: "#f97316", 1: "#eab308" };
    async function captacionScores() {
      const now = new Date().getFullYear();
      const resid = ppData.filter((b) => b.use === "1_residential");
      const iteMap = new Map((await iteCandidates(resid.filter((b) => (b.dwellings ?? 0) >= 2))).map((b) => [b.rc, b]));
      const stagnant = await stagnantListings().catch(() => []);
      const out = [];
      for (const b of ppData) {
        const why = [];
        let score = 0;
        const ite = iteMap.get(b.rc);
        if (ite) { score += 3; why.push(`ITE ${ite.iteYear}`); }
        if (b.cond === "ruin") { score += 3; why.push("En ruina"); }
        else if (b.cond === "declined") { score += 2; why.push("Estado deficiente"); }
        if (b.use === "1_residential") {
          const dw = b.dwellings ?? 0;
          if (dw === 1 && (b.area || 0) >= 200 && b.year && b.year <= 1985) { score += 2; why.push("Casa grande antigua"); }
          if (dw >= 2 && b.units && b.units <= dw + 2 && b.year && b.year <= 1990) { score += 2; why.push("Edificio de un solo dueño"); }
          if (dw >= 4 && b.year && b.year <= 1965) { score += 2; why.push("A rehabilitar"); }
          if (b.year && now - b.year >= 60 && !why.length) { score += 1; why.push(`${now - b.year} años`); }
        }
        const near = stagnant.filter(({ it }) => VV.map.distance([it.lat, it.lng], b.c) <= 60);
        if (near.length) { score += 2; why.push(near.some((x) => x.drop >= 3) ? "Anuncio con bajada de precio" : "Anuncio estancado"); }
        if (score > 0) out.push({ ...b, capScore: score, capWhy: why, capLevel: score >= 4 ? 3 : score >= 2 ? 2 : 1 });
      }
      out.sort((a, b2) => b2.capScore - a.capScore || (b2.area || 0) - (a.area || 0));
      return { list: out, stagnant };
    }
    async function showCaptacion() {
      const status = $("#ppStatus", pp);
      status.textContent = "Calculando la puntuación de cada edificio…";
      const { list, stagnant } = await captacionScores();
      const shown = list.slice(0, 300);
      ppLayer.clearLayers();
      shown.forEach((bd) => {
        const col = CAP_COLORS[bd.capLevel];
        const poly = L.polygon(bd.pts, { color: col, weight: 2, fillColor: col, fillOpacity: 0.45 }).addTo(ppLayer);
        poly.bindTooltip(`${bd.capScore} pts · ${bd.capWhy.join(" · ")}`, { sticky: true });
        poly.on("click", (ev) => { L.DomEvent.stopPropagation(ev); pickBuilding(bd); });
      });
      stagnant.forEach(({ it }) => L.circleMarker([it.lat, it.lng], { radius: 7, color: "#7c3aed", weight: 2, fillColor: "#a855f7", fillOpacity: 0.7 }).addTo(ppLayer)
        .bindTooltip("Anuncio estancado o con bajada de precio").on("click", () => VV.openListing(it.id)));
      const n3 = list.filter((b) => b.capLevel === 3).length, n2 = list.filter((b) => b.capLevel === 2).length, n1 = list.filter((b) => b.capLevel === 1).length;
      status.innerHTML = list.length
        ? `<b>${fmtInt(list.length)}</b> edificios con alguna señal de posible venta (de ${fmtInt(ppData.length)}).
           <div class="cap-legend"><span><i style="background:${CAP_COLORS[3]}"></i>Alta (${fmtInt(n3)})</span><span><i style="background:${CAP_COLORS[2]}"></i>Media (${fmtInt(n2)})</span><span><i style="background:${CAP_COLORS[1]}"></i>Baja (${fmtInt(n1)})</span><span><i style="background:#a855f7;border-radius:50%"></i>Anuncios estancados (${fmtInt(stagnant.length)})</span></div>`
        : "No hay edificios con señales de venta en la zona visible. Prueba en otra zona.";
      $("#ppRes", pp).innerHTML = shown.map((bd, i) => `<div class="pp-item" data-i="${i}">
          <b><span class="cap-score" style="background:${CAP_COLORS[bd.capLevel]}">${bd.capScore}</span> ${esc(USES[bd.use] || bd.use || "Edificio")} · ${bd.year ? esc(String(bd.year)) : "año ?"}</b>
          <div>${bd.capWhy.map((w) => `<span class="cap-why">${esc(w)}</span>`).join(" ")}</div>
          <div>${esc(fmtInt(bd.area || 0))} m² · ${esc(String(bd.dwellings ?? 0))} viviendas · RC ${esc(bd.rc)} <button type="button" class="pro-btn sm ghost" data-save="${i}" style="min-height:24px;padding:2px 8px;">💼</button></div>
        </div>`).join("");
      $$(".pp-item", pp).forEach((el) => el.addEventListener("click", (ev) => {
        const bd = shown[+el.dataset.i];
        if (ev.target.closest("[data-save]")) { ev.stopPropagation(); saveBuilding(bd); return; }
        pickBuilding(bd);
      }));
      $("#ppCsv", pp).disabled = !list.length;
      $("#ppLetters", pp).disabled = !list.length;
      pp._res = list;
    }

    async function showResults() {
      if (pp.dataset.mode === "captacion") return showCaptacion();
      const f = ppFilters();
      const solares = pp.dataset.mode === "solares";
      let res = solares
        ? vacantParcels(ppParcels, ppData).filter((p) => (!f.areaMin || (p.area || 0) >= f.areaMin) && (!f.areaMax || (p.area || 0) <= f.areaMax))
        : applyFilters(ppData, f);
      if (!solares && f.unitsEqDw) res = res.filter((b) => b.units && b.dwellings && b.units <= b.dwellings + 2);
      const iteMode = pp.dataset.mode === "ite";
      if (iteMode) res = await iteCandidates(res);
      res.sort((a, b) => (b.area || 0) - (a.area || 0));
      const status = $("#ppStatus", pp);
      status.textContent = iteMode
        ? `${fmtInt(res.length)} edificios de viviendas deben pasar la inspección técnica este año o el próximo. Las comunidades suelen afrontar derramas: buen momento para ofrecer una valoración.`
        : solares
        ? `${fmtInt(res.length)} solares urbanos sin edificar en la zona (de ${fmtInt(ppParcels.length)} parcelas). Compruébalos en la ficha: el Catastro puede no tener aún una obra reciente.`
        : `${fmtInt(res.length)} de ${fmtInt(ppData.length)} edificios cumplen los filtros${res.length > 300 ? " (se muestran los 300 más grandes)" : ""}.`;
      const shown = res.slice(0, 300);
      ppLayer.clearLayers();
      const color = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#a855f7";
      shown.forEach((bd) => {
        const col = bd.solar ? "#16a34a" : color;
        const poly = L.polygon(bd.pts, { color: col, weight: 2, fillColor: col, fillOpacity: bd.solar ? 0.25 : 0.35, dashArray: bd.solar ? "5 4" : null }).addTo(ppLayer);
        poly.on("click", (ev) => { L.DomEvent.stopPropagation(ev); pickBuilding(bd); });
        bd._poly = poly;
      });
      $("#ppRes", pp).innerHTML = shown.map((bd, i) => `<div class="pp-item" data-i="${i}">
          ${bd.solar ? `<b>🟩 Solar sin edificar</b><div>${esc(fmtInt(bd.area || 0))} m² de parcela</div>` : `<b>${esc(USES[bd.use] || bd.use || "Edificio")} · ${bd.year ? esc(String(bd.year)) : "año ?"}${bd.iteYear ? ` · 📅 ${esc(bd.iteRule)} ${bd.iteFirst ? "por primera vez" : "(renovación)"} en ${bd.iteYear}` : ""}</b>
          <div>${esc(fmtInt(bd.area || 0))} m² · ${esc(String(bd.dwellings ?? 0))} viviendas · ${esc(String(bd.units ?? "?"))} inmuebles${bd.cond && bd.cond !== "functional" ? ` · ${bd.cond === "ruin" ? "ruina" : "deficiente"}` : ""}</div>`}
          <div>RC ${esc(bd.rc)} <button type="button" class="pro-btn sm ghost" data-save="${i}" style="min-height:24px;padding:2px 8px;">💼</button></div>
        </div>`).join("");
      $$(".pp-item", pp).forEach((el) => el.addEventListener("click", (ev) => {
        const bd = shown[+el.dataset.i];
        if (ev.target.closest("[data-save]")) { ev.stopPropagation(); saveBuilding(bd); return; }
        pickBuilding(bd);
      }));
      $("#ppCsv", pp).disabled = !res.length;
      $("#ppLetters", pp).disabled = !res.length;
      pp._res = res;
    }
    function pickBuilding(bd) {
      $$(".pp-item", pp).forEach((x) => x.classList.remove("hl"));
      VV.inspectPointData(bd.c[0], bd.c[1], bd.rc.slice(0, 14));
      if (window.innerWidth <= 768) pp.classList.remove("open");
    }
    async function saveBuilding(bd) {
      const all = await Store.list("crm_properties").catch(() => []);
      if (all.some((p) => String(p.rc || "").slice(0, 14) === bd.rc.slice(0, 14))) { showToast("Ya está en tu cartera"); return; }
      await Store.save("crm_properties", { rc: bd.rc, address: `${bd.solar ? "Solar" : "Edificio"} ${bd.rc}`, municipio: "", lat: bd.c[0], lng: bd.c[1], status: "captacion", sup: bd.area, price: null,
        owner_name: "", owner_phone: "", notes: bd.solar ? `Prospección: solar sin edificar, ${fmtInt(bd.area || 0)} m² de parcela.` : `Prospección: ${USES[bd.use] || bd.use}, ${bd.year || "año ?"}, ${bd.dwellings ?? 0} viviendas.`, docs: {} });
      showToast("💼 Añadido a tu cartera");
      refreshData();
    }
    // ---------- cartas de captación (buzoneo) ----------
    const LETTER_KEY = "viviendia_letter_v1";
    const letterDefault = (solar) => solar
      ? `Estimada propiedad:\n\nSoy {agente}, de {agencia}. Trabajo en {municipio} y tenemos promotores y particulares interesados en solares como el de {direccion}.\n\nSi se plantea venderlo, le preparo sin compromiso una valoración con datos oficiales de la zona. También puede calcular una estimación al momento escaneando el código QR.\n\nUn cordial saludo,`
      : `Estimados vecinos y vecinas:\n\nSoy {agente}, de {agencia}. Trabajo en la zona de {direccion} y tenemos compradores buscando vivienda en {municipio}.\n\nSi en algún momento se plantean vender o alquilar, les preparo sin compromiso una valoración actualizada con datos oficiales de la zona. También pueden calcular una estimación al momento escaneando el código QR.\n\nUn cordial saludo,`;
    function dnpAddress(data) {
      const r = data?.consulta_dnprcResult;
      const dt = r?.bico?.bi?.dt || r?.lrcdnp?.rcdnp?.[0]?.dt;
      const d = dt?.locs?.lous?.lourb?.dir;
      if (!dt) return null;
      const cap = (t) => String(t || "").toLowerCase().replace(/(^|[\s/(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
      const street = d ? `${cap(`${d.tv || ""} ${d.nv || ""}`).trim()} ${d.pnp && d.pnp !== "0" ? d.pnp : ""}`.trim() : "";
      return { street, cp: dt.locs?.lous?.lourb?.dp || "", mun: cap(dt.nm || ""), prov: cap(dt.np || "") };
    }
    function openLetters(list, solar) {
      if (!list.length) return;
      const a = getAgent();
      const free = currentPlan() === "free";
      const max = Math.min(list.length, 60);
      const box = openModal(`${head("✉️ Cartas de captación", "Una carta por edificio o solar, para buzoneo")}
        <div class="pro-body"><div class="pro-card">
          <label class="pro-field">Texto de la carta<textarea id="ltText" rows="9">${esc(LS.get(LETTER_KEY, {})[solar ? "solar" : "edif"] || letterDefault(solar))}</textarea></label>
          <div class="pro-muted">Puedes usar {direccion}, {municipio}, {agente}, {agencia} y {telefono}: se sustituyen en cada carta.</div>
          <div class="pro-grid2" style="margin-top:8px;">
            <label class="pro-field">Cuántas cartas (de ${fmtInt(list.length)})<input id="ltN" inputmode="numeric" value="${max}" /></label>
            <label class="pro-check" style="align-self:end;"><input type="checkbox" id="ltQr" checked /> Incluir QR a «¿Cuánto vale tu casa?»</label>
          </div>
          ${free ? `<div class="pro-note">Con el plan Gratis las cartas llevan la marca de Viviendia.</div>` : !(a.name || a.agency) ? `<div class="pro-note">Rellena «Mi marca» en la Oficina para que las cartas lleven tu nombre y teléfono.</div>` : ""}
          <div class="pro-muted" style="margin-top:6px;">Se busca la dirección de cada edificio en el Catastro (unos segundos por cada 10). Las cartas van dirigidas a la propiedad, sin datos personales.</div>
          <div class="of-item-actions" style="margin-top:8px;"><button type="button" class="pro-btn primary" id="ltGo">🖨️ Preparar cartas</button></div>
          <div class="pro-muted" id="ltStatus"></div>
        </div></div>`);
      $("#ltGo", box).addEventListener("click", async (ev) => {
        const btn = ev.currentTarget;
        const text = $("#ltText", box).value.trim();
        const all = LS.get(LETTER_KEY, {}); all[solar ? "solar" : "edif"] = text === letterDefault(solar) ? "" : text; LS.set(LETTER_KEY, all);
        const n = Math.max(1, Math.min(list.length, 300, num($("#ltN", box).value) || max));
        const withQr = $("#ltQr", box).checked;
        const win = window.open("", "_blank");
        if (!win) { showToast("Permite las ventanas emergentes para imprimir las cartas"); return; }
        win.document.write(`<p style="font-family:sans-serif;padding:20px;">Preparando ${n} cartas…</p>`);
        btn.disabled = true;
        const items = list.slice(0, n);
        const addrs = new Array(items.length);
        let done = 0;
        const worker = async () => {
          while (true) {
            const i = done++;
            if (i >= items.length) return;
            $("#ltStatus", box).textContent = `Buscando direcciones en el Catastro… ${Math.min(i + 1, items.length)}/${items.length}`;
            try { addrs[i] = dnpAddress(await VV.catFetch(`${VV.CAT_JSON_BASE}/COVCCallejero.svc/json/Consulta_DNPRC?RefCat=${encodeURIComponent(String(items[i].rc).slice(0, 14))}`, { timeout: 15000, retries: 1 })); }
            catch (_) { addrs[i] = null; }
          }
        };
        await Promise.all([worker(), worker(), worker()]);
        const ok = items.map((it, i) => ({ it, ad: addrs[i] })).filter((x) => x.ad && x.ad.street);
        btn.disabled = false;
        if (!ok.length) { win.close(); $("#ltStatus", box).textContent = "El Catastro no ha devuelto direcciones ahora mismo. Vuelve a intentarlo en unos minutos."; return; }
        $("#ltStatus", box).textContent = `${ok.length} cartas preparadas${ok.length < items.length ? ` (${items.length - ok.length} sin dirección en el Catastro)` : ""}.`;
        const brand = !free && (a.name || a.agency);
        const color = brand && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : P.VV_GREEN;
        const qr = withQr && window.VVPro.qrSvg ? window.VVPro.qrSvg(widgetUrl(), 260) : "";
        const fill = (ad) => esc(text).replace(/\{direccion\}/g, esc(ad.street)).replace(/\{municipio\}/g, esc(ad.mun))
          .replace(/\{agente\}/g, esc(brand ? a.name || a.agency : "su agente")).replace(/\{agencia\}/g, esc(brand ? a.agency || a.name : "Viviendia"))
          .replace(/\{telefono\}/g, esc(a.phone || "")).replace(/\n/g, "<br>");
        const today = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
        const pages = ok.map(({ ad }) => `<section class="pg">
            <div class="hd"><div>${brand && a.logo ? `<img src="${esc(a.logo)}" alt="">` : ""}<b>${esc(brand ? a.agency || a.name : "Viviendia")}</b></div>
              <div class="ct">${esc([brand && a.agency && a.name ? a.name : "", a.phone, a.email, a.web].filter(Boolean).join(" · "))}</div></div>
            <div class="to">A la atención de la propiedad<br>${esc(ad.street)}<br>${esc(`${ad.cp} ${ad.mun}`.trim())}${ad.prov && ad.prov !== ad.mun ? ` (${esc(ad.prov)})` : ""}</div>
            <div class="dt">${esc(ad.mun)}, ${esc(today)}</div>
            <div class="tx">${fill(ad)}</div>
            <div class="sg">${esc(brand ? a.name || a.agency : "Viviendia")}${a.phone ? `<br>📞 ${esc(a.phone)}` : ""}</div>
            ${qr ? `<div class="qr">${qr}<div>¿Cuánto vale su vivienda?<br><b>Escanee el código</b> y obtenga una estimación gratuita al momento.</div></div>` : ""}
            <div class="ft">Si no desea recibir más comunicaciones, ${a.email ? `escriba a ${esc(a.email)}` : "comuníquelo a la agencia"} y no volveremos a dejarle cartas.</div>
          </section>`).join("");
        logEvent({ kind: "carta", title: `${list.length} carta${list.length === 1 ? "" : "s"} de captación${solar ? " (solares)" : ""}`, text: [...new Set(list.map((x) => x.mun || x.municipio).filter(Boolean))].join(", ") });
        P.printInWindow(win, `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Cartas de captación</title><style>
          @page { size: A4; margin: 0; } * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #111827; background: #e5e7eb; }
          .pg { width: 210mm; height: 296mm; padding: 20mm 22mm; background: #fff; margin: 10px auto; position: relative; page-break-after: always; display: flex; flex-direction: column; }
          .hd { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid ${color}; padding-bottom: 4mm; font-family: Arial, sans-serif; }
          .hd b { color: ${color}; font-size: 6mm; } .hd img { max-height: 16mm; max-width: 50mm; display: block; } .ct { font-size: 3.2mm; color: #475569; text-align: right; }
          .to { margin: 14mm 0 0 auto; width: 80mm; font-size: 4mm; line-height: 1.5; }
          .dt { margin-top: 12mm; font-size: 3.8mm; text-align: right; }
          .tx { margin-top: 8mm; font-size: 4.2mm; line-height: 1.6; }
          .sg { margin-top: 8mm; font-size: 4.2mm; }
          .qr { margin-top: auto; display: flex; align-items: center; gap: 6mm; border: 1px solid #d1d5db; border-radius: 3mm; padding: 4mm; font-family: Arial, sans-serif; font-size: 3.8mm; }
          .qr svg { width: 32mm; height: 32mm; flex: 0 0 auto; }
          .ft { margin-top: 5mm; font-size: 2.8mm; color: #6b7280; font-family: Arial, sans-serif; }
          .print-bar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px; text-align: center; font-family: Arial, sans-serif; z-index: 2; }
          @media print { body { background: #fff; } .pg { margin: 0; } .print-bar { display: none; } }
        </style></head><body>${pages}</body></html>`);
      });
    }
    function exportCsv() {
      const res = pp._res || [];
      const rows = [["referencia_catastral", "uso", "año", pp.dataset.mode === "solares" ? "m2_parcela" : "m2_construidos", "viviendas", "inmuebles", "estado", "lat", "lng"],
        ...res.map((b) => [b.rc, b.solar ? "Solar sin edificar" : USES[b.use] || b.use, b.year ?? "", b.area ?? "", b.dwellings ?? "", b.units ?? "", b.cond, b.c[0].toFixed(6), b.c[1].toFixed(6), ...(b.capScore ? [b.capScore, b.capWhy.join(" | ")] : [])])];
      if (pp.dataset.mode === "captacion") rows[0].push("puntuacion_captacion", "senales");
      const csv = "\ufeff" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = `prospeccion-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }

    // ---------- botones de la página ----------
    document.getElementById("btnProCalc")?.addEventListener("click", () => window.VVPro.openCalculators());
    document.getElementById("btnProSave")?.addEventListener("click", saveCurrentToCartera);
    document.getElementById("btnProspect")?.addEventListener("click", () => { document.getElementById("dataTopBar")?.classList.remove("expanded"); openProspect(); });

    Object.assign(window.VVPro, { logEvent, openOffice, openProspect, closeProspect, saveCurrentToCartera, _p2: { ll2utm, utm2ll, parseBuildings, applyFilters, buyerMatches } });
    loadRemoteProfile().then(refreshData).catch(() => {});
    // Enlace directo a la Oficina (?oficina=plan), p. ej. desde precios.html
    const ofParam = new URLSearchParams(location.search).get("oficina");
    if (ofParam && /^[a-z]+$/.test(ofParam)) setTimeout(() => openOffice(ofParam), 900);
  };
  // =========================================================================
  // Parte 3: ficha pública para compartir (WhatsApp, enlace)
  // =========================================================================
  window.__vvProPart3 = function (P) {
    const { VV, $, $$, LS, num, eur, openModal, head, currentPlan, getAgent, valuation, getRc, sameSpot, printInWindow, VV_LOGO_SVG, VV_GREEN } = P;
    const { state, esc, fmtInt, showToast } = VV;
    const LOCAL_SHARES = "viviendia_shares_v1";

    // ---------- QR (vendor/qrcode.js, MIT) ----------
    function qrSvg(text, px = 320) {
      if (typeof window.qrcode !== "function") return "";
      for (const lvl of ["M", "L"]) {
        try {
          const q = window.qrcode(0, lvl);
          q.addData(text);
          q.make();
          const n = q.getModuleCount();
          const cell = Math.max(1, Math.floor(px / (n + 8)));
          return q.createSvgTag({ cellSize: cell, margin: cell * 4, scalable: true });
        } catch (_) { /* demasiado largo para este nivel */ }
      }
      return "";
    }

    // ---------- cartel «Se vende» con QR ----------
    function openPoster(url, snap, o) {
      const win = window.open("", "_blank");
      if (!win) { showToast("Permite las ventanas emergentes para imprimir el cartel"); return; }
      const ag = snap.agent;
      const color = ag?.color || VV_GREEN;
      const big = o.op === "alquiler" ? "SE ALQUILA" : o.op === "info" ? "INFORMACIÓN" : "SE VENDE";
      const sup = (snap.cat || []).find(([k]) => k === "Superficie construida")?.[1];
      const facts = [o.facts, sup && !/parcela/i.test(o.facts || "") ? sup : ""].filter(Boolean).join(" · ");
      const phone = o.phone || ag?.phone || "";
      const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Cartel · ${esc(snap.title || snap.dir || "Inmueble")}</title>
        <style>
          @page { size: A4 portrait; margin: 0; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
          .page { width: 210mm; height: 296mm; display: flex; flex-direction: column; margin: 0 auto; background: #fff; }
          .band { background: ${color}; color: #fff; text-align: center; font-weight: 900; font-size: 33mm; line-height: 1; padding: 16mm 0 14mm; letter-spacing: -0.5mm; white-space: nowrap; }
          .band.small { font-size: 24mm; }
          .mid { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6mm 14mm; text-align: center; gap: 4mm; }
          .title { font-size: 9mm; font-weight: 800; line-height: 1.15; }
          .facts { font-size: 6.5mm; color: #334155; }
          .price { font-size: 16mm; font-weight: 900; color: ${color}; }
          .qr svg { width: 72mm; height: 72mm; }
          .scan { font-size: 5mm; color: #475569; }
          .foot { border-top: 2mm solid ${color}; padding: 7mm 14mm; display: flex; align-items: center; justify-content: space-between; gap: 8mm; }
          .phone { font-size: 17mm; font-weight: 900; letter-spacing: -0.5mm; }
          .who { font-size: 6mm; font-weight: 800; text-align: right; }
          .who img { max-height: 18mm; max-width: 60mm; display: block; margin-left: auto; }
          .who svg { width: 16mm; height: 16mm; vertical-align: middle; }
          .print-bar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px; display: flex; gap: 10px; align-items: center; justify-content: center; font-size: 14px; }
          .print-bar button { font-size: 14px; padding: 6px 12px; cursor: pointer; }
          @media print { .print-bar { display: none; } }
          @media screen { body { background: #e2e8f0; } .page { box-shadow: 0 2px 12px rgba(0,0,0,.2); margin: 12px auto; } }
        </style></head><body>
        <div class="page">
          <div class="band ${big.length > 9 ? "small" : ""}">${esc(big)}</div>
          <div class="mid">
            <div class="title">${esc(snap.title || snap.dir || "")}</div>
            ${facts ? `<div class="facts">${esc(facts)}</div>` : ""}
            ${snap.price && o.posterPrice ? `<div class="price">${esc(eur(snap.price))}${o.op === "alquiler" ? "/mes" : ""}</div>` : ""}
            <div class="qr">${qrSvg(url)}</div>
            <div class="scan">📱 Escanea el código para ver fotos, datos y ubicación</div>
          </div>
          <div class="foot">
            <div class="phone">${esc(phone)}</div>
            <div class="who">${ag ? `${ag.logo ? `<img src="${esc(ag.logo)}" alt="">` : ""}${esc(ag.agency || ag.name)}` : `${VV_LOGO_SVG} Viviendia`}</div>
          </div>
        </div></body></html>`;
      printInWindow(win, html);
    }

    // ---------- fichas compartidas y sus visitas ----------
    async function listShares() {
      const local = LS.get(LOCAL_SHARES, []);
      let remote = [];
      if (VV.sb && VV.user) {
        const { data, error } = await VV.sb.from("shared_sheets").select("id, created_at, views, data->>title, data->>dir, data->>price").order("created_at", { ascending: false }).limit(200);
        if (!error) remote = data || [];
      }
      const page = SHARE_PAGE;
      return [
        ...remote.map((r) => ({ id: r.id, remote: true, url: `${page}?id=${encodeURIComponent(r.id)}`, title: r.title || r.dir || "Inmueble", price: +r.price || null, created: r.created_at, views: r.views })),
        ...local.filter((l) => !l.short).map((l) => ({ ...l, remote: false, views: null }))
      ];
    }
    async function openSharedList() {
      const box = openModal(`${head("📤 Fichas compartidas", "Cuántas veces se ha abierto cada enlace")}<div class="pro-body" id="slBody"><div class="of-empty">Cargando…</div></div>`);
      const body = $("#slBody", box);
      const render = async () => {
        const list = await listShares();
        body.innerHTML = list.length ? `<div class="of-list">${list.map((x, i) => `<div class="of-item" data-i="${i}">
            <div class="of-item-top"><div><div class="of-item-title">${esc(x.title)}</div>
              <div class="of-item-meta">${esc(new Date(x.created).toLocaleDateString("es-ES"))}${x.price ? ` · ${esc(eur(x.price))}` : ""}</div></div>
              <span class="of-status">${x.remote ? `👁 ${fmtInt(x.views || 0)} visita${x.views === 1 ? "" : "s"}` : "sin contador"}</span></div>
            <div class="of-item-actions">
              <a class="pro-btn sm ghost" href="${esc(x.url)}" target="_blank" rel="noopener">👁 Ver</a>
              <button type="button" class="pro-btn sm ghost" data-copy>📋 Copiar enlace</button>
              <a class="pro-btn sm ghost" href="https://wa.me/?text=${encodeURIComponent(`${x.title}\n${x.url}`)}" target="_blank" rel="noopener">🟢 WhatsApp</a>
              <button type="button" class="pro-btn sm danger" data-del title="${x.remote ? "Borrar: el enlace dejará de funcionar" : "Quitar de la lista"}">🗑</button>
            </div></div>`).join("")}</div>
            ${list.some((x) => !x.remote) ? `<div class="pro-muted" style="margin-top:8px;">Los enlaces creados sin iniciar sesión no cuentan visitas.</div>` : ""}`
          : `<div class="of-empty">Aún no has compartido ninguna ficha. Ábrela en Data y pulsa «📤 Compartir ficha».</div>`;
        $$(".of-item", body).forEach((el) => {
          const x = list[+el.dataset.i];
          $("[data-copy]", el).addEventListener("click", async () => { try { await navigator.clipboard.writeText(x.url); showToast("Enlace copiado"); } catch (_) { window.prompt("Copia el enlace:", x.url); } });
          $("[data-del]", el).addEventListener("click", async () => {
            if (!confirm(x.remote ? "¿Borrar esta ficha? El enlace dejará de funcionar." : "¿Quitar de la lista?")) return;
            if (x.remote) { const { error } = await VV.sb.from("shared_sheets").delete().eq("id", x.id); if (error) { showToast("No se pudo borrar"); return; } }
            else LS.set(LOCAL_SHARES, LS.get(LOCAL_SHARES, []).filter((l) => l.url !== x.url));
            render();
          });
        });
      };
      render();
    }
    const SHARE_PAGE = location.href.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + "ficha.html";
    const OPTS_KEY = "viviendia_share_opts_v1";
    const clean = (rows, max = 40) => (Array.isArray(rows) ? rows : [])
      .filter((r) => Array.isArray(r) && r[0] && r[1] != null && String(r[1]).trim() && String(r[1]).trim() !== "—" && !/no disponible|consultando|cargando/i.test(String(r[1])))
      .slice(0, max).map(([k, v]) => [String(k).slice(0, 80), String(v).slice(0, 300)]);

    function snapshot(o) {
      const ag = getAgent();
      const brand = currentPlan() !== "free" && ag.show !== false && (ag.name || ag.agency);
      const s = {
        v: 1, t: Date.now(), title: o.title || "", note: o.note || "", op: o.op || "venta",
        rc: state.rc ? String(state.rc).slice(0, 20) : "", dir: state.direccion || "", mun: state.municipio || "", prov: state.provincia || "",
        lat: +(+state.lat).toFixed(6), lng: +(+state.lng).toFixed(6),
        cat: clean([["Clase", VV.txt("pubClase")], ["Uso principal", VV.txt("pubUsoSup")], ["Superficie construida", VV.txt("pubSupConstruida")],
          ["Superficie de la parcela", VV.txt("pubSupParcela")], ["Año de construcción", VV.txt("pubYear")], ["Plantas", VV.txt("pubFloors")],
          ["Inmuebles / viviendas", VV.txt("pubUnits")]]),
        fach: Boolean(state.catastro?.building?.hasFachada && state.rc)
      };
      if (o.price > 0) s.price = Math.round(o.price);
      if (o.est) {
        const v = valuation(getRc());
        if (v.total) s.est = { total: Math.round(v.total), min: Math.round(v.min), max: Math.round(v.max), pm2: Math.round(v.pm2) };
      }
      if (o.market && sameSpot(state.marketReport)) s.market = clean(state.marketReport.rows);
      if (o.af && state.afecciones && sameSpot(state.afecciones)) { s.af = clean(state.afecciones.rows); s.urban = clean(state.afecciones.urban); }
      if (o.walk && state.walk && Math.abs(state.walk.lat - state.lat) < 1e-6) s.walk = clean([...(state.walk.cards || []), ...(state.walk.distances || [])]);
      if (brand) {
        s.agent = { name: ag.name || "", agency: ag.agency || "", phone: ag.phone || "", email: ag.email || "", web: ag.web || "",
          color: /^#[0-9a-f]{6}$/i.test(ag.color) ? ag.color : "", logo: ag.logo && ag.logo.length < 200000 ? ag.logo : "" };
      }
      return s;
    }

    const b64u = (bytes) => {
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    };
    async function encodeHash(obj) {
      const copy = obj.agent ? { ...obj, agent: { ...obj.agent, logo: "" } } : obj; // el logo no cabe en un enlace
      const bytes = new TextEncoder().encode(JSON.stringify(copy));
      if (window.CompressionStream) {
        try {
          const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
          return "z" + b64u(new Uint8Array(await new Response(stream).arrayBuffer()));
        } catch (_) { /* sin compresión */ }
      }
      return "j" + b64u(bytes);
    }
    async function createLink(snap) {
      if (VV.sb && VV.user) {
        try {
          const { data, error } = await VV.sb.from("shared_sheets").insert({ data: snap }).select("id").single();
          if (!error && data?.id) return { url: `${SHARE_PAGE}?id=${encodeURIComponent(data.id)}`, short: true };
        } catch (_) { /* tabla aún no creada: enlace largo */ }
      }
      return { url: `${SHARE_PAGE}#${await encodeHash(snap)}`, short: false };
    }

    function openShare(pre = {}) {
      if (!state.catastro) { showToast("Abre primero la ficha de una parcela"); return; }
      const o = { title: state.direccion || "", note: "", price: null, op: "venta", est: false, market: true, af: true, walk: true, ...LS.get(OPTS_KEY, {}), ...pre };
      if (!pre.title) o.title = state.direccion || "";
      if (!("price" in pre)) o.price = null;
      const ag = getAgent();
      const free = currentPlan() === "free";
      const brandNote = free ? "La ficha lleva el nombre y el logo de Viviendia."
        : (ag.name || ag.agency) && ag.show !== false ? `La ficha lleva tu nombre (${esc(ag.name || ag.agency)}) y botones para contactarte${ag.phone ? " por WhatsApp o teléfono" : ""}.`
          : `Rellena «Mi marca» en la Oficina para que la ficha lleve tu nombre y tu teléfono.`;
      const box = openModal(`${head("📤 Compartir ficha", "Un enlace que se abre en cualquier móvil, sin registrarse")}
        <div class="pro-body">
          <div class="pro-card">
            <div class="pro-grid2">
              <label class="pro-field">Título<input id="shTitle" maxlength="140" value="${esc(o.title)}" /></label>
              <label class="pro-field">Operación<select id="shOp"><option value="venta" ${o.op === "venta" ? "selected" : ""}>En venta</option><option value="alquiler" ${o.op === "alquiler" ? "selected" : ""}>En alquiler</option><option value="info" ${o.op === "info" ? "selected" : ""}>Solo información</option></select></label>
              <label class="pro-field">Precio (€, opcional)<input id="shPrice" inputmode="decimal" value="${esc(o.price ?? "")}" placeholder="Ej.: 350000" /></label>
              <label class="pro-field">Comentario (opcional)<textarea id="shNote" rows="2" maxlength="1500" placeholder="Ej.: luminoso, reformado en 2020…">${esc(o.note)}</textarea></label>
              <label class="pro-field">Datos destacados para el cartel<input id="shFacts" maxlength="80" value="${esc(o.facts || "")}" placeholder="Ej.: 3 hab. · 2 baños · terraza" /></label>
              <label class="pro-field">Teléfono del cartel<input id="shPhone" maxlength="30" inputmode="tel" value="${esc(o.phone || ag.phone || "")}" /></label>
            </div>
            <div class="pro-checks" style="margin-top:8px;">
              <label class="pro-check"><input type="checkbox" id="shEst" ${o.est ? "checked" : ""}/> Valor estimado (horquilla)</label>
              <label class="pro-check"><input type="checkbox" id="shMarket" ${o.market ? "checked" : ""}/> Precios de la zona</label>
              <label class="pro-check"><input type="checkbox" id="shAf" ${o.af ? "checked" : ""}/> Afecciones y urbanismo</label>
              <label class="pro-check"><input type="checkbox" id="shWalk" ${o.walk ? "checked" : ""}/> Servicios cercanos</label>
            </div>
            <div class="pro-muted" style="margin-top:8px;">${brandNote}</div>
            <div style="margin-top:10px;"><button type="button" class="pro-btn" id="shCreate">🔗 Crear enlace</button></div>
          </div>
          <div class="pro-card" id="shResult" hidden>
            <label class="pro-field">Enlace<input id="shUrl" readonly /></label>
            <div class="sh-actions">
              <a class="pro-btn sh-wa" id="shWa" target="_blank" rel="noopener">🟢 Enviar por WhatsApp</a>
              <button type="button" class="pro-btn ghost" id="shCopy">📋 Copiar</button>
              <button type="button" class="pro-btn ghost" id="shNative" hidden>📤 Más opciones</button>
              <a class="pro-btn ghost" id="shOpen" target="_blank" rel="noopener">👁 Ver ficha</a>
              <button type="button" class="pro-btn ghost" id="shPoster">🪧 Cartel con QR</button>
              <button type="button" class="pro-btn ghost" id="shList">📊 Mis fichas y visitas</button>
            </div>
            <div class="pro-muted" id="shInfo" style="margin-top:6px;"></div>
          </div>
        </div>`);
      const read = () => ({
        title: $("#shTitle", box).value.trim(), op: $("#shOp", box).value, price: num($("#shPrice", box).value), note: $("#shNote", box).value.trim(),
        est: $("#shEst", box).checked, market: $("#shMarket", box).checked, af: $("#shAf", box).checked, walk: $("#shWalk", box).checked,
        facts: $("#shFacts", box).value.trim(), phone: $("#shPhone", box).value.trim()
      });
      $("#shCreate", box).addEventListener("click", async (ev) => {
        const btn = ev.currentTarget;
        const opts = read();
        LS.set(OPTS_KEY, { est: opts.est, market: opts.market, af: opts.af, walk: opts.walk, op: opts.op, phone: opts.phone });
        btn.disabled = true; btn.textContent = "Creando…";
        try {
          const snap = snapshot(opts);
          const { url, short } = await createLink(snap);
          const msg = `${opts.title || snap.dir || "Inmueble"}${snap.price ? ` · ${eur(snap.price)}` : ""}\n${url}`;
          $("#shResult", box).hidden = false;
          $("#shUrl", box).value = url;
          $("#shWa", box).href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
          $("#shOpen", box).href = url;
          $("#shPoster", box).onclick = () => openPoster(url, snap, { ...opts, posterPrice: true });
          $("#shList", box).onclick = () => openSharedList();
          if (!short) LS.set(LOCAL_SHARES, [{ url, title: opts.title || snap.dir || "Inmueble", price: snap.price || null, created: new Date().toISOString(), short }, ...LS.get(LOCAL_SHARES, [])].slice(0, 50));
          $("#shInfo", box).textContent = short ? "Enlace corto guardado en tu cuenta."
            : "Enlace largo: lleva los datos dentro. Inicia sesión para obtener enlaces cortos (y un QR más fácil de escanear en el cartel).";
          if (navigator.share) {
            const nb = $("#shNative", box);
            nb.hidden = false;
            nb.onclick = () => navigator.share({ title: opts.title || "Ficha del inmueble", text: opts.title || "", url }).catch(() => {});
          }
          $("#shCopy", box).onclick = async () => {
            try { await navigator.clipboard.writeText(url); } catch (_) { $("#shUrl", box).select(); document.execCommand("copy"); }
            showToast("Enlace copiado");
          };
          btn.textContent = "🔗 Crear otro enlace";
        } catch (err) {
          showToast(`No se pudo crear el enlace: ${err.message || err}`);
          btn.textContent = "🔗 Crear enlace";
        }
        btn.disabled = false;
      });
    }

    document.getElementById("btnProShare")?.addEventListener("click", () => openShare());
    Object.assign(window.VVPro, { openShare, openSharedList, openPoster, qrSvg, _p3: { snapshot, encodeHash, listShares } });
  };

  // ===================================================================
  // Parte 4: exportar anuncios (XML Kyero v3, CSV, texto) e importar la cartera desde XML/CSV
  // ===================================================================
  window.__vvProPart4 = function (P) {
    const { VV, $, $$, LS, openModal, closeModal, head, Store, requirePro } = P;
    const { esc, fmtInt, showToast } = VV;

    const TYPE_KYERO = { "Piso": "apartment", "Ático": "penthouse", "Casa o chalet": "villa", "Local o nave": "commercial", "Terreno": "land" };
    const KYERO_TYPE = { apartment: "Piso", flat: "Piso", duplex: "Piso", studio: "Piso", penthouse: "Ático", villa: "Casa o chalet", house: "Casa o chalet",
      "town house": "Casa o chalet", townhouse: "Casa o chalet", bungalow: "Casa o chalet", finca: "Casa o chalet", country_house: "Casa o chalet",
      commercial: "Local o nave", "commercial property": "Local o nave", plot: "Terreno", land: "Terreno" };
    const xmlEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
    // Las fotos propias de la web (img/anuncios/...) se pasan a dirección completa para otros portales
    const photoUrl = (p) => { const u = typeof p === "string" ? p : p?.url || ""; if (!u || /^(https?:|data:)/i.test(u)) return u; try { return new URL(u, location.href).href; } catch (_) { return u; } };
    const listingUrl = (it) => `${location.origin}${location.pathname.replace(/[^/]*$/, "")}?anuncio=${encodeURIComponent(it.id)}`;
    const isDemo = (it) => String(it.id || "").startsWith("viv-");

    // Anuncios propios del portal (con sesión: los del usuario; sin Supabase: los creados en este navegador)
    function ownListings(includeDemo) {
      const all = VV.getAllListings();
      return all.filter((it) => (includeDemo && isDemo(it)) || (!isDemo(it) && (VV.sb ? VV.user && it.ownerId === VV.user.id : true)));
    }

    function kyeroXml(list) {
      const now = new Date().toISOString().slice(0, 19).replace("T", " ");
      const prop = (it) => {
        const extras = (it.extras || []).map((e) => String(e).toLowerCase());
        const imgs = (it.photos || []).map(photoUrl).filter((u) => /^https?:\/\//.test(u)).slice(0, 50);
        return `  <property>
    <id>${xmlEsc(it.id)}</id>
    <date>${now}</date>
    <ref>${xmlEsc(it.ref || it.id)}</ref>
    <price>${Math.round(it.price || 0)}</price>
    <currency>EUR</currency>
    <price_freq>${it.op === "alquilar" ? "month" : "sale"}</price_freq>
    <new_build>0</new_build>
    <type>${xmlEsc(TYPE_KYERO[it.type] || "apartment")}</type>
    <town>${xmlEsc(it.city || "")}</town>
    <province>${xmlEsc(it.province || "")}</province>
    <country>Spain</country>
    <location>
      <latitude>${Number(it.lat || 0).toFixed(5)}</latitude>
      <longitude>${Number(it.lng || 0).toFixed(5)}</longitude>
    </location>
    <location_detail>${xmlEsc(it.zone || "")}</location_detail>
    <beds>${Number(it.rooms) || 0}</beds>
    <baths>${Number(it.baths) || 0}</baths>
    <pool>${extras.some((e) => e.includes("piscina")) ? 1 : 0}</pool>
    <surface_area>
      <built>${Math.round(it.area || 0)}</built>
    </surface_area>
    <url>
      <es>${xmlEsc(listingUrl(it))}</es>
    </url>
    <title>
      <es>${xmlEsc(it.title || "")}</es>
    </title>
    <desc>
      <es>${xmlEsc(it.desc || "")}</es>
    </desc>
    <features>
${(it.extras || []).map((e) => `      <feature>${xmlEsc(e)}</feature>`).join("\n")}
    </features>
    <images>
${imgs.map((u, i) => `      <image id="${i + 1}">\n        <url>${xmlEsc(u)}</url>\n      </image>`).join("\n")}
    </images>
  </property>`;
      };
      return `<?xml version="1.0" encoding="UTF-8"?>\n<root>\n  <kyero>\n    <feed_version>3</feed_version>\n  </kyero>\n${list.map(prop).join("\n")}\n</root>\n`;
    }

    const CSV_COLS = [["referencia", (it) => it.ref || it.id], ["operacion", (it) => (it.op === "alquilar" ? "alquiler" : "venta")], ["tipo", (it) => it.type],
      ["titulo", (it) => it.title], ["precio", (it) => Math.round(it.price || 0)], ["superficie_m2", (it) => Math.round(it.area || 0)],
      ["habitaciones", (it) => it.rooms ?? ""], ["banos", (it) => it.baths ?? ""], ["direccion", (it) => it.zone || ""], ["municipio", (it) => it.city || ""],
      ["provincia", (it) => it.province || ""], ["lat", (it) => it.lat ?? ""], ["lng", (it) => it.lng ?? ""], ["referencia_catastral", (it) => it.rc || ""],
      ["extras", (it) => (it.extras || []).join("|")], ["descripcion", (it) => it.desc || ""], ["fotos", (it) => (it.photos || []).map(photoUrl).filter(Boolean).join("|")],
      ["enlace", (it) => listingUrl(it)]];
    const csvCell = (v) => { const s = String(v ?? ""); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const toCsv = (list) => "\uFEFF" + [CSV_COLS.map((c) => c[0]).join(";"), ...list.map((it) => CSV_COLS.map((c) => csvCell(c[1](it))).join(";"))].join("\r\n");

    function plainText(it) {
      const L = [];
      L.push(it.title || "");
      L.push(`${it.op === "alquilar" ? "Alquiler" : "Venta"} · ${it.type || ""} · ${it.city || ""}${it.province ? ` (${it.province})` : ""}`);
      L.push(`Precio: ${fmtInt(Math.round(it.price || 0))} €${it.op === "alquilar" ? "/mes" : ""}`);
      L.push(`Superficie: ${fmtInt(Math.round(it.area || 0))} m² · ${Number(it.rooms) || 0} habitaciones · ${Number(it.baths) || 0} baños`);
      if (it.extras?.length) L.push(`Extras: ${it.extras.join(", ")}`);
      if (it.zone) L.push(`Zona: ${it.zone}`);
      L.push("", it.desc || "", "", `Más información y fotos: ${listingUrl(it)}`);
      return L.join("\n");
    }

    function download(name, text, type) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type }));
      a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }
    const stamp = () => new Date().toISOString().slice(0, 10);

    // ---------- Importación ----------
    const num = (v) => { if (v == null || v === "") return null; let s = String(v).replace(/[€\s]/g, ""); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else s = s.replace(/[.,](?=\d{3}\b)/g, ""); const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
    const RC_RE = /^[0-9A-Z]{14}([0-9A-Z]{6})?$/;

    function parseKyero(text) {
      const doc = new DOMParser().parseFromString(text, "application/xml");
      if (doc.querySelector("parsererror")) throw new Error("El archivo XML no es válido");
      const props = [...doc.getElementsByTagName("property")];
      if (!props.length) throw new Error("No se han encontrado inmuebles (<property>) en el XML");
      const t = (el, sel) => el.querySelector(sel)?.textContent?.trim() || "";
      const lang = (el, tag) => { const n = el.querySelector(tag); if (!n) return ""; return t(n, "es") || t(n, "en") || [...n.children].map((c) => c.textContent.trim()).find(Boolean) || n.textContent.trim(); };
      return props.map((p) => ({
        ref: t(p, "ref") || t(p, "id"), op: /month|week/i.test(t(p, "price_freq")) ? "alquilar" : "comprar",
        type: KYERO_TYPE[t(p, "type").toLowerCase()] || t(p, "type"), title: lang(p, "title"), price: num(t(p, "price")),
        area: num(t(p, "surface_area built")), rooms: num(t(p, "beds")), baths: num(t(p, "baths")),
        city: t(p, "town"), province: t(p, "province"), zone: t(p, "location_detail"),
        lat: num(t(p, "location latitude")), lng: num(t(p, "location longitude")), desc: lang(p, "desc"), rc: ""
      }));
    }

    function parseCsv(text) {
      text = text.replace(/^\uFEFF/, "");
      const first = text.split(/\r?\n/)[0] || "";
      const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ";" : ",";
      const rows = []; let row = [], cell = "", q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
        else if (c === '"') q = true;
        else if (c === sep) { row.push(cell); cell = ""; }
        else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
        else cell += c;
      }
      if (cell || row.length) { row.push(cell); rows.push(row); }
      const hdr = (rows.shift() || []).map((h) => P.norm(h).replace(/[^a-z0-9]/g, ""));
      const pick = (r, ...names) => { for (const n of names) { const i = hdr.indexOf(n); if (i >= 0 && r[i] != null && String(r[i]).trim() !== "") return String(r[i]).trim(); } return ""; };
      const out = rows.filter((r) => r.some((c) => String(c).trim())).map((r) => ({
        ref: pick(r, "referencia", "ref", "id", "codigo"),
        op: /alquil|rent|month/i.test(pick(r, "operacion", "op", "tipooperacion", "pricefreq")) ? "alquilar" : "comprar",
        type: pick(r, "tipo", "type", "tipoinmueble"), title: pick(r, "titulo", "title", "nombre"),
        price: num(pick(r, "precio", "price", "importe")), area: num(pick(r, "superficiem2", "superficie", "m2", "metros", "area", "built")),
        rooms: num(pick(r, "habitaciones", "rooms", "dormitorios", "beds")), baths: num(pick(r, "banos", "baths", "aseos")),
        zone: pick(r, "direccion", "address", "domicilio", "zona"), city: pick(r, "municipio", "poblacion", "town", "city", "localidad"),
        province: pick(r, "provincia", "province"), lat: num(pick(r, "lat", "latitud", "latitude")), lng: num(pick(r, "lng", "lon", "longitud", "longitude")),
        rc: pick(r, "referenciacatastral", "refcatastral", "rc", "catastro").toUpperCase().replace(/\s/g, ""), desc: pick(r, "descripcion", "description", "desc")
      }));
      if (!out.length) throw new Error("El CSV no tiene filas de datos");
      if (!out.some((x) => x.price || x.zone || x.title)) throw new Error("No se reconocen las columnas: usa cabeceras como precio, direccion, municipio, superficie, titulo");
      return out;
    }

    function toProperty(x) {
      const notes = [x.title, x.ref ? `Ref. ${x.ref}` : "", [x.type, x.op === "alquilar" ? "alquiler" : "venta", x.rooms ? `${x.rooms} hab.` : "", x.baths ? `${x.baths} baños` : ""].filter(Boolean).join(" · "), x.desc]
        .filter(Boolean).join("\n").slice(0, 4000);
      return {
        rc: RC_RE.test(x.rc || "") ? x.rc : "", address: (x.zone || x.title || "").slice(0, 300), municipio: (x.city || "").slice(0, 120),
        lat: x.lat != null && Math.abs(x.lat) <= 90 && x.lat !== 0 ? x.lat : null, lng: x.lng != null && Math.abs(x.lng) <= 180 && x.lng !== 0 ? x.lng : null,
        status: "en_venta", sup: x.area > 0 ? x.area : null, price: x.price > 0 ? x.price : null, owner_name: "", owner_phone: "", notes, docs: {}
      };
    }

    // ---------- Modal ----------
    function openExport(opts = {}) {
      if (!requirePro("Exportar e importar anuncios")) return;
      let includeDemo = false;
      const box = openModal(`${head("📦 Exportar e importar", "Lleva tus anuncios a otros portales o trae tu cartera")}
        <div class="pro-body">
          <div class="of-tabs" role="tablist"><button type="button" class="of-tab" data-xt="exp">Exportar</button><button type="button" class="of-tab" data-xt="imp">Importar</button></div>
          <div data-xpane="exp">
            <div class="pro-note">Formato <b>XML Kyero v3</b>: lo aceptan muchos portales y programas inmobiliarios para cargar anuncios en bloque. El <b>CSV</b> se abre en Excel. El <b>texto</b> sirve para pegarlo en portales que solo admiten alta manual (idealista, Fotocasa…).</div>
            <div id="xList" class="of-list" style="margin-top:8px;"></div>
            <label class="pro-check" style="margin-top:6px;"><input type="checkbox" id="xDemo"/> Incluir anuncios de ejemplo (para probar)</label>
            <div class="of-item-actions" style="margin-top:10px;flex-wrap:wrap;">
              <button type="button" class="pro-btn primary" id="xXml">⬇️ XML Kyero</button>
              <button type="button" class="pro-btn" id="xCsv">⬇️ CSV (Excel)</button>
              <button type="button" class="pro-btn ghost" id="xTxt">📋 Copiar texto</button>
            </div>
            <div class="pro-card" style="margin-top:12px;">
              <b>🔗 Publicación automática (feed XML)</b>
              <div class="pro-muted" style="margin:4px 0 8px;">Un enlace fijo con todos tus anuncios publicados. Dáselo una vez a cada portal o programa que acepte feeds Kyero: lo leerán solos cada día, con altas, bajas y cambios de precio.</div>
              <div id="xFeed">Cargando…</div>
            </div>
          </div>
          <div data-xpane="imp" hidden>
            <div class="pro-note">Importa tu cartera desde el <b>feed XML (Kyero)</b> o un <b>CSV/Excel</b> exportado de tu programa o de tu web. Los inmuebles se añaden a <b>Oficina → Cartera</b> en estado «En venta».<br><br>
              <b>No se pueden importar anuncios copiándolos de idealista, Fotocasa u otros portales</b>: sus condiciones de uso lo prohíben. Si tus anuncios están allí, exporta el feed desde tu programa inmobiliario o pide a cada portal la descarga de tus propios anuncios.</div>
            <label class="pro-btn" style="display:inline-block;margin-top:10px;cursor:pointer;">📂 Elegir archivo (.xml o .csv)<input type="file" id="xFile" accept=".xml,.csv,.txt,text/xml,text/csv" hidden/></label>
            <div id="xPreview" style="margin-top:10px;"></div>
          </div>
        </div>`);
      const showTab = (t) => { $$("[data-xt]", box).forEach((b) => b.classList.toggle("active", b.dataset.xt === t)); $$("[data-xpane]", box).forEach((p) => { p.hidden = p.dataset.xpane !== t; }); };
      $$("[data-xt]", box).forEach((b) => b.addEventListener("click", () => showTab(b.dataset.xt)));
      showTab(opts.tab || "exp");

      const selected = new Set(opts.ids || []);
      let current = [];
      const renderList = () => {
        current = ownListings(includeDemo);
        if (!opts.ids) current.forEach((it) => selected.add(it.id));
        const el = $("#xList", box);
        if (!current.length) {
          el.innerHTML = `<div class="of-empty">${VV.sb && !VV.user ? "Inicia sesión para ver tus anuncios." : "Aún no has publicado anuncios en el portal."} Marca «Incluir anuncios de ejemplo» para probar los formatos.</div>`;
          return;
        }
        el.innerHTML = current.map((it) => `<label class="of-item" style="display:flex;gap:10px;align-items:center;cursor:pointer;">
            <input type="checkbox" data-xid="${esc(it.id)}" ${selected.has(it.id) ? "checked" : ""}/>
            <span style="flex:1;min-width:0;"><span class="of-item-title">${esc(it.title || it.type || "Anuncio")}${isDemo(it) ? " <small>(ejemplo)</small>" : ""}</span>
            <span class="of-item-meta">${esc(it.city || "")} · ${esc(fmtInt(Math.round(it.price || 0)))} €${it.op === "alquilar" ? "/mes" : ""} · ${esc(fmtInt(Math.round(it.area || 0)))} m² · ${(it.photos || []).length} fotos</span></span></label>`).join("");
        $$("[data-xid]", el).forEach((c) => c.addEventListener("change", () => { c.checked ? selected.add(c.dataset.xid) : selected.delete(c.dataset.xid); }));
      };
      renderList();
      $("#xDemo", box).addEventListener("change", (e) => { includeDemo = e.target.checked; renderList(); });
      const chosen = () => { const l = current.filter((it) => selected.has(it.id)); if (!l.length) showToast("Marca al menos un anuncio"); return l; };
      // Enlace del feed: https://<proyecto>.supabase.co/functions/v1/feed?t=<token>
      const feedBox = $("#xFeed", box);
      const feedUrl = (t) => `${String(window.VIVIENDIA_CONFIG?.supabaseUrl || "").replace(/\/$/, "")}/functions/v1/feed?t=${t}`;
      const paintFeed = async () => {
        if (!VV.sb) { feedBox.innerHTML = `<div class="pro-muted">Necesita Supabase configurado.</div>`; return; }
        if (!VV.user) { feedBox.innerHTML = `<button type="button" class="pro-btn sm" id="xFeedLogin">Inicia sesión para crear tu enlace</button>`; $("#xFeedLogin", box).addEventListener("click", () => VV.openLogin()); return; }
        const { data, error } = await VV.sb.from("agent_feeds").select("token, enabled").maybeSingle();
        if (error) { feedBox.innerHTML = `<div class="pro-muted">${/agent_feeds|schema cache|does not exist/i.test(error.message) ? "Falta activarlo en Supabase: ejecuta <code>schema_pro.sql</code> y publica la función <code>feed</code>." : esc(error.message)}</div>`; return; }
        if (!data) { feedBox.innerHTML = `<button type="button" class="pro-btn primary sm" id="xFeedNew">Crear mi enlace</button>`; $("#xFeedNew", box).addEventListener("click", async () => { const r = await VV.sb.from("agent_feeds").insert({}); if (r.error) showToast(r.error.message); paintFeed(); }); return; }
        const url = feedUrl(data.token);
        feedBox.innerHTML = `<input class="p-input" readonly value="${esc(url)}" style="width:100%;font-size:.75rem;" onclick="this.select()">
          <div class="of-item-actions" style="margin-top:6px;flex-wrap:wrap;">
            <button type="button" class="pro-btn sm" id="xFeedCopy">📋 Copiar enlace</button>
            <a class="pro-btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">Ver XML</a>
            <button type="button" class="pro-btn sm ghost" id="xFeedToggle">${data.enabled ? "⏸ Pausar" : "▶️ Reactivar"}</button>
            <button type="button" class="pro-btn sm ghost" id="xFeedRenew" title="El enlace anterior dejará de funcionar">🔄 Cambiar enlace</button>
          </div>${data.enabled ? "" : `<div class="pro-note">Pausado: los portales recibirán el feed vacío.</div>`}`;
        $("#xFeedCopy", box).addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); showToast("Enlace copiado"); } catch (_) { showToast("Copia el enlace a mano"); } });
        $("#xFeedToggle", box).addEventListener("click", async () => { await VV.sb.from("agent_feeds").update({ enabled: !data.enabled }).eq("user_id", VV.user.id); paintFeed(); });
        $("#xFeedRenew", box).addEventListener("click", async () => { if (!confirm("El enlace actual dejará de funcionar y tendrás que dar el nuevo a cada portal. ¿Seguir?")) return; await VV.sb.from("agent_feeds").update({ token: crypto.randomUUID() }).eq("user_id", VV.user.id); paintFeed(); });
      };
      paintFeed();
      $("#xXml", box).addEventListener("click", () => { const l = chosen(); if (l.length) { download(`viviendia-kyero-${stamp()}.xml`, kyeroXml(l), "application/xml"); showToast(`XML con ${l.length} anuncio${l.length > 1 ? "s" : ""} descargado`); } });
      $("#xCsv", box).addEventListener("click", () => { const l = chosen(); if (l.length) { download(`viviendia-anuncios-${stamp()}.csv`, toCsv(l), "text/csv;charset=utf-8"); showToast("CSV descargado"); } });
      $("#xTxt", box).addEventListener("click", async () => {
        const l = chosen(); if (!l.length) return;
        const txt = l.map(plainText).join("\n\n————————————\n\n");
        try { await navigator.clipboard.writeText(txt); showToast(`Texto de ${l.length} anuncio${l.length > 1 ? "s" : ""} copiado`); }
        catch { download(`viviendia-anuncios-${stamp()}.txt`, txt, "text/plain;charset=utf-8"); showToast("Texto descargado"); }
      });

      // Importar
      $("#xFile", box).addEventListener("change", async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        const prev = $("#xPreview", box);
        if (f.size > 15 * 1024 * 1024) { prev.innerHTML = `<div class="pro-note">El archivo es demasiado grande (máx. 15 MB).</div>`; return; }
        let items;
        try {
          const text = await f.text();
          items = /^\s*</.test(text) ? parseKyero(text) : parseCsv(text);
        } catch (err) { prev.innerHTML = `<div class="pro-note" style="border-color:#f87171;">⚠️ ${esc(err.message || "No se pudo leer el archivo")}</div>`; return; }
        items = items.slice(0, 500);
        const existing = await Store.list("crm_properties").catch(() => []);
        const key = (x) => `${P.norm(x.address || "")}|${Math.round(x.price || 0)}`;
        const have = new Set(existing.map(key));
        const rows = items.map(toProperty).map((r) => ({ r, dup: have.has(key(r)) }));
        const nNew = rows.filter((x) => !x.dup).length;
        prev.innerHTML = `<div class="pro-card"><h3>${rows.length} inmueble${rows.length > 1 ? "s" : ""} en el archivo · ${nNew} nuevo${nNew === 1 ? "" : "s"}</h3>
          <div style="max-height:260px;overflow:auto;"><table class="pro-table" style="width:100%;font-size:.82rem;"><thead><tr><th>Dirección / título</th><th>Municipio</th><th class="n">m²</th><th class="n">Precio</th><th></th></tr></thead><tbody>
          ${rows.map(({ r, dup }) => `<tr${dup ? ' style="opacity:.5"' : ""}><td>${esc(r.address || "—")}</td><td>${esc(r.municipio || "—")}</td><td class="n">${r.sup ? esc(fmtInt(Math.round(r.sup))) : "—"}</td><td class="n">${r.price ? esc(fmtInt(Math.round(r.price))) + " €" : "—"}</td><td>${dup ? "ya en cartera" : ""}</td></tr>`).join("")}
          </tbody></table></div>
          <div class="of-item-actions" style="margin-top:10px;"><button type="button" class="pro-btn primary" id="xDoImport" ${nNew ? "" : "disabled"}>Añadir ${nNew} a la cartera</button></div></div>`;
        $("#xDoImport", prev)?.addEventListener("click", async (ev) => {
          ev.target.disabled = true; let ok = 0, fail = 0;
          for (const { r, dup } of rows) {
            if (dup) continue;
            try { await Store.save("crm_properties", r); ok++; } catch { fail++; }
            ev.target.textContent = `Añadiendo… ${ok + fail}/${nNew}`;
          }
          showToast(`${ok} inmueble${ok === 1 ? "" : "s"} añadido${ok === 1 ? "" : "s"} a la cartera${fail ? ` · ${fail} con error` : ""}`);
          closeModal(); window.VVPro?.openOffice?.("cartera");
        });
      });
      return box;
    }

    Object.assign(window.VVPro, { openExport, _p4: { kyeroXml, toCsv, parseKyero, parseCsv, toProperty, plainText } });
  };
})();
