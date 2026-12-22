// Viviendia · Calidad y confianza
// - Revisión antes de publicar (precio por m² absurdo, mismo inmueble ya publicado, precio muy alejado de la zona)
// - Verificación de anunciantes: solicitud, insignia «verificado» en los anuncios y panel del revisor
// - Moderación: anuncios marcados por la base de datos (posible duplicado, fotos repetidas)
// - Modo sin conexión: guarda anuncios y datos para consultarlos sin cobertura (visitas, sótanos, zonas rurales)
(function () {
  "use strict";
  const ready = (fn) => (window.VV ? fn() : document.addEventListener("vv:ready", fn, { once: true }));
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  ready(() => {
    const VV = window.VV;
    const { esc, fmtInt, showToast } = VV;
    const ui = () => window.VVPro?._ui;
    const distM = (a, b) => {
      const R = 6371000, r = Math.PI / 180;
      const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(h));
    };
    const call = (p) => Promise.resolve(p).catch((e) => ({ data: null, error: e }));

    // ------------------------------------------------------------------ revisión antes de publicar
    // Devuelve true si se puede publicar. Las mismas reglas duras están en la base de datos (schema_pro.sql §19).
    async function precheck(d) {
      const pm2 = d.area > 0 ? d.price / d.area : 0;
      if (d.op === "comprar" && d.type !== "Terreno" && (pm2 < 100 || pm2 > 40000)) {
        showToast(`El precio por m² (${fmtInt(Math.round(pm2))} €/m²) no es razonable. Revisa el precio y la superficie.`);
        return false;
      }
      if (d.op === "alquilar" && (pm2 < 1 || pm2 > 200)) {
        showToast(`El alquiler por m² (${String(pm2.toFixed(1)).replace(".", ",")} €/m²/mes) no es razonable. ¿Has escrito el precio de venta?`);
        return false;
      }
      const mine = (VV.getAllListings() || []).filter((it) => !it.demo && it.op === d.op && (VV.sb ? VV.user && it.ownerId === VV.user.id : String(it.id).startsWith("viv-custom")));
      const dup = mine.find((it) => distM(it, d) < 150 && Math.abs((+it.area || 0) - d.area) <= Math.max(2, d.area * 0.03));
      if (dup) {
        if (VV.sb) { showToast(`Ya tienes publicado este inmueble («${dup.title}»). Edítalo en lugar de duplicarlo.`); return false; }
        if (!confirm(`Ya publicaste un anuncio muy parecido: «${dup.title}». ¿Publicar otro igualmente?`)) return false;
      }
      const pc = await VV.listingPriceCheck({ ...d, id: "__nuevo__" }).catch(() => null);
      if (pc?.ok && (pc.diff >= 0.6 || pc.diff <= -0.45)) {
        const pct = Math.round(Math.abs(pc.diff) * 100);
        const msg = `El precio por m² (${fmtInt(Math.round(pc.ask))} €${pc.rent ? "/mes" : ""}) es un ${pct} % ${pc.diff > 0 ? "más alto" : "más bajo"} que la referencia de la zona (${pc.ref.src}).\n\nLos anuncios con precios muy alejados reciben menos contactos y se revisan antes de destacarse. ¿Publicar igualmente?`;
        if (!confirm(msg)) return false;
      }
      return true;
    }

    // ------------------------------------------------------------------ insignias de verificado
    const badgeCache = new Map();
    async function badgeOf(userId) {
      if (!VV.sb || !userId) return null;
      if (badgeCache.has(userId)) return badgeCache.get(userId);
      const p = call(VV.sb.rpc("verified_badges", { p_users: [userId] })).then(({ data }) => (data && data[0] ? data[0].kind : null));
      badgeCache.set(userId, p);
      return p;
    }
    document.addEventListener("vv:listing", async (ev) => {
      const { item, box } = ev.detail || {};
      if (!item || !box || item.demo) return;
      const kind = await badgeOf(item.ownerId);
      if (!kind || !box.isConnected || $(".vf-badge", box)) return;
      const anchor = $("#btnContactAdvertiser", box)?.parentElement;
      if (!anchor) return;
      const el = document.createElement("div");
      el.className = "vf-badge";
      el.innerHTML = `✓ ${kind === "agente" ? "Agente inmobiliario verificado" : "Propietario verificado"} <small>por Viviendia</small>`;
      anchor.parentElement.insertBefore(el, anchor);
    });

    // ------------------------------------------------------------------ solicitud de verificación
    async function openVerify() {
      const U = ui();
      if (!U) return;
      if (!VV.sb) { showToast("La verificación necesita Supabase configurado"); return; }
      if (!VV.user) { VV.openLogin(); return; }
      const { data: cur, error } = await call(VV.sb.from("verifications").select("kind, license, agency, note, status").maybeSingle());
      if (error && /verifications|schema cache|does not exist/i.test(error.message || "")) {
        U.openModal(`${U.head("✓ Verificar mi cuenta", "")}<div class="pro-body"><div class="pro-note">Falta activarlo en Supabase: ejecuta <code>supabase/schema_pro.sql</code>.</div></div>`);
        return;
      }
      const st = cur?.status;
      const box = U.openModal(`${U.head("✓ Verificar mi cuenta", "Insignia de confianza en tus anuncios")}
        <div class="pro-body"><div class="pro-card">
          ${st === "verificado" ? `<div class="vf-state ok">✓ Tu cuenta está verificada como ${cur.kind === "agente" ? "agente inmobiliario" : "propietario"}.</div>`
            : st === "pendiente" ? `<div class="vf-state">⏳ Solicitud enviada. El equipo de Viviendia la revisará en unos días.</div>`
            : st === "rechazado" ? `<div class="vf-state bad">No hemos podido verificar tu solicitud. Revisa los datos y vuelve a enviarla.</div>` : ""}
          <div class="pro-muted" style="margin:6px 0 10px;">Los compradores ven «✓ verificado» en tus anuncios. Comprobamos tu número de colegiado o de registro de agentes (API, COAPI o registro autonómico) o, si eres propietario, que el inmueble es tuyo (te pediremos la nota simple por email).</div>
          <div class="pro-grid2">
            <label class="pro-field">Soy<select id="vfKind"><option value="agente">Agente inmobiliario</option><option value="propietario">Propietario particular</option></select></label>
            <label class="pro-field">Nº de colegiado o registro<input id="vfLic" maxlength="60" placeholder="Ej.: API 1234, AICAT 5678" /></label>
            <label class="pro-field" style="grid-column:1/-1;">Agencia<input id="vfAgency" maxlength="120" /></label>
            <label class="pro-field" style="grid-column:1/-1;">Comentario (opcional)<textarea id="vfNote" rows="2" maxlength="500"></textarea></label>
          </div>
          <div class="of-item-actions"><button type="button" class="pro-btn primary" id="vfSend">${st ? "Actualizar solicitud" : "Enviar solicitud"}</button></div>
          <div class="pro-muted" style="margin-top:6px;">Al cambiar los datos, la insignia vuelve a revisarse. No publicamos tu número de colegiado.</div>
        </div></div>`);
      if (cur) { $("#vfKind", box).value = cur.kind; $("#vfLic", box).value = cur.license || ""; $("#vfAgency", box).value = cur.agency || ""; $("#vfNote", box).value = cur.note || ""; }
      const sync = () => { $("#vfLic", box).closest("label").style.display = $("#vfKind", box).value === "agente" ? "" : "none"; };
      $("#vfKind", box).addEventListener("change", sync); sync();
      $("#vfSend", box).addEventListener("click", async () => {
        const row = { kind: $("#vfKind", box).value, license: $("#vfLic", box).value.trim(), agency: $("#vfAgency", box).value.trim(), note: $("#vfNote", box).value.trim() };
        if (row.kind === "agente" && row.license.length < 3) { showToast("Indica tu número de colegiado o de registro"); return; }
        const r = cur ? await call(VV.sb.from("verifications").update(row).eq("user_id", VV.user.id)) : await call(VV.sb.from("verifications").insert(row));
        if (r.error) { showToast(r.error.message || "No se pudo enviar"); return; }
        badgeCache.delete(VV.user.id);
        showToast("Solicitud enviada");
        U.closeModal(box);
      });
    }

    // ------------------------------------------------------------------ panel del revisor
    const FLAG_TXT = { posible_duplicado: "Posible duplicado de otro anunciante", fotos_repetidas: "Fotos usadas en otro anuncio", oculto_por_moderacion: "Oculto" };
    async function openModeration() {
      const U = ui();
      if (!U || !VV.sb || !VV.user) { showToast("Inicia sesión con una cuenta revisora"); return; }
      const { data: isAdmin } = await call(VV.sb.rpc("is_vv_admin"));
      if (!isAdmin) { showToast("Tu cuenta no es revisora"); return; }
      const box = U.openModal(`${U.head("🛡️ Moderación", "Verificaciones pendientes y anuncios marcados")}<div class="pro-body" id="mdBody"><div class="of-empty">Cargando…</div></div>`, { wide: true });
      const paint = async () => {
        const [v, f] = await Promise.all([
          call(VV.sb.from("verifications").select("user_id, kind, license, agency, note, status, created_at").eq("status", "pendiente").order("created_at")),
          call(VV.sb.rpc("flagged_listings"))
        ]);
        const vs = v.data || [], fs = (f.data || []).filter((l) => l.status === "published");
        $("#mdBody", box).innerHTML = `
          <h4 class="md-h">Verificaciones pendientes (${vs.length})</h4>
          ${vs.length ? vs.map((r) => `<div class="of-item"><div class="of-item-title">${r.kind === "agente" ? "🧑‍💼 Agente" : "🏠 Propietario"} · ${esc(r.agency || "sin agencia")}</div>
              <div class="of-item-meta">${r.license ? `Registro: <b>${esc(r.license)}</b> · ` : ""}${esc(new Date(r.created_at).toLocaleDateString("es-ES"))}${r.note ? ` · «${esc(r.note)}»` : ""}</div>
              <div class="of-item-actions"><button type="button" class="pro-btn sm primary" data-vok="${esc(r.user_id)}">✓ Verificar</button><button type="button" class="pro-btn sm ghost" data-vno="${esc(r.user_id)}">Rechazar</button></div></div>`).join("") : `<div class="of-empty">No hay solicitudes pendientes.</div>`}
          <h4 class="md-h">Anuncios marcados (${fs.length})</h4>
          ${fs.length ? fs.map((l) => `<div class="of-item"><div class="of-item-title">${esc(l.title)}</div>
              <div class="of-item-meta">${esc(l.city || "")} · ${esc(fmtInt(Math.round(l.price)))} € · ${esc(fmtInt(Math.round(l.area)))} m² · ${(l.flags || []).map((x) => `<span class="md-flag">${esc(FLAG_TXT[x] || x)}</span>`).join(" ")}</div>
              <div class="of-item-actions"><button type="button" class="pro-btn sm ghost" data-lview="${esc(l.id)}">Ver</button><button type="button" class="pro-btn sm" data-lok="${esc(l.id)}">Es correcto</button><button type="button" class="pro-btn sm ghost" data-lhide="${esc(l.id)}">Ocultar</button></div></div>`).join("") : `<div class="of-empty">No hay anuncios marcados.</div>`}
          <div class="pro-muted" style="margin-top:8px;">La base de datos marca solos los anuncios del mismo inmueble publicados por otra cuenta y los que reutilizan fotos de otro anuncio. Los precios imposibles y los duplicados de un mismo usuario ni siquiera llegan a publicarse.</div>`;
        const setV = async (id, status) => { const r = await call(VV.sb.from("verifications").update({ status }).eq("user_id", id)); if (r.error) showToast(r.error.message); badgeCache.delete(id); paint(); };
        $$("[data-vok]", box).forEach((b) => b.addEventListener("click", () => setV(b.dataset.vok, "verificado")));
        $$("[data-vno]", box).forEach((b) => b.addEventListener("click", () => setV(b.dataset.vno, "rechazado")));
        const mod = async (id, action) => { const r = await call(VV.sb.rpc("moderate_listing", { p_listing: id, p_action: action })); if (r.error) showToast(r.error.message); paint(); };
        $$("[data-lok]", box).forEach((b) => b.addEventListener("click", () => mod(b.dataset.lok, "ok")));
        $$("[data-lhide]", box).forEach((b) => b.addEventListener("click", () => { if (confirm("El anuncio dejará de verse en el portal. ¿Ocultarlo?")) mod(b.dataset.lhide, "hide"); }));
        $$("[data-lview]", box).forEach((b) => b.addEventListener("click", () => { U.closeModal(box); VV.openListing(b.dataset.lview); }));
      };
      paint();
    }

    // ------------------------------------------------------------------ modo sin conexión
    const OFFLINE_FILES = ["precios.json", "precios_mapa.json", "precios_hist.json", "alquiler.json", "renta.json", "ibi.json", "radon_cte.json", "playas.json"];
    const OFF_KEY = "viviendia_offline_v1";
    async function prepareOffline(btn) {
      if (!("caches" in window)) { showToast("Tu navegador no permite guardar datos sin conexión"); return; }
      const label = btn?.textContent;
      const set = (t) => { if (btn) btn.textContent = t; };
      try {
        const cache = await caches.open("viviendia-offline-v1");
        let i = 0;
        for (const f of OFFLINE_FILES) { set(`Guardando datos… ${++i}/${OFFLINE_FILES.length}`); await cache.add(`${VV.DATA_BASE}${f}`).catch(() => {}); }
        // Fotos de los anuncios de tu cartera y de tus favoritos (las de Supabase Storage)
        const favs = JSON.parse(localStorage.getItem("viviendia_fav_ids_v1") || "[]");
        const items = (VV.getAllListings() || []).filter((it) => favs.includes(it.id) || (VV.user && it.ownerId === VV.user.id));
        const photos = items.flatMap((it) => (it.photos || []).slice(0, 4)).map((p) => (typeof p === "string" ? p : p?.url)).filter((u) => /^(https:\/\/|img\/anuncios\/)/.test(u || ""));
        let j = 0;
        for (const u of photos.slice(0, 120)) { set(`Guardando fotos… ${++j}/${Math.min(photos.length, 120)}`); await cache.add(new Request(u, { mode: "no-cors" })).catch(() => {}); }
        localStorage.setItem(OFF_KEY, JSON.stringify({ at: new Date().toISOString(), files: OFFLINE_FILES.length, photos: j, listings: (VV.getAllListings() || []).length }));
        showToast(`Listo: datos de precios, ${fmtInt((VV.getAllListings() || []).length)} anuncios y ${j} fotos guardados para usar sin conexión`);
      } finally { set(label); paintOfflineRow(); }
    }
    function paintOfflineRow() {
      const t = $("#setOfflineTxt");
      if (!t) return;
      const o = JSON.parse(localStorage.getItem(OFF_KEY) || "null");
      t.textContent = o ? `Guardado el ${new Date(o.at).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}: precios y mapas de la zona, ${fmtInt(o.listings)} anuncios y ${o.photos} fotos. Tu cartera y tu agenda ya se guardan en el móvil.` : "Guarda precios, anuncios, tu cartera y las fotos de tus favoritos para consultarlos en visitas sin cobertura.";
    }
    // Aviso de conexión
    const bar = document.createElement("div");
    bar.className = "off-bar";
    bar.hidden = true;
    document.body.appendChild(bar);
    const net = () => {
      if (navigator.onLine) { if (!bar.hidden) { bar.textContent = "✓ Conexión recuperada"; setTimeout(() => { bar.hidden = true; }, 2500); } return; }
      const o = JSON.parse(localStorage.getItem(OFF_KEY) || "null");
      bar.textContent = `📴 Sin conexión · ${o ? "usas los datos guardados" : "se muestran los últimos datos que se cargaron"}. El Catastro y los mapas no están disponibles.`;
      bar.hidden = false;
    };
    window.addEventListener("online", net); window.addEventListener("offline", net); net();

    // ------------------------------------------------------------------ filas en Ajustes
    function injectSettings() {
      const modal = $("#settingsModal");
      if (!modal || $("#setVerify", modal)) return;
      const last = $$(".set-row", modal).pop();
      if (!last) return;
      const rows = document.createElement("div");
      rows.innerHTML = `
        <div class="set-row"><b>Verificar mi cuenta</b><small>Insignia «✓ verificado» en tus anuncios para agentes y propietarios.</small><button type="button" class="set-link" id="setVerify">Solicitar verificación</button></div>
        <div class="set-row"><b>Usar sin conexión</b><small id="setOfflineTxt"></small><button type="button" class="set-link" id="setOffline">Guardar para usar sin conexión</button></div>
        <div class="set-row" id="setModRow" hidden><b>Moderación</b><small>Solo para el equipo de Viviendia.</small><button type="button" class="set-link" id="setModerate">Abrir panel</button></div>`;
      [...rows.children].forEach((r) => last.parentElement.insertBefore(r, last));
      $("#setVerify", modal).addEventListener("click", openVerify);
      $("#setOffline", modal).addEventListener("click", (e) => prepareOffline(e.currentTarget));
      $("#setModerate", modal).addEventListener("click", openModeration);
      paintOfflineRow();
      refreshAdmin();
    }
    async function refreshAdmin() {
      const row = $("#setModRow");
      if (!row) return;
      if (!VV.sb || !VV.user) { row.hidden = true; return; }
      const { data } = await call(VV.sb.rpc("is_vv_admin"));
      row.hidden = !data;
    }
    injectSettings();
    document.addEventListener("vv:auth", refreshAdmin);

    window.VVQuality = { precheck, openVerify, openModeration, prepareOffline, badgeOf };
  });
})();

// Foto de reserva: si una foto de anuncio no carga (enlace roto, sin conexión), se muestra un dibujo neutro
(function () {
  const FB = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#e2e8f0"/><g fill="none" stroke="#94a3b8" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"><path d="M50 62 80 38l30 24"/><path d="M58 56v30h16V72h12v14h16V56"/></g><text x="80" y="108" text-anchor="middle" font-family="Arial" font-size="10" fill="#64748b">Foto no disponible</text></svg>');
  const fix = (img) => { if (img.dataset.fb) return; img.dataset.fb = "1"; img.classList.add("img-fb"); img.src = FB; };
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG" && t.getAttribute("src") && !t.classList.contains("leaflet-tile") && !t.closest(".leaflet-pane")) fix(t);
  }, true);
  // Anuncios sin fotos: la tarjeta lleva <img alt=""> sin src
  const empty = () => document.querySelectorAll('img[alt=""]:not([src])').forEach((img) => { if (img.closest(".pr-card, .lc-cell, .ad-carousel, .listing-card")) fix(img); });
  new MutationObserver(empty).observe(document.documentElement, { childList: true, subtree: true });
})();
