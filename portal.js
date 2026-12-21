/* Viviendia · Portal para compradores
   - Filtros avanzados (precio, m², habitaciones, baños, extras) y zona dibujada en el mapa
   - Búsquedas guardadas con anuncios nuevos y aviso por email (función buyer-alerts)
   - Mensajes entre comprador y anunciante
   - Calculadora de hipoteca dentro de cada anuncio */
(function () {
  "use strict";
  const start = () => {
    const VV = window.VV;
    if (!VV || !VV.portalState) return;
    // pro.js puede terminar de cargarse después: se busca cada vez
    const ui = () => window.VVPro?._ui;
    const { esc, fmtInt, fmtEur, showToast } = VV;
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const PS = VV.portalState;
    const map = VV.map;
    const num = (v) => { const n = parseFloat(String(v ?? "").replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
    const LS = {
      get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (_) { return d; } },
      set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
    };
    const track = (n, d) => { try { window.VVTrack?.(n, d); } catch (_) {} };

    // =====================================================================
    // 1. FILTROS AVANZADOS
    // =====================================================================
    const adv = $("#prAdv");
    const btnF = $("#btnPrFilters");
    const syncForm = () => {
      const f = PS.f;
      $("#prPmin").value = f.pmin ? fmtInt(f.pmin) : "";
      $("#prPmax").value = f.pmax ? fmtInt(f.pmax) : "";
      $("#prAmin").value = f.amin ? fmtInt(f.amin) : "";
      $$("[data-seg]", adv).forEach((seg) => $$("button", seg).forEach((b) => b.classList.toggle("active", +b.dataset.v === (+f[seg.dataset.seg] || 0))));
      $$("#prExtras [data-ex]").forEach((c) => c.classList.toggle("active", (f.extras || []).includes(c.dataset.ex)));
      $("#prTypeM").value = PS.type || "all";
      $("#prSortM").value = $("#prSort")?.value || "recent";
    };
    const readForm = () => {
      PS.f.pmin = num($("#prPmin").value);
      PS.f.pmax = num($("#prPmax").value);
      PS.f.amin = num($("#prAmin").value);
      if (PS.f.pmin && PS.f.pmax && PS.f.pmin > PS.f.pmax) [PS.f.pmin, PS.f.pmax] = [PS.f.pmax, PS.f.pmin];
    };
    const toggleAdv = (open) => {
      adv.hidden = !open;
      btnF.setAttribute("aria-expanded", String(open));
      btnF.classList.toggle("active", open);
      if (open) syncForm();
    };
    btnF?.addEventListener("click", () => toggleAdv(adv.hidden));
    $$("[data-seg]", adv).forEach((seg) => seg.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      PS.f[seg.dataset.seg] = +b.dataset.v || 0;
      $$("button", seg).forEach((x) => x.classList.toggle("active", x === b));
      VV.renderPins();
    }));
    $("#prExtras")?.addEventListener("click", (e) => {
      const c = e.target.closest("[data-ex]"); if (!c) return;
      const set = new Set(PS.f.extras || []);
      set.has(c.dataset.ex) ? set.delete(c.dataset.ex) : set.add(c.dataset.ex);
      PS.f.extras = [...set];
      c.classList.toggle("active", set.has(c.dataset.ex));
      VV.renderPins();
    });
    ["#prPmin", "#prPmax", "#prAmin"].forEach((id) => $(id)?.addEventListener("change", () => { readForm(); VV.renderPins(); }));
    $("#prTypeM")?.addEventListener("change", (e) => { const t = $("#prType"); if (t) { t.value = e.target.value; t.dispatchEvent(new Event("change")); } else { PS.type = e.target.value; VV.renderPins(); } });
    $("#prSortM")?.addEventListener("change", (e) => { const t = $("#prSort"); if (t) { t.value = e.target.value; t.dispatchEvent(new Event("change")); } });
    adv?.addEventListener("submit", (e) => {
      e.preventDefault(); readForm(); VV.renderPins(); toggleAdv(false);
      track("filtros", String([PS.f.pmin, PS.f.pmax, PS.f.amin, PS.f.rooms, PS.f.baths].filter(Boolean).length + (PS.f.extras?.length || 0)));
    });
    $("#btnPrClear")?.addEventListener("click", () => {
      PS.f = { pmin: null, pmax: null, amin: null, rooms: 0, baths: 0, extras: [] };
      syncForm(); VV.renderPins();
    });

    // =====================================================================
    // 2. DIBUJAR ZONA EN EL MAPA
    // =====================================================================
    let zoneLayer = null;
    const btnDraw = $("#btnPrDraw");
    const zoneStyle = { color: "#15803d", weight: 3, fillColor: "#22c55e", fillOpacity: 0.12, dashArray: "6 6", interactive: false };
    const syncDrawBtn = () => { if (btnDraw) { btnDraw.textContent = PS.poly ? "✕ Quitar zona" : "✏️ Dibujar zona"; btnDraw.classList.toggle("active", !!PS.poly); } };
    function setZone(poly, { fit = true } = {}) {
      if (zoneLayer) { map.removeLayer(zoneLayer); zoneLayer = null; }
      PS.poly = poly && poly.length > 2 ? poly : null;
      if (PS.poly) {
        zoneLayer = L.polygon(PS.poly, zoneStyle).addTo(map);
        if (fit) map.fitBounds(zoneLayer.getBounds(), { padding: [30, 30], maxZoom: 16 });
      }
      syncDrawBtn();
      VV.renderPins();
    }
    // Simplificación sencilla: quita puntos casi alineados o demasiado próximos (en píxeles)
    function simplify(pts, tol = 3) {
      if (pts.length < 4) return pts;
      const out = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) {
        const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
        const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
        const base = Math.hypot(c.x - a.x, c.y - a.y) || 1;
        if (area2 / base > tol) out.push(b);
      }
      out.push(pts[pts.length - 1]);
      return out;
    }
    function startDraw() {
      VV.showSearch();
      const cont = map.getContainer();
      const r = cont.getBoundingClientRect();
      const ov = document.createElement("div");
      ov.className = "draw-overlay";
      Object.assign(ov.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      ov.innerHTML = `<div class="draw-hint">✏️ Dibuja con el dedo o el ratón el contorno de la zona donde buscas <button type="button">Cancelar</button></div><svg><polyline /></svg>`;
      document.body.appendChild(ov);
      document.body.classList.add("drawing-zone");
      const line = $("polyline", ov);
      let pts = [], down = false;
      const finish = (cancel) => {
        ov.remove(); document.body.classList.remove("drawing-zone");
        document.removeEventListener("keydown", onKey);
        if (cancel) return;
        const simple = simplify(pts).slice(0, 150);
        if (simple.length < 3) { showToast("Dibuja una zona algo más grande"); return; }
        const ll = simple.map((p) => { const x = map.containerPointToLatLng([p.x, p.y]); return [Math.round(x.lat * 1e5) / 1e5, Math.round(x.lng * 1e5) / 1e5]; });
        setZone(ll);
        track("zona_dibujada");
        showToast("Zona lista: se muestran solo los anuncios de dentro");
      };
      const onKey = (e) => { if (e.key === "Escape") finish(true); };
      document.addEventListener("keydown", onKey);
      $(".draw-hint button", ov).addEventListener("click", (e) => { e.stopPropagation(); finish(true); });
      const pos = (e) => { const b = ov.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
      ov.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".draw-hint")) return;
        e.preventDefault(); ov.setPointerCapture(e.pointerId); down = true; pts = [pos(e)];
      });
      ov.addEventListener("pointermove", (e) => {
        if (!down) return;
        const p = pos(e), l = pts[pts.length - 1];
        if (Math.hypot(p.x - l.x, p.y - l.y) < 4) return;
        pts.push(p);
        line.setAttribute("points", pts.map((q) => `${q.x},${q.y}`).join(" "));
      });
      const up = () => { if (!down) return; down = false; finish(false); };
      ov.addEventListener("pointerup", up);
      ov.addEventListener("pointercancel", up);
    }
    btnDraw?.addEventListener("click", () => (PS.poly ? setZone(null) : startDraw()));

    // =====================================================================
    // 3. BÚSQUEDAS GUARDADAS
    // =====================================================================
    const LOCAL_KEY = "viviendia_saved_searches_v1";
    let saved = [];
    let remoteOK = true;
    const useRemote = () => Boolean(VV.sb && VV.user && remoteOK);
    const currentQuery = () => ({ op: PS.op, type: PS.type || "all", f: JSON.parse(JSON.stringify(PS.f)), poly: PS.poly ? PS.poly.slice() : null,
      bbox: (() => { const b = PS.poly ? L.polygon(PS.poly).getBounds() : map.getBounds(); return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map((x) => Math.round(x * 1e5) / 1e5); })(),
      query: PS.query || "" });
    // Una búsqueda guardada sin zona dibujada se limita al rectángulo del mapa en el momento de guardarla
    const matchesSaved = (it, s) => VV.listingMatchesSearch(it, { op: s.op, type: s.type, f: s.filters || {}, poly: s.polygon }) &&
      (s.polygon?.length > 2 || !s.bbox || (it.lat >= s.bbox[0] && it.lat <= s.bbox[2] && it.lng >= s.bbox[1] && it.lng <= s.bbox[3]));
    const realListings = () => (VV.getAllListings() || []).filter((it) => !it.demo);
    const newFor = (s) => realListings().filter((it) => matchesSaved(it, s) && !(s.seen_ids || []).includes(it.id));
    function describe(s) {
      const f = s.filters || {};
      const bits = [s.op === "alquilar" ? "Alquiler" : "Compra", s.type && s.type !== "all" ? s.type : "",
        f.pmin || f.pmax ? `${f.pmin ? fmtEur(f.pmin) : "0"} – ${f.pmax ? fmtEur(f.pmax) : "sin máximo"}` : "",
        f.amin ? `desde ${fmtInt(f.amin)} m²` : "", f.rooms ? `${f.rooms}+ hab.` : "", f.baths ? `${f.baths}+ baños` : "", ...(f.extras || []),
        s.polygon?.length > 2 ? "zona dibujada" : ""];
      return bits.filter(Boolean).join(" · ");
    }
    async function loadSaved() {
      if (useRemote()) {
        const { data, error } = await VV.sb.from("saved_searches").select("*").order("created_at", { ascending: false });
        if (!error) { saved = data || []; return saved; }
        if (/saved_searches|schema cache|does not exist/i.test(error.message || "")) remoteOK = false;
      }
      saved = LS.get(LOCAL_KEY, []);
      return saved;
    }
    async function persist(s) {
      if (useRemote()) {
        const row = { name: s.name, op: s.op, type: s.type, filters: s.filters, polygon: s.polygon, bbox: s.bbox, alert_email: !!s.alert_email, seen_ids: s.seen_ids || [] };
        const q = s.id && !String(s.id).startsWith("loc-") ? VV.sb.from("saved_searches").update(row).eq("id", s.id).select().single() : VV.sb.from("saved_searches").insert(row).select().single();
        const { data, error } = await q;
        if (error) throw error;
        return data;
      }
      const list = LS.get(LOCAL_KEY, []);
      if (!s.id) s.id = `loc-${Date.now().toString(36)}`;
      const i = list.findIndex((x) => x.id === s.id);
      if (i >= 0) list[i] = s; else list.unshift(s);
      LS.set(LOCAL_KEY, list.slice(0, 30));
      return s;
    }
    async function removeSaved(s) {
      if (useRemote() && !String(s.id).startsWith("loc-")) { const { error } = await VV.sb.from("saved_searches").delete().eq("id", s.id); if (error) throw error; }
      else LS.set(LOCAL_KEY, LS.get(LOCAL_KEY, []).filter((x) => x.id !== s.id));
    }
    function applySaved(s) {
      PS.op = s.op || "comprar"; PS.type = s.type || "all";
      PS.f = { pmin: null, pmax: null, amin: null, rooms: 0, baths: 0, extras: [], ...(s.filters || {}) };
      const t = $("#prType"); if (t) t.value = PS.type;
      VV.showSearch();
      setZone(s.polygon, { fit: false });
      if (s.polygon?.length > 2) map.fitBounds(L.polygon(s.polygon).getBounds(), { padding: [30, 30], maxZoom: 16 });
      else if (s.bbox) map.fitBounds([[s.bbox[0], s.bbox[1]], [s.bbox[2], s.bbox[3]]]);
      VV.renderPins();
      // Al abrirla, sus anuncios nuevos pasan a vistos
      const ids = realListings().filter((it) => matchesSaved(it, s)).map((it) => it.id);
      s.seen_ids = [...new Set([...(s.seen_ids || []), ...ids])].slice(-500);
      persist(s).then(updateSavedBadge).catch(() => {});
    }
    async function updateSavedBadge() {
      const btn = $("#btnPrSave"); if (!btn) return;
      const n = saved.reduce((a, s) => a + newFor(s).length, 0);
      btn.querySelector(".pr-badge")?.remove();
      if (n) btn.insertAdjacentHTML("beforeend", ` <span class="pr-badge" title="Anuncios nuevos en tus búsquedas">${n > 9 ? "9+" : n}</span>`);
    }
    async function openSaved() {
      if (!ui()) return;
      await loadSaved();
      const q = currentQuery();
      const logged = Boolean(VV.sb && VV.user);
      const box = ui().openModal(`${ui().head("🔔 Búsquedas guardadas", "Guarda lo que buscas y te avisamos de los anuncios nuevos")}
        <div class="pro-body">
          <form class="pro-card" id="ssForm">
            <h3>Guardar la búsqueda actual</h3>
            <div class="pro-muted" style="margin-bottom:6px;">${esc(describe({ op: q.op, type: q.type, filters: q.f, polygon: q.poly }) || "Sin filtros")}${q.poly ? "" : " · en la zona que ves ahora en el mapa"}</div>
            <label class="pro-field">Nombre<input name="name" maxlength="80" required value="${esc(q.query || (q.poly ? "Mi zona" : "Mi búsqueda"))}" /></label>
            ${logged ? `<label class="pro-check"><input type="checkbox" name="alert" checked /> Avisarme por email cuando haya anuncios nuevos (a ${esc(VV.user.email || "tu correo")})</label>`
              : `<div class="pro-note">Se guardará en este navegador. <button type="button" class="pro-btn sm" data-ss-login>Inicia sesión</button> para recibir los anuncios nuevos por email.</div>`}
            <div class="of-item-actions"><button type="submit" class="pro-btn primary">🔔 Guardar</button></div>
          </form>
          <div class="pro-card" style="margin-top:10px;"><h3>Tus búsquedas</h3><div id="ssList"></div></div>
          <div class="pro-muted" style="font-size:.75rem;margin-top:8px;">Puedes dejar de recibir los avisos cuando quieras desde aquí o desde el enlace de cada email. Ver <a href="privacidad.html" target="_blank" rel="noopener">privacidad</a>.</div>
        </div>`);
      const renderList = () => {
        const el = $("#ssList", box);
        el.innerHTML = saved.length ? saved.map((s) => {
          const n = newFor(s).length;
          return `<div class="of-item" data-ss="${esc(s.id)}">
            <div class="of-item-top"><div><div class="of-item-title">${esc(s.name)}${n ? ` <span class="pr-badge">${n} ${n === 1 ? "nuevo" : "nuevos"}</span>` : ""}</div><div class="of-item-meta">${esc(describe(s))}</div></div></div>
            <div class="of-item-actions">
              <button type="button" class="pro-btn sm primary" data-ss-go>Ver anuncios</button>
              ${logged && !String(s.id).startsWith("loc-") ? `<label class="pro-check" style="margin:0;"><input type="checkbox" data-ss-alert ${s.alert_email ? "checked" : ""}/> Aviso por email</label>` : ""}
              <button type="button" class="pro-btn sm danger" data-ss-del aria-label="Borrar">🗑</button>
            </div></div>`;
        }).join("") : `<div class="of-empty">Aún no has guardado ninguna búsqueda.</div>`;
        $$("[data-ss]", el).forEach((row) => {
          const s = saved.find((x) => String(x.id) === row.dataset.ss);
          $("[data-ss-go]", row).addEventListener("click", () => { ui().closeModal(); applySaved(s); });
          $("[data-ss-alert]", row)?.addEventListener("change", async (e) => { s.alert_email = e.target.checked; try { await persist(s); showToast(s.alert_email ? "🔔 Aviso por email activado" : "Aviso por email desactivado"); } catch (err) { showToast(`No se pudo guardar: ${err.message}`); } });
          $("[data-ss-del]", row).addEventListener("click", async () => { if (!confirm("¿Borrar esta búsqueda guardada?")) return; try { await removeSaved(s); await loadSaved(); renderList(); updateSavedBadge(); } catch (err) { showToast(`No se pudo borrar: ${err.message}`); } });
        });
      };
      renderList();
      $("[data-ss-login]", box)?.addEventListener("click", () => { ui().closeModal(); VV.openLogin("Inicia sesión para recibir por email los anuncios nuevos de tus búsquedas."); });
      $("#ssForm", box).addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const s = { name: String(fd.get("name") || "").trim().slice(0, 80) || "Mi búsqueda", op: q.op, type: q.type, filters: q.f, polygon: q.poly, bbox: q.bbox, alert_email: fd.get("alert") === "on",
          seen_ids: realListings().filter((it) => VV.listingMatchesSearch(it, { op: q.op, type: q.type, f: q.f, poly: q.poly })).map((it) => it.id) };
        try { await persist(s); await loadSaved(); renderList(); updateSavedBadge(); showToast("🔔 Búsqueda guardada"); track("busqueda_guardada", s.alert_email ? "email" : "sin_email"); }
        catch (err) { showToast(`No se pudo guardar: ${err.message || err}`); }
      });
    }
    $("#btnPrSave")?.addEventListener("click", openSaved);

    // =====================================================================
    // 4. MENSAJES ENTRE COMPRADOR Y ANUNCIANTE
    // =====================================================================
    let msgOK = true;
    const msgBtn = $("#btnMessages");
    async function fetchMessages() {
      if (!VV.sb || !VV.user || !msgOK) return [];
      const { data, error } = await VV.sb.from("listing_messages").select("id, listing_id, buyer_id, owner_id, sender_id, body, created_at, read_at, listing_title, buyer_name").order("created_at", { ascending: true }).limit(1000);
      if (error) { if (/listing_messages|schema cache|does not exist/i.test(error.message || "")) msgOK = false; return []; }
      return data || [];
    }
    const threadsOf = (msgs) => {
      const m = new Map();
      msgs.forEach((x) => { const k = `${x.listing_id}|${x.buyer_id}`; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
      return [...m.values()].map((list) => ({ key: `${list[0].listing_id}|${list[0].buyer_id}`, listing_id: list[0].listing_id, buyer_id: list[0].buyer_id, owner_id: list[0].owner_id, list,
        title: list.find((x) => x.listing_title)?.listing_title || "Anuncio", buyerName: list.find((x) => x.buyer_name)?.buyer_name || "Interesado",
        last: list[list.length - 1], unread: list.filter((x) => x.sender_id !== VV.user.id && !x.read_at).length }))
        .sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
    };
    async function refreshMsgBadge() {
      if (!msgBtn) return;
      const logged = Boolean(VV.sb && VV.user);
      msgBtn.hidden = !logged || !msgOK;
      if (!logged) return;
      const msgs = await fetchMessages();
      msgBtn.hidden = !msgOK;
      const n = msgs.filter((x) => x.sender_id !== VV.user.id && !x.read_at).length;
      const b = $("#msgBadge"); if (b) { b.hidden = !n; b.textContent = n > 9 ? "9+" : String(n); }
    }
    async function sendMessage({ listing, buyerId, body }) {
      const { error } = await VV.sb.from("listing_messages").insert({ listing_id: listing, buyer_id: buyerId, body: body.slice(0, 2000),
        buyer_name: buyerId === VV.user.id ? (VV.user.user_metadata?.name || String(VV.user.email || "").split("@")[0]) : undefined });
      if (error) throw error;
    }
    function openContact(item) {
      if (!ui()) return;
      if (item.demo) { showToast("Es un anuncio de ejemplo: no tiene anunciante real"); return; }
      if (!VV.sb) { showToast("Los mensajes necesitan la conexión con el servidor"); return; }
      if (!VV.user) { VV.openLogin("Inicia sesión para escribir al anunciante. Te enviaremos un enlace de acceso a tu correo."); return; }
      if (item.ownerId === VV.user.id) { openInbox(); return; }
      const box = ui().openModal(`${ui().head("💬 Escribir al anunciante", esc(item.title || ""))}
        <div class="pro-body"><form class="pro-card" id="ctForm">
          <label class="pro-field">Tu mensaje<textarea name="body" rows="5" maxlength="2000" required>Hola, me interesa este inmueble (${esc(VV.formatPrice(item))}). ¿Podríamos concertar una visita? Gracias.</textarea></label>
          <label class="pro-field">Teléfono de contacto (opcional)<input name="phone" inputmode="tel" maxlength="30" /></label>
          <label class="pro-check"><input type="checkbox" name="consent" required /> Acepto que el anunciante vea mi mensaje, mi nombre y el teléfono que indique, para responderme sobre este inmueble.</label>
          <div class="of-item-actions"><button type="submit" class="pro-btn primary">Enviar</button></div>
          <div class="pro-muted">Las respuestas te llegarán a <strong>💬 Mensajes</strong>, arriba a la derecha. Nunca pidas ni envíes pagos por adelantado sin ver el inmueble.</div>
        </form></div>`);
      $("#ctForm", box).addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const phone = String(fd.get("phone") || "").trim();
        const body = `${String(fd.get("body") || "").trim()}${phone ? `\n\nTeléfono: ${phone}` : ""}`;
        const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
        try { await sendMessage({ listing: item.id, buyerId: VV.user.id, body }); track("mensaje_enviado"); showToast("💬 Mensaje enviado al anunciante"); ui().closeModal(); refreshMsgBadge(); }
        catch (err) { btn.disabled = false; showToast(msgOK ? `No se pudo enviar: ${err.message || err}` : "Los mensajes aún no están activados en el servidor"); }
      });
    }
    async function openInbox(focusKey) {
      if (!ui() || !VV.user) return;
      const box = ui().openModal(`${ui().head("💬 Mensajes", "Conversaciones sobre anuncios")}<div class="pro-body"><div class="msg-wrap"><div class="msg-threads" id="msgThreads"><div class="of-empty">Cargando…</div></div><div class="msg-chat" id="msgChat"></div></div></div>`, { wide: true });
      let threads = threadsOf(await fetchMessages());
      let current = focusKey || threads[0]?.key || null;
      const renderThreads = () => {
        $("#msgThreads", box).innerHTML = threads.length ? threads.map((t) => `<button type="button" class="msg-thread ${t.key === current ? "active" : ""}" data-k="${esc(t.key)}">
          <b>${esc(t.title)}</b><span>${esc(t.owner_id === VV.user.id ? `👤 ${t.buyerName}` : "Tú → anunciante")}</span><small>${esc(t.last.body.slice(0, 60))}</small>${t.unread ? `<em>${t.unread}</em>` : ""}</button>`).join("")
          : `<div class="of-empty">No tienes mensajes. Escribe a un anunciante desde cualquier anuncio con «💬 Contactar».</div>`;
        $$("[data-k]", box).forEach((b) => b.addEventListener("click", () => { current = b.dataset.k; renderThreads(); renderChat(); box.classList.add("msg-open"); }));
      };
      const renderChat = async () => {
        const el = $("#msgChat", box);
        const t = threads.find((x) => x.key === current);
        if (!t) { el.innerHTML = ""; return; }
        el.innerHTML = `<div class="msg-chat-head"><button type="button" class="pro-btn sm ghost msg-back">← Volver</button><b>${esc(t.title)}</b><button type="button" class="pro-btn sm ghost" data-open-ad>Ver anuncio</button></div>
          <div class="msg-list">${t.list.map((m) => `<div class="msg ${m.sender_id === VV.user.id ? "me" : ""}"><div>${esc(m.body)}</div><small>${esc(new Date(m.created_at).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" }))}${m.sender_id === VV.user.id && m.read_at ? " · leído" : ""}</small></div>`).join("")}</div>
          <form class="msg-form"><textarea name="body" rows="2" maxlength="2000" placeholder="Escribe tu respuesta…" required></textarea><button type="submit" class="pro-btn primary">Enviar</button></form>`;
        const list = $(".msg-list", el); list.scrollTop = list.scrollHeight;
        $(".msg-back", el).addEventListener("click", () => box.classList.remove("msg-open"));
        $("[data-open-ad]", el).addEventListener("click", () => { ui().closeModal(); VV.openListing(t.listing_id); });
        $(".msg-form", el).addEventListener("submit", async (e) => {
          e.preventDefault();
          const body = String(new FormData(e.target).get("body") || "").trim(); if (!body) return;
          try { await sendMessage({ listing: t.listing_id, buyerId: t.buyer_id, body }); threads = threadsOf(await fetchMessages()); renderThreads(); renderChat(); }
          catch (err) { showToast(`No se pudo enviar: ${err.message || err}`); }
        });
        // Marcar como leídos los recibidos
        const unread = t.list.filter((m) => m.sender_id !== VV.user.id && !m.read_at).map((m) => m.id);
        if (unread.length) { await VV.sb.from("listing_messages").update({ read_at: new Date().toISOString() }).in("id", unread); t.list.forEach((m) => { if (unread.includes(m.id)) m.read_at = new Date().toISOString(); }); t.unread = 0; renderThreads(); refreshMsgBadge(); }
      };
      renderThreads(); renderChat();
    }
    msgBtn?.addEventListener("click", () => openInbox());

    // =====================================================================
    // 6. ANÁLISIS VIVIENDIA DE CADA ANUNCIO: precio, Catastro y riesgos
    // =====================================================================
    const LVL = { ok: ["🟢", "Bien"], warn: ["🟡", "Revisar"], bad: ["🔴", "Atención"], na: ["⚪", "Sin dato"] };
    const PRICE_TXT = {
      low: ["🟢", "Por debajo de mercado", "Posible oportunidad: compara con otros pisos de la zona y pregunta el motivo."],
      fair: ["🔵", "En precio de mercado", ""],
      high: ["🟠", "Por encima de mercado", "Puede haber margen para negociar."],
      veryhigh: ["🔴", "Muy por encima de mercado", "Pide justificación del precio (reforma, vistas, extras…)."]
    };
    const pctS = (d) => `${d > 0 ? "+" : ""}${Math.round(d * 100)} %`;
    function priceHtml(r, item) {
      if (!r) return `<div class="an-row muted">Calculando…</div>`;
      if (!r.ok) return `<div class="an-row muted">${esc(r.reason || "Sin datos")}</div>`;
      const [ic, t, hint] = PRICE_TXT[r.level];
      const unit = r.rent ? " €/m² al mes" : " €/m²";
      const f = (v) => (r.rent ? v.toFixed(1).replace(".", ",") : fmtInt(Math.round(v)));
      return `<div class="an-price an-${r.level}"><b>${ic} ${esc(t)}</b><span>${esc(f(r.ask))}${unit} frente a ${esc(f(r.ref.v))}${unit} (${esc(pctS(r.diff))})</span></div>
        <div class="an-note">Referencia: ${esc(r.ref.src)}.${hint ? ` ${esc(hint)}` : ""}${r.comps < 3 && !r.rent ? " Los precios de oferta suelen estar algo por encima del valor tasado medio, por eso el margen es amplio." : ""}</div>`;
    }
    function catHtml(r) {
      if (!r) return `<div class="an-row muted">Consultando el Catastro…</div>`;
      if (!r.ok) return `<div class="an-row muted">${esc(r.reason || "Sin datos")}${r.error ? ` <button type="button" class="an-retry" data-an-retry>Reintentar</button>` : ""}</div>`;
      if (!r.findings.length) return `<div class="an-row muted">Parcela ${esc(r.rc14)}: el Catastro no da datos comparables.</div>`;
      return r.findings.map((f) => `<div class="an-row"><span class="an-ic">${LVL[f.level][0]}</span><div><b>${esc(f.text)}</b>${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</div></div>`).join("")
        + `<div class="an-note">Referencia catastral ${esc(r.rc)}. Datos públicos del Catastro: no incluyen titulares ni cargas (para eso, la nota simple).</div>`;
    }
    function riskHtml(rows) {
      if (!rows) return `<div class="an-row muted">Consultando servicios oficiales…</div>`;
      if (!rows.length) return `<div class="an-row muted">No disponible ahora mismo</div>`;
      return `<div class="an-risks">${rows.map((x) => `<div class="an-risk an-${x.level}"><span>${LVL[x.level][0]}</span><div><b>${esc(x.label)}</b><small>${esc(x.text)}</small></div></div>`).join("")}</div>`;
    }
    function costsHtml(c, risksDone) {
      if (c === undefined) return `<div class="an-row muted">${risksDone ? "Calculando…" : "Esperando al Catastro…"}</div>`;
      if (!c) return `<div class="an-row muted">No disponible para este punto</div>`;
      const i = c.ibi;
      let h = "";
      if (i?.ok && i.ibi) {
        const r10 = (v) => fmtEur(Math.round(v / 10) * 10);
        h += `<div class="an-row"><span class="an-ic">🧾</span><div><b>IBI ≈ ${esc(r10(i.ibi))} al año (${esc(r10(i.ibiLow))} – ${esc(r10(i.ibiHigh))}), unos ${esc(fmtEur(Math.round(i.ibi / 12)))} al mes</b><small>Tipo de ${esc(c.muniName || "el municipio")}: ${esc(String(i.tipo).replace(".", ","))} % (Hacienda, ${esc(String(i.year))}). Última revisión catastral: ${esc(String(i.rev || "—"))}. Valor catastral estimado ≈ ${esc(fmtEur(Math.round(i.vc / 1000) * 1000))}: el exacto está en el recibo del IBI, pídeselo al vendedor.</small></div></div>`;
      } else if (i?.ok) {
        h += `<div class="an-row"><span class="an-ic">🧾</span><div><b>Tipo del IBI: ${esc(String(i.tipo).replace(".", ","))} % del valor catastral</b><small>Faltan los metros para estimar el importe. Pide el último recibo del IBI.</small></div></div>`;
      } else if (i) {
        h += `<div class="an-row muted">${esc(i.reason || "IBI no disponible")}</div>`;
      }
      const t = c.ite;
      if (t) h += `<div class="an-row"><span class="an-ic">${LVL[t.level === "warn" ? "warn" : t.level][0]}</span><div><b>${esc(t.text)}</b>${t.hint ? `<small>${esc(t.hint)}</small>` : ""}${t.rule?.link ? `<small><a href="${esc(t.rule.link[1])}" target="_blank" rel="noopener">${esc(t.rule.link[0])} ↗</a></small>` : ""}</div></div>`;
      return h || `<div class="an-row muted">No disponible</div>`;
    }
    function summaryChip(parts) {
      const all = [...(parts.catastro?.ok ? parts.catastro.findings.map((f) => f.level) : []), ...(parts.risks || []).map((x) => x.level)];
      const bad = all.filter((l) => l === "bad").length, warn = all.filter((l) => l === "warn").length;
      if (!parts.risks) return "";
      return bad ? `<span class="an-chip bad">🔴 ${bad} ${bad === 1 ? "punto de atención" : "puntos de atención"}</span>` : warn ? `<span class="an-chip warn">🟡 ${warn} ${warn === 1 ? "cosa a revisar" : "cosas a revisar"}</span>` : `<span class="an-chip ok">🟢 Sin avisos</span>`;
    }
    const anCache = new Map();
    function mountAnalysis(item, box) {
      const card = document.createElement("section");
      card.className = "an-card";
      card.innerHTML = `<div class="an-head"><b>🧭 Análisis Viviendia</b><span data-an-chip></span></div>
        <div class="an-sec"><h4>💶 Precio</h4><div data-an="price"></div></div>
        <div class="an-sec"><h4>🏛️ Comprobación con el Catastro</h4><div data-an="catastro"></div></div>
        <div class="an-sec"><h4>🚦 Riesgos del entorno</h4><div data-an="risks"></div></div>
        <div class="an-sec"><h4>💸 IBI e inspección técnica (ITE)</h4><div data-an="costs"></div></div>
        <div class="an-note">Análisis automático con datos públicos (Catastro, MITECO, CSN, Agencia Europea de Medio Ambiente, Ministerio de Vivienda${item.lat > 40.5 && item.lng > 0.15 ? ", Generalitat" : ""}). Es orientativo: no sustituye la nota simple, la tasación ni la visita técnica.</div>`;
      const desc = box.querySelector("p");
      (desc || box.lastElementChild).insertAdjacentElement("afterend", card);
      const parts = anCache.get(item.id) || {};
      const paint = () => {
        $("[data-an=price]", card).innerHTML = priceHtml(parts.price, item);
        $("[data-an=catastro]", card).innerHTML = catHtml(parts.catastro);
        $("[data-an=risks]", card).innerHTML = riskHtml(parts.risks);
        $("[data-an=costs]", card).innerHTML = costsHtml(parts.costs, parts.risks);
        $("[data-an-chip]", card).innerHTML = summaryChip(parts);
        $("[data-an-retry]", card)?.addEventListener("click", () => { anCache.delete(item.id); Object.keys(parts).forEach((k) => delete parts[k]); paint(); run(); });
      };
      const run = () => VV.analyzeListing(item, (k, v) => { parts[k] = v; anCache.set(item.id, parts); if (card.isConnected) paint(); })
        .then(() => track("analisis_anuncio", parts.price?.level || "sin_precio")).catch(() => {});
      paint();
      if (!(parts.price && parts.catastro && parts.risks && "costs" in parts)) run();
    }

    // Etiqueta de precio en cada tarjeta de la lista de resultados
    const priceCache = new Map();
    const LBL_SHORT = { low: ["low", "🟢 Bajo mercado"], fair: ["fair", "🔵 En mercado"], high: ["high", "🟠 Sobre mercado"], veryhigh: ["veryhigh", "🔴 Muy por encima"] };
    async function labelCards() {
      const cards = $$("#prList .pr-card[data-pr-id]:not([data-lbl])");
      for (const c of cards) {
        c.dataset.lbl = "1";
        const id = c.dataset.prId;
        const item = (VV.getAllListings() || []).find((x) => x.id === id);
        if (!item) continue;
        if (!priceCache.has(id)) priceCache.set(id, VV.listingPriceCheck(item).catch(() => null));
        const r = await priceCache.get(id);
        if (!r?.ok || !c.isConnected) continue;
        const [cls, txt] = LBL_SHORT[r.level];
        c.querySelector("div")?.insertAdjacentHTML("beforeend", `<span class="pr-lbl ${cls}" title="${esc(`${pctS(r.diff)} frente a la referencia: ${r.ref.src}`)}">${txt}</span>`);
      }
    }
    const prList = $("#prList");
    if (prList) new MutationObserver(() => labelCards()).observe(prList, { childList: true });

    // =====================================================================
    // 5. EN CADA ANUNCIO: CONTACTAR Y CALCULADORA DE HIPOTECA
    // =====================================================================
    const HIP_KEY = "viviendia_hip_prefs_v1";
    function hipoteca(price, { entrada, interes, anos }) {
      const prestamo = Math.max(0, price * (1 - entrada / 100));
      const n = anos * 12, r = interes / 100 / 12;
      const cuota = n ? (r ? (prestamo * r) / (1 - (1 + r) ** -n) : prestamo / n) : 0;
      return { prestamo, cuota, total: cuota * n, intereses: cuota * n - prestamo, gastos: price * 0.1 };
    }
    document.addEventListener("vv:listing", (ev) => {
      const { item, box, isOwner } = ev.detail || {};
      if (!item || !box) return;
      try { mountAnalysis(item, box); } catch (e) { console.warn("Análisis del anuncio", e); }
      const btn = $("#btnContactAdvertiser", box);
      if (btn) {
        btn.textContent = isOwner ? "💬 Ver mensajes de este anuncio" : "💬 Contactar";
        btn.addEventListener("click", () => (isOwner ? openInbox() : openContact(item)));
      }
      if (item.op !== "comprar" || !(+item.price > 0)) return;
      const pr = { entrada: 20, interes: 3, anos: 30, ...LS.get(HIP_KEY, {}) };
      const wrap = document.createElement("details");
      wrap.className = "hip-box";
      wrap.innerHTML = `<summary>🏦 Hipoteca: <b data-hip-cuota></b> al mes <small>(calcula la tuya)</small></summary>
        <div class="hip-grid">
          <label>Entrada (%)<input type="number" min="0" max="100" step="5" data-hip="entrada" value="${pr.entrada}" /></label>
          <label>Interés anual (%)<input type="number" min="0" max="15" step="0.1" data-hip="interes" value="${pr.interes}" /></label>
          <label>Plazo (años)<input type="number" min="5" max="40" step="1" data-hip="anos" value="${pr.anos}" /></label>
        </div>
        <div class="hip-res" data-hip-res></div>
        <div class="hip-note">Cálculo orientativo con cuota fija (sistema francés). Los bancos suelen financiar hasta el 80 % del valor de tasación; además necesitarás ahorros para impuestos y gastos (en torno al 10 % del precio, según la comunidad).</div>`;
      const anchor = btn?.parentElement || box.lastElementChild;
      anchor.insertAdjacentElement("beforebegin", wrap);
      const calc = () => {
        const v = { entrada: Math.min(100, Math.max(0, +$("[data-hip=entrada]", wrap).value || 0)), interes: Math.max(0, +$("[data-hip=interes]", wrap).value || 0), anos: Math.min(40, Math.max(1, +$("[data-hip=anos]", wrap).value || 30)) };
        LS.set(HIP_KEY, v);
        const h = hipoteca(+item.price, v);
        $("[data-hip-cuota]", wrap).textContent = fmtEur(h.cuota);
        $("[data-hip-res]", wrap).innerHTML = `<div><span>Préstamo</span><b>${esc(fmtEur(h.prestamo))}</b></div><div><span>Ahorro necesario (entrada + gastos aprox.)</span><b>${esc(fmtEur(+item.price - h.prestamo + h.gastos))}</b></div><div><span>Intereses totales</span><b>${esc(fmtEur(h.intereses))}</b></div><div><span>Ingresos recomendados (cuota ≤ 35 %)</span><b>${esc(fmtEur(h.cuota / 0.35))}/mes</b></div>`;
      };
      $$("[data-hip]", wrap).forEach((i) => i.addEventListener("input", calc));
      wrap.addEventListener("toggle", () => { if (wrap.open) track("hipoteca_anuncio"); });
      calc();
    });

    // =====================================================================
    // Arranque: badges al cargar y al cambiar la sesión
    // =====================================================================
    let lastUser = null;
    const refreshAll = async () => { await loadSaved(); updateSavedBadge(); refreshMsgBadge(); };
    setInterval(() => { const u = VV.user?.id || null; if (u !== lastUser) { lastUser = u; remoteOK = true; msgOK = true; refreshAll(); } }, 2000);
    setInterval(() => { if (!document.hidden && VV.user) refreshMsgBadge(); }, 60000);
    setTimeout(refreshAll, 2500);
    // Enlace desde un email de aviso: ?busqueda=<id>
    const sid = new URLSearchParams(location.search).get("busqueda");
    if (sid) setTimeout(async () => { await loadSaved(); const s = saved.find((x) => String(x.id) === sid); if (s) applySaved(s); }, 3000);
    window.VVPortal = { openSaved, openInbox, openContact, setZone, applySaved };
  };
  if (window.VV) start(); else document.addEventListener("vv:ready", start, { once: true });
})();
