// Ventanas emergentes: botón de cerrar igual en todas y arrastre con el ratón desde la cabecera.
(function () {
  // Todos los botones de cerrar de las ventanas (index.html y pro.js)
  const CLOSE_SEL = [
    "#btnCloseLayersPanel", "#btnCloseTech", "#btnCloseListingModal", "#btnCloseFavModal", "#btnCloseLogin",
    "#btnCloseCreateAd", "#btnCloseReport", "#btnSettingsClose", "#btnTogglePopupBody", "[data-close-modal]", "[data-pro-close]"
  ];
  // Ventanas que se pueden mover y la zona por la que se agarran
  const BOXES = [
    { box: ".modal-box:not(#listingModalContent)", handle: ":scope > :first-child" },
    { box: ".pro-box", handle: ".pro-head" },
    { box: ".set-box", handle: ".set-head" },
    { box: "#layersPanel", handle: ".layers-panel-head" },
    { box: "#techDrawer", handle: ".drawer-header" }
  ];

  const css = `
  ${CLOSE_SEL.join(",\n  ")} {
    width: 36px !important; height: 36px !important; min-width: 36px; padding: 0 !important; flex: none;
    display: inline-flex !important; align-items: center; justify-content: center;
    border-radius: 50% !important; border: 1px solid var(--accent-border, rgba(148,163,184,.4)) !important;
    background: rgba(var(--s1-rgb, 15,23,42), 0.92) !important; color: var(--tx-1, #e2e8f0) !important;
    font: 700 1rem/1 system-ui, -apple-system, "Segoe UI", sans-serif !important; letter-spacing: 0 !important;
    box-shadow: 0 2px 8px rgba(0,0,0,.18) !important; cursor: pointer; transition: background .15s, border-color .15s, transform .15s;
    text-indent: 0; overflow: hidden;
  }
  ${CLOSE_SEL.map((s) => `${s}:hover`).join(", ")} {
    background: var(--accent-soft, rgba(34,197,94,.18)) !important; border-color: var(--accent, #22c55e) !important; transform: scale(1.06);
  }
  ${CLOSE_SEL.map((s) => `${s}:focus-visible`).join(", ")} { outline: 2px solid var(--accent, #22c55e); outline-offset: 2px; }
  @media (pointer: fine) {
    .vv-drag-handle { cursor: move; user-select: none; }
    .vv-drag-handle button, .vv-drag-handle a, .vv-drag-handle input, .vv-drag-handle select { cursor: pointer; }
  }
  body.vv-dragging, body.vv-dragging * { cursor: move !important; user-select: none !important; }
  `;
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  // Todos los botones de cerrar con el mismo símbolo y una etiqueta accesible
  function normalizeClose(root) {
    root.querySelectorAll(CLOSE_SEL.join(",")).forEach((b) => {
      if (b.dataset.vvX) return;
      b.dataset.vvX = "1";
      if (!b.getAttribute("aria-label")) b.setAttribute("aria-label", "Cerrar");
      if (!b.title) b.title = b.getAttribute("aria-label");
      b.textContent = "✕";
    });
  }

  // ---- Arrastre (solo con ratón o lápiz; en pantallas táctiles las ventanas siguen fijas) ----
  const NO_DRAG = "button, a, input, select, textarea, label, [contenteditable], .pc-plot, canvas";
  function boxFor(target) {
    for (const d of BOXES) {
      const box = target.closest(d.box);
      if (!box) continue;
      const handle = box.querySelector(d.handle);
      if (handle && handle.contains(target)) return { box, handle };
      return null;
    }
    return null;
  }
  function markHandles(root) {
    BOXES.forEach((d) => root.querySelectorAll(d.box).forEach((box) => box.querySelector(d.handle)?.classList.add("vv-drag-handle")));
  }

  let drag = null;
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || e.button !== 0 || window.innerWidth < 769) return;
    if (e.target.closest(NO_DRAG)) return;
    const hit = boxFor(e.target);
    if (!hit) return;
    const [tx, ty] = (hit.box.style.translate || "0px 0px").split(" ").map((v) => parseFloat(v) || 0);
    const r = hit.box.getBoundingClientRect();
    drag = { box: hit.box, sx: e.clientX, sy: e.clientY, tx, ty, r, id: e.pointerId };
    document.body.classList.add("vv-dragging");
    e.preventDefault();
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    let dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    // Que la cabecera no salga de la pantalla
    const minX = -drag.r.left - drag.r.width + 80, maxX = window.innerWidth - drag.r.left - 80;
    const minY = -drag.r.top, maxY = window.innerHeight - drag.r.top - 48;
    dx = Math.max(minX, Math.min(maxX, dx));
    dy = Math.max(minY, Math.min(maxY, dy));
    drag.box.style.translate = `${drag.tx + dx}px ${drag.ty + dy}px`;
  });
  const end = () => { if (drag) { drag = null; document.body.classList.remove("vv-dragging"); } };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  window.addEventListener("resize", () => document.querySelectorAll(BOXES.map((d) => d.box).join(",")).forEach((b) => { b.style.translate = ""; }));

  // Al volver a abrir una ventana, aparece en su sitio de siempre
  const resetOnOpen = new MutationObserver((muts) => {
    muts.forEach((m) => {
      const el = m.target;
      const opened = m.attributeName === "hidden" ? !el.hidden : el.classList.contains("open");
      if (!opened) return;
      const box = el.matches(BOXES.map((d) => d.box).join(",")) ? el : el.querySelector(".modal-box, .set-box");
      if (box) box.style.translate = "";
    });
  });
  function watch() {
    document.querySelectorAll(".modal-backdrop, .set-modal").forEach((el) => resetOnOpen.observe(el, { attributes: true, attributeFilter: ["class"] }));
    ["layersPanel", "techDrawer"].forEach((id) => { const el = document.getElementById(id); if (el) resetOnOpen.observe(el, { attributes: true, attributeFilter: ["hidden", "class"] }); });
  }

  // Las ventanas se crean y se rellenan sobre la marcha: se revisan al cambiar el DOM
  let queued = false;
  const refresh = () => { queued = false; normalizeClose(document); markHandles(document); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(refresh); } })
    .observe(document.body, { childList: true, subtree: true });
  refresh();
  watch();
})();
