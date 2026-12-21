/* Viviendia · Inmueble
   1. Historial de cada anuncio: días publicado, visitas, contactos y cambios de precio
   2. Pasaporte del inmueble (?pasaporte=RC&ll=lat,lng) con documentación revisada por Viviendia
   3. Coste real de vivir ahí al mes y tiempo al trabajo
   4. Mapa de demanda e índice Viviendia (herramienta para agentes)
   Depende de window.VV (index.html), window.VVPro (pro.js) y window.VVMortgage (hipoteca.js). */
(function () {
  "use strict";
  const start = () => {
    const VV = window.VV;
    if (!VV) return;
    const { esc, fmtInt, fmtEur, showToast } = VV;
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const ui = () => window.VVPro?._ui;
    const LS = {
      get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (_) { return d; } },
      set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
    };
    const track = (n, d) => { try { window.VVTrack?.(n, d); } catch (_) {} };
    const isUuid = (id) => /^[0-9a-f-]{36}$/i.test(String(id || ""));
    const remote = (item) => !!VV.sb && isUuid(item?.id);
    const dayMs = 86400000;
    const fmtDate = (d) => new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
    const pct = (v) => `${v > 0 ? "+" : ""}${(Math.round(v * 10) / 10).toString().replace(".", ",")} %`;
    const median = (a) => { const v = a.filter(Number.isFinite).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
    const daysAgo = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / dayMs));
    const daysTxt = (n) => (n === 0 ? "hoy" : n === 1 ? "hace 1 día" : `hace ${fmtInt(n)} días`);

    // =====================================================================
    // 1. HISTORIAL DEL ANUNCIO
    // =====================================================================
    const LOCAL_VIEWS = "viviendia_local_views_v1";
    async function trackView(item) {
      const key = `vv_viewed_${item.id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
      if (remote(item)) { await VV.sb.rpc("track_listing_view", { p_listing: item.id }).catch(() => {}); return; }
      const all = LS.get(LOCAL_VIEWS, {});
      const today = new Date().toISOString().slice(0, 10);
      const r = all[item.id] || { first: today, days: {} };
      r.days[today] = (r.days[today] || 0) + 1;
      all[item.id] = r; LS.set(LOCAL_VIEWS, all);
    }
    async function getHistory(item) {
      if (remote(item)) {
        const { data, error } = await VV.sb.rpc("listing_history", { p_listing: item.id });
        if (!error && data) return { ...data, remote: true };
      }
      // Anuncios de ejemplo o sin conexión: visitas de este navegador
      const r = LS.get(LOCAL_VIEWS, {})[item.id];
      const days = Object.entries(r?.days || {});
      const total = days.reduce((a, [, n]) => a + n, 0);
      const wk = days.filter(([d]) => daysAgo(d) < 7).reduce((a, [, n]) => a + n, 0);
      return { created_at: item.createdAt || null, views_total: total, views_7d: wk, views_by_day: days, contacts: null, prices: item.createdAt ? [[item.createdAt, item.price]] : [], remote: false };
    }
    function sparkline(byDay) {
      const map = new Map(byDay.map(([d, n]) => [String(d).slice(0, 10), +n]));
      const days = [];
      for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * dayMs).toISOString().slice(0, 10); days.push(map.get(d) || 0); }
      const max = Math.max(1, ...days);
      const w = 4, gap = 1.5, h = 26;
      return `<svg class="hx-spark" viewBox="0 0 ${days.length * (w + gap)} ${h}" role="img" aria-label="Visitas de los últimos 30 días">${days.map((n, i) => `<rect x="${i * (w + gap)}" y="${h - Math.max(1, (n / max) * h)}" width="${w}" height="${Math.max(1, (n / max) * h)}" rx="1"><title>${n} visitas</title></rect>`).join("")}</svg>`;
    }
    function priceTimeline(prices, op) {
      if (!prices || prices.length < 2) return "";
      const unit = op === "alquilar" ? " €/mes" : " €";
      const first = +prices[0][1];
      const rows = prices.map(([d, p], i) => {
        const prev = i ? +prices[i - 1][1] : null;
        const ch = prev ? ((+p - prev) / prev) * 100 : null;
        return `<li><span>${esc(fmtDate(d))}</span><b>${esc(fmtInt(Math.round(+p)))}${unit}</b>${ch != null ? `<em class="${ch < 0 ? "down" : "up"}">${esc(pct(ch))}</em>` : `<em>precio inicial</em>`}</li>`;
      }).join("");
      const last = +prices[prices.length - 1][1];
      const tot = ((last - first) / first) * 100;
      return `<div class="hx-prices"><div class="hx-sub">Cambios de precio · ${tot < 0 ? `ha bajado ${esc(pct(tot).replace("-", ""))} desde que se publicó` : tot > 0 ? `ha subido ${esc(pct(tot))}` : "sin cambios"}</div><ol>${rows}</ol></div>`;
    }
    async function mountHistory(item, box) {
      const card = document.createElement("section");
      card.className = "hx-card";
      card.innerHTML = `<div class="hx-head"><b>📈 Historial del anuncio</b></div><div class="hx-body">Cargando…</div>`;
      const anchor = box.querySelector(".an-card") || box.querySelector("p");
      (anchor || box.lastElementChild).insertAdjacentElement(anchor ? "beforebegin" : "afterend", card);
      await trackView(item);
      const h = await getHistory(item).catch(() => null);
      if (!card.isConnected) return;
      if (!h) { $(".hx-body", card).textContent = "No disponible ahora mismo"; return; }
      const d = h.created_at ? daysAgo(h.created_at) : null;
      const stats = [
        ["📅", d != null ? `${fmtInt(d)} ${d === 1 ? "día" : "días"}` : "—", d != null ? `publicado el ${fmtDate(h.created_at)}` : "días publicado (en anuncios reales)"],
        ["👁", fmtInt(+h.views_total || 0), `visitas${+h.views_7d ? ` · ${fmtInt(+h.views_7d)} esta semana` : ""}`],
        ["💬", h.contacts == null ? "—" : fmtInt(+h.contacts), h.contacts == null ? "contactos (solo en anuncios reales)" : `${+h.contacts === 1 ? "persona ha" : "personas han"} contactado`]
      ];
      $(".hx-body", card).innerHTML = `<div class="hx-stats">${stats.map(([ic, n, t]) => `<div><span>${ic}</span><b>${esc(n)}</b><small>${esc(t)}</small></div>`).join("")}</div>
        ${(h.views_by_day || []).length ? `<div class="hx-sub">Visitas de los últimos 30 días</div>${sparkline(h.views_by_day)}` : ""}
        ${priceTimeline(h.prices, item.op)}
        ${h.remote ? "" : `<div class="hx-note">${item.demo ? "Anuncio de ejemplo: " : ""}las visitas son las de este navegador; en los anuncios publicados en Viviendia se cuentan todas.</div>`}`;
    }

    // =====================================================================
    // 2. PASAPORTE DEL INMUEBLE
    // =====================================================================
    const DOC_KINDS = { nota_simple: "Nota simple del Registro", cee: "Certificado energético", ite: "Inspección técnica (ITE / IEE)", cedula: "Cédula de habitabilidad", otro: "Otro documento" };
    const rc14 = (rc) => String(rc || "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 14);
    async function publicDocs(rc) {
      if (!VV.sb) return LS.get("viviendia_docs_local_v1", []).filter((d) => rc14(d.rc) === rc14(rc));
      const { data, error } = await VV.sb.rpc("property_docs_public", { p_rc: rc });
      if (error) return LS.get("viviendia_docs_local_v1", []).filter((d) => rc14(d.rc) === rc14(rc));
      return data || [];
    }
    const verifiedCache = new Map();
    async function verifiedRcs(rcs) {
      const need = [...new Set(rcs.map(rc14).filter((r) => r.length === 14 && !verifiedCache.has(r)))];
      if (need.length && VV.sb) {
        const { data } = await VV.sb.rpc("property_docs_verified", { p_rcs: need }).catch(() => ({ data: null }));
        need.forEach((r) => verifiedCache.set(r, (data || []).includes(r)));
      }
      return new Set(rcs.map(rc14).filter((r) => verifiedCache.get(r)));
    }
    function shareUrl(rc, lat, lng) {
      const base = location.href.split("#")[0].split("?")[0];
      return `${base}?pasaporte=${encodeURIComponent(rc)}${lat ? `&ll=${(+lat).toFixed(5)},${(+lng).toFixed(5)}` : ""}`;
    }
    async function zoneValue(lat, lng) {
      const data = await VV.fetchJsonCached(`${VV.DATA_BASE}precios_mapa.json`, 30000);
      const f = (data.features || []).find((x) => VV.pointInGeometry(x.geometry, lng, lat));
      return f ? { v: f.properties.v, k: f.properties.k, name: f.properties.n, code: f.properties.c } : null;
    }
    const LVL = { ok: "🟢", warn: "🟡", bad: "🔴", na: "⚪" };

    async function openPassport({ rc, lat, lng } = {}) {
      const U = ui();
      if (!U) return;
      rc = String(rc || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
      if (rc.length !== 14 && rc.length !== 20) { showToast("Hace falta una referencia catastral válida"); return; }
      track("pasaporte", rc.slice(0, 7));
      const listings = (VV.getAllListings() || []).filter((it) => rc14(it.rc) === rc14(rc));
      if (!lat && listings[0]) { lat = listings[0].lat; lng = listings[0].lng; }
      const url = shareUrl(rc, lat, lng);
      const box = U.openModal(`${U.head("🪪 Pasaporte del inmueble", `Referencia catastral <b class="pp-rc">${esc(rc)}</b>`, `<button type="button" class="pro-btn sm ghost" id="ppShare">🔗 Copiar enlace</button>`)}
        <div class="pro-body pp">
          <div id="ppSeal"></div>
          <section class="pp-sec"><h4>🏛️ Datos del Catastro</h4><div id="ppCat" class="pp-muted">Consultando el Catastro…</div></section>
          <section class="pp-sec"><h4>📑 Documentación</h4><div id="ppDocs" class="pp-muted">Cargando…</div></section>
          <section class="pp-sec"><h4>🚦 Riesgos y entorno</h4><div id="ppRisk" class="pp-muted">${lat ? "Consultando servicios oficiales…" : "Sin ubicación: abre el pasaporte desde el mapa o desde un anuncio para ver los riesgos."}</div></section>
          <section class="pp-sec"><h4>💸 IBI e inspección técnica</h4><div id="ppIbi" class="pp-muted">Calculando…</div></section>
          <section class="pp-sec"><h4>💶 Mercado de la zona</h4><div id="ppMkt" class="pp-muted">${lat ? "Cargando…" : "—"}</div></section>
          <section class="pp-sec"><h4>📈 Historial en Viviendia</h4><div id="ppHist"></div></section>
          <div class="pp-note">El pasaporte reúne datos públicos (Catastro, Ministerios, CSN, Agencia Europea de Medio Ambiente, Generalitat) y lo que el anunciante ha aportado. Es informativo: no sustituye la nota simple ni la tasación. Los documentos aportados no se publican; solo se indica si Viviendia los ha revisado.</div>
        </div>`, { wide: true, onClose: () => { try { if (/[?&]pasaporte=/.test(location.search)) history.replaceState(null, "", location.pathname); } catch (_) {} } });
      try { history.replaceState(null, "", url); } catch (_) {}
      $("#ppShare", box).addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); showToast("Enlace del pasaporte copiado"); } catch (_) { prompt("Copia el enlace:", url); } });

      // Historial en Viviendia (anuncios de este inmueble)
      const hb = $("#ppHist", box);
      if (!listings.length) hb.innerHTML = `<div class="pp-muted">Este inmueble no tiene anuncios publicados en Viviendia ahora mismo.</div>`;
      else {
        hb.innerHTML = listings.map((it) => `<div class="pp-row"><div><b>${esc(it.title || it.type)}</b><small>${esc(VV.formatPrice ? VV.formatPrice(it) : fmtEur(it.price))}${it.area ? ` · ${fmtInt(it.area)} m²` : ""}${it.demo ? " · ejemplo" : ""}</small><div class="pp-hist" data-pp-h="${esc(it.id)}"></div></div><button type="button" class="pro-btn sm ghost" data-pp-open="${esc(it.id)}">Ver anuncio</button></div>`).join("");
        $$("[data-pp-open]", hb).forEach((b) => b.addEventListener("click", () => { U.closeModal(); VV.openListing(b.dataset.ppOpen); }));
        listings.forEach(async (it) => {
          const h = await getHistory(it).catch(() => null);
          const el = $(`[data-pp-h="${CSS.escape(it.id)}"]`, hb);
          if (!h || !el) return;
          const d = h.created_at ? daysAgo(h.created_at) : null;
          el.innerHTML = `<small>${d != null ? `Publicado ${esc(daysTxt(d))} · ` : ""}${fmtInt(+h.views_total || 0)} visitas${h.contacts != null ? ` · ${fmtInt(+h.contacts)} contactos` : ""}</small>${priceTimeline(h.prices, it.op)}`;
        });
      }

      // Documentación
      const renderDocs = async () => {
        const docs = await publicDocs(rc).catch(() => []);
        const byKind = {};
        docs.forEach((d) => { const cur = byKind[d.kind]; if (!cur || (d.status === "revisado" && cur.status !== "revisado")) byKind[d.kind] = d; });
        const ok = Object.values(byKind).filter((d) => d.status === "revisado");
        $("#ppSeal", box).innerHTML = byKind.nota_simple?.status === "revisado"
          ? `<div class="pp-seal">✔ Documentación revisada por Viviendia<small>${ok.length} ${ok.length === 1 ? "documento revisado" : "documentos revisados"}: ${esc(ok.map((d) => DOC_KINDS[d.kind]).join(", "))}</small></div>` : "";
        $("#ppDocs", box).classList.remove("pp-muted");
        $("#ppDocs", box).innerHTML = Object.entries(DOC_KINDS).filter(([k]) => k !== "otro").map(([k, label]) => {
          const d = byKind[k];
          const st = !d ? ["—", "No aportado"] : d.status === "revisado" ? ["✔", `Revisado por Viviendia${d.reviewed_at ? ` el ${fmtDate(d.reviewed_at)}` : ""}${d.doc_date ? ` · documento del ${fmtDate(d.doc_date)}` : ""}`] : ["⏳", "Aportado, pendiente de revisión"];
          return `<div class="pp-doc ${d ? d.status : "none"}"><span>${st[0]}</span><div><b>${esc(label)}</b><small>${esc(st[1])}</small></div></div>`;
        }).join("") + `<div class="pp-upload"><button type="button" class="pro-btn sm" id="ppUp">📤 Aportar un documento</button><small>¿Eres el propietario o el agente? Sube la nota simple, el certificado energético, la ITE o la cédula. Solo los ve el equipo de Viviendia para revisarlos.</small></div>`;
        $("#ppUp", box).addEventListener("click", () => openUpload(rc, renderDocs));
      };
      renderDocs();

      // Catastro
      (async () => {
        const el = $("#ppCat", box);
        try {
          const cat = VV.catSummarize(rc14(rc), await VV.catDnprc(rc14(rc)));
          const units = cat.units || [];
          const unit = rc.length === 20 ? units.find((u) => u.rc === rc) : units.length === 1 ? units[0] : null;
          const years = units.map((u) => parseInt(u.ant, 10)).filter((x) => x > 1500);
          const rows = [
            ["Dirección", cat.direccion || "—"], ["Municipio", [cat.municipio, cat.provincia].filter(Boolean).join(", ") || "—"],
            ["Clase", cat.clase === "RU" ? "Rústica" : cat.clase === "UR" ? "Urbana" : cat.clase || "—"],
            ["Superficie de la parcela", cat.supSuelo ? `${fmtInt(cat.supSuelo)} m²` : "—"],
            ["Inmuebles en la parcela", fmtInt(units.length)],
            ["Año de construcción", unit?.ant || (years.length ? String(Math.min(...years)) : "—")]
          ];
          if (unit) rows.push(["Este inmueble", `${unit.loc ? `${unit.loc} · ` : ""}${unit.uso || ""}${unit.sfc ? ` · ${fmtInt(unit.sfc)} m² construidos` : ""}`]);
          el.classList.remove("pp-muted");
          el.innerHTML = `<div class="pp-grid">${rows.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
            ${units.length > 1 && !unit ? `<details class="pp-units"><summary>Ver los ${units.length} inmuebles</summary>${units.slice(0, 60).map((u) => `<div class="pp-row"><div><b>${esc(u.loc || u.rc)}</b><small>${esc([u.uso, u.sfc ? `${fmtInt(u.sfc)} m²` : "", u.ant].filter(Boolean).join(" · "))}</small></div><button type="button" class="pro-btn sm ghost" data-pp-unit="${esc(u.rc)}">Pasaporte</button></div>`).join("")}</details>` : ""}`;
          $$("[data-pp-unit]", el).forEach((b) => b.addEventListener("click", () => openPassport({ rc: b.dataset.ppUnit, lat, lng })));
          // IBI e ITE
          const codes = lat ? await VV.zoneCodes(lat, lng, { ignoreCatastro: true }).catch(() => null) : null;
          const zv = lat ? await zoneValue(lat, lng).catch(() => null) : null;
          const area = unit?.sfc || 0;
          const ib = $("#ppIbi", box);
          if (!codes) { ib.textContent = "Sin ubicación para calcularlo."; }
          else {
            const est = await VV.ibiEstimate({ muni: codes.muni, prov: codes.prov, value: zv?.v && area ? zv.v * area : 0 }).catch(() => null);
            const resid = !units.length || units.some((u) => /vivienda|residencial/i.test(u.uso || ""));
            const ite = VV.iteStatus({ prov: codes.prov, muni: codes.muni, year: unit?.ant || (years.length ? Math.min(...years) : null), units: units.length, resid });
            ib.classList.remove("pp-muted");
            ib.innerHTML = `${est?.ok ? `<div class="pp-row1">🧾 <div><b>${est.ibi ? `IBI ≈ ${esc(fmtEur(Math.round(est.ibi / 10) * 10))} al año` : `Tipo del IBI: ${esc(String(est.tipo).replace(".", ","))} %`}</b><small>Tipo de ${esc(codes.name || "el municipio")}: ${esc(String(est.tipo).replace(".", ","))} % · última revisión catastral ${esc(String(est.rev || "—"))}${est.ibi ? ` · horquilla ${esc(fmtEur(Math.round(est.ibiLow / 10) * 10))} – ${esc(fmtEur(Math.round(est.ibiHigh / 10) * 10))}` : units.length > 1 ? " · elige un inmueble para estimar el importe" : ""}</small></div></div>` : `<div class="pp-muted">${esc(est?.reason || "IBI no disponible")}</div>`}
              <div class="pp-row1">${LVL[ite.level] || "⚪"} <div><b>${esc(ite.text)}</b><small>${esc(ite.hint || "")}</small></div></div>`;
          }
          if (lat && !VV.state?.__ppNoRisk) {
            const risks = await VV.listingRiskCheck({ lat, lng }, unit?.rc || rc).catch(() => []);
            const rk = $("#ppRisk", box);
            rk.classList.remove("pp-muted");
            rk.innerHTML = risks.length ? `<div class="an-risks">${risks.map((x) => `<div class="an-risk an-${x.level}"><span>${LVL[x.level]}</span><div><b>${esc(x.label)}</b><small>${esc(x.text)}</small></div></div>`).join("")}</div>` : "No disponible ahora mismo";
          }
          const mk = $("#ppMkt", box);
          if (zv) {
            mk.classList.remove("pp-muted");
            mk.innerHTML = `<div class="pp-row1">💶 <div><b>${zv.k === "o" ? "" : "≈ "}${esc(fmtEur(zv.v))}/m² en ${esc(zv.name || "la zona")}</b><small>${zv.k === "o" ? "Valor tasado medio (Ministerio de Vivienda)" : zv.k === "e" ? "Estimación a partir del alquiler oficial del municipio" : "Media de la provincia"}${area ? ` · valor orientativo de este inmueble ≈ ${esc(fmtEur(Math.round((zv.v * area) / 1000) * 1000))}` : ""}</small></div></div>`;
          } else if (lat) mk.textContent = "Sin datos de precio para este punto.";
        } catch (e) {
          el.innerHTML = `El Catastro no responde ahora mismo o la referencia no existe. <button type="button" class="pro-btn sm ghost" id="ppRetry">Reintentar</button>`;
          $("#ppRetry", el)?.addEventListener("click", () => openPassport({ rc, lat, lng }));
          $("#ppIbi", box).textContent = "—";
        }
      })();
      return box;
    }

    function openUpload(rc, onDone) {
      const U = ui();
      if (!VV.user) { showToast("Inicia sesión para aportar documentos"); VV.openLogin?.("login"); return; }
      const box = U.openModal(`${U.head("📤 Aportar un documento", `Inmueble ${esc(rc)}`)}
        <div class="pro-body"><form class="pro-card" id="ppUpForm">
          <label class="pro-field">Documento<select name="kind">${Object.entries(DOC_KINDS).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
          <label class="pro-field">Fecha del documento<input type="date" name="doc_date" /></label>
          <label class="pro-field">Archivo (PDF, JPG o PNG, máx. 10 MB)<input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required /></label>
          <div class="pro-muted">El archivo no se publica. Lo revisa el equipo de Viviendia y en el pasaporte solo aparece «Revisado por Viviendia» con la fecha. Sube solo documentos de inmuebles que vendes o gestionas.</div>
          <button type="submit" class="pro-btn primary">Subir para revisión</button>
        </form></div>`);
      $("#ppUpForm", box).addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const file = fd.get("file");
        if (!file || !file.size) return;
        if (file.size > 10 * 1024 * 1024) { showToast("El archivo supera los 10 MB"); return; }
        const btn = $("button[type=submit]", box); btn.disabled = true; btn.textContent = "Subiendo…";
        try {
          const ext = (file.name.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
          const path = `${VV.user.id}/${rc}-${fd.get("kind")}-${Date.now()}.${ext}`;
          const up = await VV.sb.storage.from("property-docs").upload(path, file, { contentType: file.type, upsert: false });
          if (up.error) throw up.error;
          const { error } = await VV.sb.from("property_docs").insert({ rc, kind: fd.get("kind"), file_path: path, file_name: file.name.slice(0, 160), doc_date: fd.get("doc_date") || null });
          if (error) { await VV.sb.storage.from("property-docs").remove([path]).catch(() => {}); throw error; }
          track("documento_aportado", fd.get("kind"));
          showToast("Documento enviado: lo revisaremos lo antes posible");
          U.closeModal();
          openPassport({ rc, ...(LS.get("vv_pp_last", {})) });
          onDone?.();
        } catch (err) {
          btn.disabled = false; btn.textContent = "Subir para revisión";
          showToast(/property_docs|bucket|schema cache|does not exist|not found/i.test(err.message || "") ? "Falta activar los documentos en Supabase (ejecuta schema_pro.sql)" : `No se pudo subir: ${err.message || err}`);
        }
      });
    }

    async function openReview() {
      const U = ui();
      if (!VV.sb || !VV.user) { showToast("Inicia sesión con una cuenta del equipo de Viviendia"); return; }
      const { data: isAdmin } = await VV.sb.rpc("is_vv_admin").catch(() => ({ data: false }));
      if (!isAdmin) {
        U.openModal(`${U.head("🪪 Revisar documentos", "Solo para el equipo de Viviendia")}<div class="pro-body"><div class="pro-card"><p style="margin:0">Tu cuenta no es revisora. Para nombrar revisora una cuenta, ejecuta en el SQL Editor de Supabase:</p><pre class="pp-pre">insert into public.vv_admins (user_id)
select id from auth.users where email = 'TU_EMAIL';</pre></div></div>`);
        return;
      }
      const box = U.openModal(`${U.head("🪪 Revisar documentos", "Comprueba que el documento corresponde a la referencia y está vigente")}<div class="pro-body" id="rvBody"><div class="of-empty">Cargando…</div></div>`, { wide: true });
      const load = async () => {
        const { data, error } = await VV.sb.from("property_docs").select("*").order("created_at", { ascending: true }).limit(200);
        const body = $("#rvBody", box);
        if (error) { body.innerHTML = `<div class="of-empty">${esc(error.message)}</div>`; return; }
        const pend = (data || []).filter((d) => d.status === "pendiente");
        const done = (data || []).filter((d) => d.status !== "pendiente").slice(-20).reverse();
        const row = (d) => `<div class="of-item"><div class="of-item-title">${esc(DOC_KINDS[d.kind] || d.kind)} · ${esc(d.rc)}</div>
          <div class="of-item-meta">${esc(d.file_name)} · subido el ${esc(fmtDate(d.created_at))}${d.doc_date ? ` · fecha del documento ${esc(fmtDate(d.doc_date))}` : ""} · estado: <b>${esc(d.status)}</b>${d.review_note ? ` · ${esc(d.review_note)}` : ""}</div>
          <div class="of-item-actions"><button type="button" class="pro-btn sm ghost" data-rv-open="${esc(d.file_path)}">Abrir archivo</button><button type="button" class="pro-btn sm ghost" data-rv-pp="${esc(d.rc)}">Pasaporte</button>
          ${d.status === "pendiente" ? `<button type="button" class="pro-btn sm primary" data-rv-ok="${esc(d.id)}">✔ Revisado</button><button type="button" class="pro-btn sm ghost" data-rv-no="${esc(d.id)}">Rechazar</button>` : ""}</div></div>`;
        body.innerHTML = `<h4 class="pp-h">Pendientes (${pend.length})</h4><div class="of-list">${pend.map(row).join("") || `<div class="of-empty">No hay documentos pendientes.</div>`}</div>
          ${done.length ? `<h4 class="pp-h">Últimos revisados</h4><div class="of-list">${done.map(row).join("")}</div>` : ""}`;
        $$("[data-rv-open]", body).forEach((b) => b.addEventListener("click", async () => {
          const { data: s, error: e2 } = await VV.sb.storage.from("property-docs").createSignedUrl(b.dataset.rvOpen, 300);
          if (e2) showToast(e2.message); else window.open(s.signedUrl, "_blank", "noopener");
        }));
        $$("[data-rv-pp]", body).forEach((b) => b.addEventListener("click", () => openPassport({ rc: b.dataset.rvPp })));
        const setStatus = async (id, status) => {
          const note = status === "rechazado" ? (prompt("Motivo del rechazo (lo verá solo quien lo subió):", "No corresponde a la referencia o no es legible") || "") : "";
          const { error: e3 } = await VV.sb.from("property_docs").update({ status, review_note: note.slice(0, 300) }).eq("id", id);
          if (e3) showToast(e3.message); else { showToast(status === "revisado" ? "Marcado como revisado" : "Rechazado"); load(); }
        };
        $$("[data-rv-ok]", body).forEach((b) => b.addEventListener("click", () => setStatus(b.dataset.rvOk, "revisado")));
        $$("[data-rv-no]", body).forEach((b) => b.addEventListener("click", () => setStatus(b.dataset.rvNo, "rechazado")));
      };
      load();
    }

    // Sello en las tarjetas de resultados
    async function sealCards() {
      const cards = $$("#prList .pr-card[data-pr-id]:not([data-seal])");
      if (!cards.length || !VV.sb) return;
      const all = VV.getAllListings() || [];
      const items = cards.map((c) => { c.dataset.seal = "1"; return [c, all.find((x) => x.id === c.dataset.prId)]; }).filter(([, it]) => it?.rc);
      if (!items.length) return;
      const ok = await verifiedRcs(items.map(([, it]) => it.rc)).catch(() => new Set());
      items.forEach(([c, it]) => { if (ok.has(rc14(it.rc)) && c.isConnected) c.querySelector("div")?.insertAdjacentHTML("beforeend", `<span class="pr-lbl seal" title="Nota simple revisada por Viviendia">✔ Documentación revisada</span>`); });
    }
    const prList = $("#prList");
    if (prList) new MutationObserver(() => sealCards()).observe(prList, { childList: true });

    // =====================================================================
    // 3. COSTE REAL AL MES Y TIEMPO AL TRABAJO
    // =====================================================================
    const WORK_KEY = "viviendia_work_v1";
    const CEE_KWH = { A: 40, B: 70, C: 110, D: 160, E: 220, F: 300, G: 400 }; // energía primaria típica, kWh/m²·año
    function energyMonthly(area, letter, year) {
      const L = letter || (year >= 2008 ? "C" : year >= 1980 ? "E" : year ? "F" : "E");
      const kwh = CEE_KWH[L] * area * 0.35; // consumo real ≈ 1/3 de la energía primaria del certificado
      return { eur: (kwh * 0.16) / 12, letter: L, guessed: !letter };
    }
    function mountCost(item, box) {
      const card = document.createElement("section");
      card.className = "cr-card";
      const isRent = item.op === "alquilar";
      const area = +item.area || 0;
      const isFlat = /piso|ático|atico/i.test(item.type || "");
      const prefsC = LS.get("viviendia_cost_prefs_v1", {});
      const comunidad0 = prefsC[item.id] ?? (isFlat ? Math.round(Math.min(250, Math.max(40, area * 1.2)) / 5) * 5 : 0);
      card.innerHTML = `<div class="hx-head"><b>🏠 Coste real de vivir aquí</b><span class="cr-total" data-cr-total>…</span></div>
        <div class="cr-rows" data-cr-rows></div>
        <label class="cr-edit">Comunidad (€/mes)<input type="number" min="0" step="5" value="${comunidad0}" data-cr-com /></label>
        <div class="hx-note">${isRent ? "Alquiler, energía estimada según la letra energética (o la antigüedad) y seguro." : "Hipoteca con tu entrada, plazo e interés de la calculadora, IBI estimado, comunidad, seguro de hogar y energía estimada según la letra energética (o la antigüedad)."} Orientativo.</div>
        <div class="cr-work" data-cr-work></div>`;
      const after = box.querySelector(".an-card") || box.querySelector(".hx-card") || box.querySelector("p");
      (after || box.lastElementChild).insertAdjacentElement("afterend", card);
      const st = { ibi: null, letter: null, year: null };
      const paint = () => {
        const com = Math.max(0, +$("[data-cr-com]", card).value || 0);
        prefsC[item.id] = com; LS.set("viviendia_cost_prefs_v1", prefsC);
        const en = energyMonthly(area || 80, st.letter, st.year);
        const seguro = (150 + 1.2 * (area || 80)) / 12;
        const rows = [];
        if (isRent) rows.push(["🔑 Alquiler", +item.price]);
        else {
          const pr = { entrada: 20, interes: 3, anos: 30, ...LS.get("viviendia_hip_prefs_v1", {}) };
          const h = window.VVMortgage?.calc({ price: +item.price, entrada: pr.entrada, interes: pr.interes, anos: pr.anos, ccaa: "Cataluña", nueva: false });
          if (h) rows.push([`🏦 Hipoteca (${pr.entrada} % de entrada, ${pr.anos} años al ${String(pr.interes).replace(".", ",")} %)`, h.cuota]);
          rows.push([st.ibi ? "🧾 IBI (estimado)" : "🧾 IBI (calculando…)", st.ibi ? st.ibi / 12 : 0]);
          rows.push(["🛡️ Seguro de hogar (aprox.)", seguro]);
        }
        if (com) rows.push(["🏢 Comunidad", com]);
        rows.push([`⚡ Energía (letra ${en.letter}${en.guessed ? " supuesta" : ""}, aprox.)`, en.eur]);
        const total = rows.reduce((a, [, v]) => a + (v || 0), 0);
        $("[data-cr-rows]", card).innerHTML = rows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(fmtEur(Math.round(v)))}</b></div>`).join("");
        $("[data-cr-total]", card).textContent = `≈ ${fmtEur(Math.round(total / 10) * 10)}/mes`;
      };
      $("[data-cr-com]", card).addEventListener("input", paint);
      document.addEventListener("vv:analysis", (ev) => {
        if (ev.detail?.item?.id !== item.id) return;
        const p = ev.detail.parts || {};
        if (p.costs?.ibi?.ibi) st.ibi = p.costs.ibi.ibi;
        const cee = (p.risks || []).find((x) => x.k === "cee");
        const m = cee && /\b([A-G])\b/.exec(cee.text || "");
        if (m) st.letter = m[1];
        const u = p.catastro?.unit;
        if (u?.ant) st.year = +u.ant;
        if (card.isConnected) paint();
      });
      paint();
      mountWork(item, $("[data-cr-work]", card));
    }
    function mountWork(item, el) {
      const w = LS.get(WORK_KEY, null);
      if (!w) {
        el.innerHTML = `<div class="cr-w-form"><b>🧭 ¿Cuánto tardarías al trabajo?</b><div class="cr-w-row"><input type="text" placeholder="Dirección de tu trabajo o estudios" data-w-q /><button type="button" class="pro-btn sm" data-w-save>Calcular</button></div><small>Se guarda solo en este navegador.</small></div>`;
        const go = async () => {
          const q = $("[data-w-q]", el).value.trim();
          if (q.length < 3) return;
          $("[data-w-save]", el).disabled = true;
          try {
            const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=es&limit=1&q=${encodeURIComponent(q)}`);
            const j = await r.json();
            if (!j?.[0]) { showToast("No he encontrado esa dirección"); $("[data-w-save]", el).disabled = false; return; }
            LS.set(WORK_KEY, { label: q, lat: +j[0].lat, lng: +j[0].lon });
            track("trabajo_guardado");
            mountWork(item, el);
          } catch (_) { showToast("El buscador de direcciones no responde"); $("[data-w-save]", el).disabled = false; }
        };
        $("[data-w-save]", el).addEventListener("click", go);
        $("[data-w-q]", el).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
        return;
      }
      const km = (a, b, c, d) => { const R = 6371, t = Math.PI / 180; const x = Math.sin(((c - a) * t) / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(((d - b) * t) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
      const line = km(item.lat, item.lng, w.lat, w.lng);
      const gm = (mode) => `https://www.google.com/maps/dir/?api=1&origin=${item.lat},${item.lng}&destination=${w.lat},${w.lng}&travelmode=${mode}`;
      const mins = (m) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`);
      el.innerHTML = `<div class="cr-w-head"><b>🧭 Al trabajo</b> <small>${esc(w.label)}</small> <button type="button" class="cr-w-chg" data-w-chg>cambiar</button></div>
        <div class="cr-w-modes"><div data-w-car>🚗 <b>calculando…</b></div>
          ${line <= 15 ? `<div>🚲 <b>≈ ${esc(mins(((line * 1.3) / 15) * 60))}</b></div>` : ""}
          ${line <= 5 ? `<div>🚶 <b>≈ ${esc(mins(((line * 1.25) / 4.8) * 60))}</b></div>` : ""}
          <a href="${gm("transit")}" target="_blank" rel="noopener">🚆 Transporte público ↗</a></div>`;
      $("[data-w-chg]", el).addEventListener("click", () => { localStorage.removeItem(WORK_KEY); mountWork(item, el); });
      fetch(`https://router.project-osrm.org/route/v1/driving/${item.lng},${item.lat};${w.lng},${w.lat}?overview=false`)
        .then((r) => r.json()).then((j) => {
          const rt = j?.routes?.[0];
          const c = $("[data-w-car]", el);
          if (!c) return;
          c.innerHTML = rt ? `🚗 <b>${esc(mins(rt.duration / 60))}</b> <small>${esc((rt.distance / 1000).toFixed(1).replace(".", ","))} km sin tráfico</small> <a href="${gm("driving")}" target="_blank" rel="noopener">↗</a>` : `🚗 <b>≈ ${esc(mins(((line * 1.35) / 45) * 60))}</b> <small>estimado</small>`;
        }).catch(() => { const c = $("[data-w-car]", el); if (c) c.innerHTML = `🚗 <b>≈ ${esc(mins(((line * 1.35) / 45) * 60))}</b> <small>estimado</small> <a href="${gm("driving")}" target="_blank" rel="noopener">↗</a>`; });
    }

    // =====================================================================
    // 4. MAPA DE DEMANDA E ÍNDICE VIVIENDIA
    // =====================================================================
    let demandLayer = null, demandLegend = null;
    function clearDemand() {
      if (demandLayer) { VV.map.removeLayer(demandLayer); demandLayer = null; }
      demandLegend?.remove(); demandLegend = null;
    }
    async function localDemand(b, cell) {
      // Sin Supabase: las búsquedas guardadas de este navegador (modo demo)
      const list = LS.get("viviendia_saved_searches_v1", []);
      const map = new Map();
      list.forEach((s) => {
        let lat, lng;
        if (s.polygon?.length) { lat = s.polygon.reduce((a, p) => a + p[0], 0) / s.polygon.length; lng = s.polygon.reduce((a, p) => a + p[1], 0) / s.polygon.length; }
        else if (s.bbox) { lat = (s.bbox[0] + s.bbox[2]) / 2; lng = (s.bbox[1] + s.bbox[3]) / 2; } else return;
        if (lat < b.getSouth() || lat > b.getNorth() || lng < b.getWest() || lng > b.getEast()) return;
        const k = `${Math.floor(lat / cell)}|${Math.floor(lng / cell)}|${s.op}`;
        const c = map.get(k) || { lat: (Math.floor(lat / cell) + 0.5) * cell, lng: (Math.floor(lng / cell) + 0.5) * cell, cell, op: s.op, searches: 0, budgets: [], views: 0 };
        c.searches++; if (s.filters?.pmax) c.budgets.push(+s.filters.pmax);
        map.set(k, c);
      });
      return [...map.values()].map((c) => ({ ...c, pmax: median(c.budgets) }));
    }
    async function showDemand(op = "comprar") {
      const U = ui();
      U?.closeModal();
      VV.setAppMode?.("portal");
      const map = VV.map;
      const z = map.getZoom();
      const cell = z >= 14 ? 0.005 : z >= 12 ? 0.01 : z >= 10 ? 0.02 : 0.05;
      const b = map.getBounds();
      let cells = [], demo = false;
      if (VV.sb && VV.user) {
        const { data, error } = await VV.sb.rpc("demand_cells", { p_s: b.getSouth(), p_w: b.getWest(), p_n: b.getNorth(), p_e: b.getEast(), p_cell: cell });
        if (error) { if (/demand_cells|schema cache|does not exist/i.test(error.message)) { cells = await localDemand(b, cell); demo = true; } else { showToast(error.message); return; } }
        else cells = data || [];
      } else { cells = await localDemand(b, cell); demo = true; }
      cells = cells.filter((c) => c.op === op);
      clearDemand();
      const listings = (VV.getAllListings() || []).filter((it) => it.op === op);
      const maxS = Math.max(1, ...cells.map((c) => c.searches));
      demandLayer = L.layerGroup().addTo(map);
      cells.forEach((c) => {
        const h = c.cell / 2;
        const bounds = [[c.lat - h, c.lng - h], [c.lat + h, c.lng + h]];
        const supply = listings.filter((it) => it.lat >= c.lat - h && it.lat < c.lat + h && it.lng >= c.lng - h && it.lng < c.lng + h && (!c.pmax || +it.price <= c.pmax * 1.05)).length;
        const ratio = c.searches / Math.max(1, supply);
        const color = c.searches === 0 ? "#64748b" : ratio >= 3 ? "#dc2626" : ratio >= 1.5 ? "#f97316" : "#16a34a";
        const op2 = 0.18 + 0.5 * (c.searches / maxS);
        L.rectangle(bounds, { color, weight: 1, fillColor: color, fillOpacity: c.searches ? op2 : 0.12 }).addTo(demandLayer)
          .bindTooltip(`<b>${c.searches} ${c.searches === 1 ? "búsqueda guardada" : "búsquedas guardadas"}</b>${c.pmax ? `<br>Presupuesto mediano: ${esc(fmtEur(c.pmax))}${op === "alquilar" ? "/mes" : ""}` : ""}${c.rooms ? `<br>${esc(String(Math.round(c.rooms)))}+ habitaciones` : ""}${c.views ? `<br>${fmtInt(c.views)} visitas a anuncios en 30 días` : ""}<br>Oferta que encaja: ${supply} ${supply === 1 ? "anuncio" : "anuncios"}${c.searches && ratio >= 1.5 ? `<br><b>Falta oferta: buena zona para captar</b>` : ""}`, { sticky: true });
      });
      demandLegend = document.createElement("div");
      demandLegend.className = "dm-legend";
      demandLegend.innerHTML = `<b>📊 Demanda · ${op === "alquilar" ? "alquiler" : "compra"}</b>
        <div><i style="background:#dc2626"></i>Falta mucha oferta</div><div><i style="background:#f97316"></i>Falta oferta</div><div><i style="background:#16a34a"></i>Oferta suficiente</div><div><i style="background:#64748b"></i>Solo visitas</div>
        <small>${cells.length ? `${cells.length} zonas con demanda en la vista` : "Sin zonas con suficientes búsquedas en esta vista"}${demo ? " · modo demo: tus búsquedas de este navegador" : " · mínimo 3 búsquedas por zona, anónimas"}</small>
        <div class="dm-btns"><button type="button" data-dm-op>${op === "alquilar" ? "Ver compra" : "Ver alquiler"}</button><button type="button" data-dm-re>Actualizar</button><button type="button" data-dm-x>✕ Quitar</button></div>`;
      document.body.appendChild(demandLegend);
      $("[data-dm-x]", demandLegend).addEventListener("click", clearDemand);
      $("[data-dm-re]", demandLegend).addEventListener("click", () => showDemand(op));
      $("[data-dm-op]", demandLegend).addEventListener("click", () => showDemand(op === "alquilar" ? "comprar" : "alquilar"));
      track("mapa_demanda", op);
    }

    async function buildIndex() {
      const all = (VV.getAllListings() || []).filter((it) => it.op === "comprar" && +it.price > 0 && +it.area > 0 && it.lat);
      const real = all.filter((it) => !it.demo);
      const items = real.length >= 3 ? real : all;
      const demo = !real.length || real.length < 3;
      const prices = new Map(), stats = {};
      const ids = items.filter(remote).map((it) => it.id);
      if (ids.length) {
        const [ph, st] = await Promise.all([
          VV.sb.from("listing_price_history").select("listing_id, price, changed_at").in("listing_id", ids.slice(0, 500)).order("changed_at"),
          VV.sb.rpc("listings_stats", { p_ids: ids.slice(0, 500) })
        ]);
        (ph.data || []).forEach((r) => { const a = prices.get(r.listing_id) || []; a.push(+r.price); prices.set(r.listing_id, a); });
        Object.assign(stats, st.data || {});
      }
      const data = await VV.fetchJsonCached(`${VV.DATA_BASE}precios_mapa.json`, 30000);
      const groups = new Map();
      items.forEach((it) => {
        const f = (data.features || []).find((x) => VV.pointInGeometry(x.geometry, it.lng, it.lat));
        const key = f?.properties.c || it.city || "?";
        const g = groups.get(key) || { name: f?.properties.n || it.city || "—", ref: f?.properties.v || null, kind: f?.properties.k, m2: [], cuts: [], days: [], views: [], n: 0, cutN: 0 };
        g.n++;
        g.m2.push(+it.price / +it.area);
        const ph = prices.get(it.id);
        if (ph?.length > 1) { const cut = ((ph[ph.length - 1] - ph[0]) / ph[0]) * 100; if (cut < 0) { g.cuts.push(cut); g.cutN++; } }
        if (it.createdAt) g.days.push(daysAgo(it.createdAt));
        if (stats[it.id]) g.views.push(+stats[it.id].views_30d || 0);
        groups.set(key, g);
      });
      return { demo, n: items.length, rows: [...groups.values()].map((g) => {
        const m2 = median(g.m2);
        return { name: g.name, n: g.n, m2, ref: g.ref, kind: g.kind, gap: m2 && g.ref ? ((m2 - g.ref) / g.ref) * 100 : null, cutPct: g.n ? (g.cutN / g.n) * 100 : null, cut: median(g.cuts), days: median(g.days), views: g.views.length ? median(g.views) : null };
      }).sort((a, b) => b.n - a.n) };
    }
    async function openDemand() {
      const U = ui();
      if (!U) return;
      if (U.requirePro && !U.requirePro("Demanda e índice Viviendia")) return;
      const box = U.openModal(`${U.head("📊 Demanda e índice Viviendia", "Datos propios de Viviendia: lo que ningún portal publica")}
        <div class="pro-body">
          <div class="pro-card"><b>🗺️ Mapa de demanda</b>
            <p class="pro-muted" style="margin:4px 0 8px">Dónde buscan los compradores (búsquedas guardadas, anónimas y agrupadas por zonas de al menos 3), con qué presupuesto, y si hay oferta que encaje. En rojo, donde más falta producto: ahí conviene captar.</p>
            <div class="of-item-actions"><button type="button" class="pro-btn primary sm" data-dm="comprar">Ver demanda de compra en el mapa</button><button type="button" class="pro-btn sm ghost" data-dm="alquilar">Ver demanda de alquiler</button></div></div>
          <div class="pro-card"><b>📈 Índice Viviendia por municipio</b><div id="ixBody" class="pro-muted" style="margin-top:6px">Calculando…</div></div>
        </div>`, { wide: true });
      $$("[data-dm]", box).forEach((b) => b.addEventListener("click", () => showDemand(b.dataset.dm)));
      try {
        const ix = await buildIndex();
        const f1 = (v, s = "") => (v == null || !Number.isFinite(v) ? "—" : `${fmtInt(Math.round(v))}${s}`);
        $("#ixBody", box).classList.remove("pro-muted");
        $("#ixBody", box).innerHTML = ix.rows.length ? `<div class="ix-wrap"><table class="pro-table ix"><thead><tr><th>Municipio</th><th>Anuncios</th><th>€/m² oferta</th><th>€/m² tasado</th><th>Brecha</th><th>Con rebaja</th><th>Rebaja media</th><th>Días publicado</th><th>Visitas 30 d</th></tr></thead><tbody>
          ${ix.rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${r.n}</td><td class="n">${f1(r.m2, " €")}</td><td class="n">${r.ref ? `${r.kind === "o" ? "" : "≈ "}${f1(r.ref, " €")}` : "—"}</td><td class="n ${r.gap > 15 ? "hi" : r.gap < -5 ? "lo" : ""}">${r.gap == null ? "—" : esc(pct(r.gap))}</td><td class="n">${r.cutPct == null ? "—" : `${Math.round(r.cutPct)} %`}</td><td class="n">${r.cut == null ? "—" : esc(pct(r.cut))}</td><td class="n">${f1(r.days)}</td><td class="n">${f1(r.views)}</td></tr>`).join("")}
          </tbody></table></div>
          <div class="pro-muted" style="margin-top:6px">${ix.demo ? "Con los anuncios de ejemplo: el índice se llena con datos reales a medida que se publican anuncios en Viviendia. " : `${ix.n} anuncios en venta. `}<b>Brecha</b>: cuánto piden los anunciantes por encima (o por debajo) del valor tasado oficial. <b>Con rebaja</b>: anuncios que han bajado de precio desde que se publicaron. Medianas; con pocos anuncios, orientativo.</div>`
          : `<div class="of-empty">Todavía no hay anuncios suficientes.</div>`;
      } catch (e) { $("#ixBody", box).textContent = `No se pudo calcular: ${e.message || e}`; }
    }

    // =====================================================================
    // Enganches: cada anuncio, ficha de Data y enlace ?pasaporte=
    // =====================================================================
    document.addEventListener("vv:listing", (ev) => {
      const { item, box } = ev.detail || {};
      if (!item || !box) return;
      try { mountHistory(item, box); } catch (e) { console.warn("Historial", e); }
      try { mountCost(item, box); } catch (e) { console.warn("Coste", e); }
      if (item.rc) {
        const an = box.querySelector(".an-head");
        if (an && !an.querySelector("[data-pp]")) {
          an.insertAdjacentHTML("beforeend", `<button type="button" class="pp-btn" data-pp>🪪 Pasaporte del inmueble</button>`);
          an.querySelector("[data-pp]").addEventListener("click", () => { LS.set("vv_pp_last", { lat: item.lat, lng: item.lng }); openPassport({ rc: item.rc, lat: item.lat, lng: item.lng }); });
        }
      }
    });
    document.getElementById("btnPassport")?.addEventListener("click", () => {
      const s = VV.state || {};
      if (!s.rc) { showToast("Pincha primero en una parcela"); return; }
      LS.set("vv_pp_last", { lat: s.lat, lng: s.lng });
      openPassport({ rc: s.rc, lat: s.lat, lng: s.lng });
    });
    const qs = new URLSearchParams(location.search);
    if (qs.get("pasaporte")) {
      const [la, ln] = String(qs.get("ll") || "").split(",").map(Number);
      const go = () => openPassport({ rc: qs.get("pasaporte"), lat: Number.isFinite(la) ? la : null, lng: Number.isFinite(ln) ? ln : null });
      if (ui()) setTimeout(go, 300); else document.addEventListener("vv:pro-ready", go, { once: true });
      setTimeout(() => { if (!document.querySelector(".pp")) go(); }, 2500);
    }

    window.VVInmueble = { openPassport, openReview, openDemand, showDemand, clearDemand, buildIndex, getHistory };
  };
  if (window.VV) start(); else document.addEventListener("vv:ready", start, { once: true });
})();
