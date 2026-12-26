/* Viviendia · Portal: seguir la bajada de precio de cualquier anuncio y comparar anuncios lado a lado. */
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
    const isUuid = (id) => /^[0-9a-f-]{36}$/i.test(String(id || ""));
    const byId = (id) => (VV.getAllListings() || []).find((x) => x.id === id);

    // =====================================================================
    // 1. SEGUIR LA BAJADA DE PRECIO
    // En la cuenta (Supabase, con email) si hay sesión y el anuncio es real; si no, en este navegador.
    // =====================================================================
    const WKEY = "viviendia_watch_v1";
    const local = () => LS.get(WKEY, {});
    let remoteSet = new Set();
    async function loadRemote() {
      if (!VV.sb || !VV.user) { remoteSet = new Set(); return; }
      const { data } = await Promise.resolve(VV.sb.from("price_watches").select("listing_id")).catch(() => ({ data: null }));
      remoteSet = new Set((data || []).map((r) => r.listing_id));
    }
    const watching = (id) => remoteSet.has(id) || id in local();
    async function toggleWatch(item, btn) {
      const on = watching(item.id);
      if (VV.sb && VV.user && isUuid(item.id)) {
        if (on) await VV.sb.from("price_watches").delete().eq("listing_id", item.id);
        else {
          const { error } = await VV.sb.from("price_watches").insert({ listing_id: item.id, price_at: +item.price });
          if (error) { showToast(/price_watches|schema cache|does not exist/i.test(error.message) ? "Falta activar los avisos en Supabase (ejecuta schema_pro.sql)" : error.message); return; }
        }
        on ? remoteSet.delete(item.id) : remoteSet.add(item.id);
      }
      const l = local();
      if (on) delete l[item.id]; else if (!(VV.sb && VV.user && isUuid(item.id))) l[item.id] = +item.price;
      LS.set(WKEY, l);
      paintWatch(item, btn);
      showToast(on ? "Ya no sigues este anuncio" : VV.user && isUuid(item.id) ? "🔔 Te avisaremos por email si baja de precio" : "🔔 Te avisaremos aquí si baja de precio. Inicia sesión para recibirlo por email.");
      window.VVTrack?.(on ? "seguir_quitar" : "seguir_precio");
    }
    function paintWatch(item, btn) {
      const on = watching(item.id);
      btn.textContent = on ? "🔔 Siguiendo" : "🔔 Avisar si baja";
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    }
    // Bajadas de los anuncios seguidos en este navegador
    function checkLocalDrops() {
      const l = local();
      const notified = LS.get("viviendia_watch_notified_v1", {});
      const drops = Object.entries(l).map(([id, was]) => [byId(id), +was]).filter(([it, was]) => it && +it.price > 0 && +it.price < was && notified[it.id] !== +it.price);
      if (!drops.length) return;
      drops.forEach(([it]) => (notified[it.id] = +it.price));
      LS.set("viviendia_watch_notified_v1", notified);
      showToast(drops.length === 1 ? `📉 «${drops[0][0].title}» ha bajado ${fmtEur(drops[0][1] - drops[0][0].price)}` : `📉 ${drops.length} anuncios que sigues han bajado de precio`);
    }

    // =====================================================================
    // 2. COMPARAR ANUNCIOS
    // =====================================================================
    const CKEY = "viviendia_cmp_listings_v1";
    const MAX = 4;
    const cmpIds = () => LS.get(CKEY, []).filter((id) => byId(id));
    function toggleCmp(item, btn) {
      let ids = cmpIds();
      if (ids.includes(item.id)) ids = ids.filter((x) => x !== item.id);
      else {
        if (ids.length >= MAX) { showToast(`Puedes comparar hasta ${MAX} anuncios: quita alguno primero`); return; }
        ids.push(item.id);
        showToast(ids.length === 1 ? "Añadido. Elige otro anuncio para compararlos" : `${ids.length} anuncios para comparar`);
      }
      LS.set(CKEY, ids);
      if (btn) paintCmp(item, btn);
      paintBar();
    }
    function paintCmp(item, btn) {
      const on = cmpIds().includes(item.id);
      btn.textContent = on ? "⚖️ Añadido" : "⚖️ Comparar";
      btn.classList.toggle("on", on);
    }
    let bar = null;
    function paintBar() {
      const ids = cmpIds();
      if (!ids.length) { bar?.remove(); bar = null; return; }
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "lc-bar";
        document.body.appendChild(bar);
        bar.addEventListener("click", (e) => {
          if (e.target.closest("[data-lc-open]")) openCompare();
          if (e.target.closest("[data-lc-clear]")) { LS.set(CKEY, []); paintBar(); $$(".lc-cmp").forEach((b) => b.classList.remove("on")); }
        });
      }
      bar.innerHTML = `<span>⚖️ ${ids.length} ${ids.length === 1 ? "anuncio" : "anuncios"} para comparar</span><button type="button" data-lc-open ${ids.length < 2 ? "disabled" : ""}>Comparar</button><button type="button" data-lc-clear aria-label="Vaciar">✕</button>`;
    }

    const mortgage = (price) => {
      const pr = { entrada: 20, interes: 3, anos: 30, ...LS.get("viviendia_hip_prefs_v1", {}) };
      return window.VVMortgage?.calc({ price, entrada: pr.entrada, interes: pr.interes, anos: pr.anos, ccaa: "Cataluña", nueva: false })?.cuota || null;
    };
    async function openCompare() {
      const U = ui();
      if (!U) return;
      const items = cmpIds().map(byId).filter(Boolean);
      if (items.length < 2) { showToast("Elige al menos 2 anuncios"); return; }
      const rows = [
        ["Precio", (it) => esc(VV.formatPrice ? VV.formatPrice(it) : fmtEur(it.price)), (it) => +it.price, "min"],
        ["€/m²", (it) => (it.area ? `${fmtInt(Math.round(it.price / it.area))} €` : "—"), (it) => (it.area ? it.price / it.area : null), "min"],
        ["Superficie", (it) => (it.area ? `${fmtInt(it.area)} m²` : "—"), (it) => +it.area || null, "max"],
        ["Habitaciones", (it) => esc(String(it.rooms || "—")), (it) => +it.rooms || null, "max"],
        ["Baños", (it) => esc(String(it.baths || "—")), (it) => +it.baths || null, "max"],
        ["Tipo", (it) => esc(it.type || "—")],
        ["Zona", (it) => esc(it.zone || it.city || "—")],
        ["Extras", (it) => esc((it.extras || []).join(", ") || "—")],
        ["Hipoteca al mes", (it) => (it.op === "alquilar" ? "—" : mortgage(+it.price) ? fmtEur(Math.round(mortgage(+it.price))) : "—"), (it) => (it.op === "alquilar" ? null : mortgage(+it.price)), "min"]
      ];
      const best = (fn, mode) => { const v = items.map(fn).filter((x) => Number.isFinite(x) && x > 0); if (v.length < 2) return null; return mode === "min" ? Math.min(...v) : Math.max(...v); };
      const box = U.openModal(`${U.head("⚖️ Comparar anuncios", `${items.length} anuncios lado a lado · ★ el mejor de cada fila`)}
        <div class="pro-body"><div class="lc-wrap"><table class="lc-table">
          <thead><tr><th></th>${items.map((it) => `<th>${it.photos?.[0] ? `<img src="${esc(typeof it.photos[0] === "string" ? it.photos[0] : it.photos[0].url || "")}" alt="">` : ""}<b>${esc(it.title || it.type)}</b>${it.demo ? `<small>Ejemplo</small>` : ""}<div class="lc-acts"><button type="button" class="pro-btn sm ghost" data-lc-see="${esc(it.id)}">Ver</button><button type="button" class="pro-btn sm ghost" data-lc-rm="${esc(it.id)}">Quitar</button></div></th>`).join("")}</tr></thead>
          <tbody>${rows.map(([lbl, cell, val, mode]) => { const b = val ? best(val, mode) : null; return `<tr><td>${esc(lbl)}</td>${items.map((it) => `<td class="${b != null && val(it) === b ? "best" : ""}">${cell(it)}${b != null && val(it) === b ? " ★" : ""}</td>`).join("")}</tr>`; }).join("")}
            ${["Precio frente a la zona", "Catastro (año)", "Riesgos", "IBI estimado"].map((l, i) => `<tr><td>${l}</td>${items.map((it) => `<td data-lc-a="${i}" data-id="${esc(it.id)}" class="lc-load">…</td>`).join("")}</tr>`).join("")}
          </tbody></table></div>
          <div class="pro-muted" style="margin-top:8px">Hipoteca con la entrada, el plazo y el interés de tu calculadora. Precio frente a la zona, Catastro, riesgos e IBI con datos públicos: orientativo.</div></div>`, { wide: true });
      $$("[data-lc-see]", box).forEach((b) => b.addEventListener("click", () => { U.closeModal(); VV.openListing(b.dataset.lcSee); }));
      $$("[data-lc-rm]", box).forEach((b) => b.addEventListener("click", () => { LS.set(CKEY, cmpIds().filter((x) => x !== b.dataset.lcRm)); paintBar(); U.closeModal(); if (cmpIds().length >= 2) openCompare(); }));
      const set = (id, i, html, cls = "") => { const td = box.querySelector(`[data-lc-a="${i}"][data-id="${CSS.escape(id)}"]`); if (td) { td.innerHTML = html; td.className = cls; } };
      const LBL = { low: ["Por debajo", "ok"], fair: ["En precio", "ok"], high: ["Algo caro", "warn"], veryhigh: ["Caro", "bad"] };
      items.forEach((it) => {
        VV.analyzeListing(it, (k, v) => {
          if (k === "price") set(it.id, 0, v?.ok ? `${LBL[v.level][0]} <small>(${v.diff > 0 ? "+" : ""}${Math.round(v.diff * 100)} %)</small>` : "—", v?.ok ? `lv-${LBL[v.level][1]}` : "");
          if (k === "catastro") { const u = v?.unit; const yrs = (v?.cat?.units || []).map((x) => +x.ant).filter((x) => x > 1500); set(it.id, 1, v?.ok ? esc(String(u?.ant || (yrs.length ? Math.min(...yrs) : "—"))) : "No disponible"); }
          if (k === "risks") { const bad = (v || []).filter((x) => x.level === "bad"), warn = (v || []).filter((x) => x.level === "warn"); set(it.id, 2, bad.length ? `🔴 ${esc(bad.map((x) => x.label).join(", "))}` : warn.length ? `🟡 ${esc(warn.map((x) => x.label).join(", "))}` : (v || []).length ? "🟢 Sin avisos" : "—"); }
          if (k === "costs") set(it.id, 3, v?.ibi?.ibi ? `≈ ${esc(fmtEur(Math.round(v.ibi.ibi / 10) * 10))}/año` : "—");
        }).catch(() => [0, 1, 2, 3].forEach((i) => set(it.id, i, "—")));
      });
      window.VVTrack?.("comparar_anuncios", String(items.length));
    }

    // =====================================================================
    // Botones en cada anuncio
    // =====================================================================
    document.addEventListener("vv:listing", (ev) => {
      const { item, box, isOwner } = ev.detail || {};
      if (!item || !box) return;
      const fav = box.querySelector("#btnDetailFav");
      const host = fav?.parentElement || box.querySelector(".an-card")?.previousElementSibling || box;
      const wrap = document.createElement("div");
      wrap.className = "lc-btns";
      wrap.innerHTML = `${isOwner || item.op !== "comprar" && item.op !== "alquilar" ? "" : `<button type="button" class="lc-watch">🔔 Avisar si baja</button>`}<button type="button" class="lc-cmp">⚖️ Comparar</button>`;
      if (fav) {
        // Favorito, avisar y comparar en una sola fila, debajo del precio
        wrap.classList.add("lc-row");
        fav.parentElement.appendChild(wrap);
        wrap.prepend(fav);
      } else host.insertAdjacentElement("afterbegin", wrap);
      const w = $(".lc-watch", wrap), c = $(".lc-cmp", wrap);
      if (w) { paintWatch(item, w); w.addEventListener("click", () => toggleWatch(item, w)); }
      paintCmp(item, c);
      c.addEventListener("click", () => toggleCmp(item, c));
    });

    loadRemote().then(checkLocalDrops);
    document.addEventListener("vv:auth", () => loadRemote());
    setTimeout(checkLocalDrops, 4000);
    paintBar();
    window.VVCompare = { openCompare, toggleCmp, toggleWatch, watching, loadRemote };
  };
  if (window.VV) start(); else document.addEventListener("vv:ready", start, { once: true });
})();
