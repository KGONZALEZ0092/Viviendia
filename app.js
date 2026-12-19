// App instalable (PWA), enlaces directos (?modo=data) y analítica anónima propia.
(function () {
  const CFG = window.VIVIENDIA_CONFIG || {};

  // ---------- Service worker ----------
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
  }

  // ---------- Instalar ----------
  let deferred = null;
  const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function syncInstallRow() {
    const row = document.getElementById("setInstallRow"), txt = document.getElementById("setInstallTxt"), btn = document.getElementById("setInstall");
    if (!row) return;
    if (isStandalone()) { txt.textContent = "Ya estás usando Viviendia como app."; btn.hidden = true; return; }
    if (deferred) { btn.hidden = false; btn.textContent = "Instalar"; return; }
    btn.hidden = false;
    btn.textContent = "Cómo instalarla";
  }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; syncInstallRow(); });
  window.addEventListener("appinstalled", () => { deferred = null; track("app_instalada"); syncInstallRow(); window.VV?.showToast?.("Viviendia instalada en tu dispositivo"); });
  document.addEventListener("click", async (e) => {
    if (!e.target.closest("#setInstall")) return;
    if (deferred) { deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; if (r?.outcome === "accepted") track("app_instalada"); syncInstallRow(); return; }
    const msg = isIos
      ? "En iPhone o iPad: abre la web en Safari, pulsa Compartir (el cuadrado con la flecha) y elige «Añadir a pantalla de inicio»."
      : "En el menú del navegador (⋮), elige «Instalar aplicación» o «Añadir a pantalla de inicio».";
    const t = document.getElementById("setInstallTxt"); if (t) t.textContent = msg;
  });
  document.addEventListener("DOMContentLoaded", syncInstallRow);
  syncInstallRow();

  // ---------- Enlaces directos ----------
  const qs = new URLSearchParams(location.search);
  document.addEventListener("vv:ready", () => {});
  window.addEventListener("load", () => {
    if (qs.get("modo") === "data" && !location.hash) setTimeout(() => window.VV?.setAppMode?.("data"), 400);
  });

  // ---------- Analítica anónima ----------
  // Sin cookies ni datos personales: un identificador de sesión aleatorio (se pierde al cerrar la pestaña),
  // el nombre del evento, la sección y el tipo de dispositivo. Se guarda en la tabla analytics_events de Supabase.
  const SID_KEY = "viviendia_sid";
  let sid = null;
  try { sid = sessionStorage.getItem(SID_KEY); if (!sid) { sid = Math.random().toString(36).slice(2, 12); sessionStorage.setItem(SID_KEY, sid); } } catch (_) {}
  const dnt = navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true;
  const enabled = CFG.analytics !== false && !dnt && /^https?:/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname);
  const queue = [];
  let timer = null, missing = false;
  function device() { return window.innerWidth >= 1024 ? "escritorio" : window.innerWidth >= 769 ? "tableta" : "movil"; }
  function track(name, detail) {
    if (!name) return;
    queue.push({ name: String(name).slice(0, 60), detail: detail == null ? null : String(detail).slice(0, 80), section: document.body.classList.contains("mode-data") ? "data" : "portal",
      device: device(), standalone: isStandalone(), sid });
    if (!timer) timer = setTimeout(flush, 4000);
  }
  async function flush() {
    timer = null;
    if (!queue.length || !enabled || missing) { queue.length = 0; return; }
    const sb = window.VV?.sb; if (!sb) { queue.length = 0; return; }
    const rows = queue.splice(0, 50);
    const { error } = await sb.from("analytics_events").insert(rows);
    if (error && /relation|does not exist|schema cache|42P01/i.test(error.message || "")) missing = true;
  }
  window.addEventListener("pagehide", flush);
  window.VVTrack = track;

  // Eventos: entrada, cambio de sección y uso de herramientas (por id de botón, sin contenido)
  window.addEventListener("load", () => track("visita", qs.get("origen") || (document.referrer ? new URL(document.referrer).hostname : "directo")));
  const TRACKED = {
    btnInformePdf: "informe_abrir", rbPrint: "informe_descargar", btnProShare: "ficha_compartir", btnLayersPanel: "capas_abrir",
    btnRunPortalSearch: "portal_buscar", btnOpenCreateModal: "anuncio_publicar_abrir", btnDetailFav: "favorito", btnArrowLocate: "ubicacion_buscador",
    btnMapGps: "ubicacion_mapa", btnCopyRc: "rc_copiar", ppLetters: "cartas_captacion", xXml: "exportar_xml", xCsv: "exportar_csv"
  };
  document.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-nav]"); if (nav) return track("menu", nav.dataset.nav);
    const b = e.target.closest("button[id]"); if (b && TRACKED[b.id]) track(TRACKED[b.id]);
  }, true);
})();
