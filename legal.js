// Rellena los datos del titular (config.js → legal) en las páginas legales.
(function () {
  "use strict";
  const L = (window.VIVIENDIA_CONFIG && window.VIVIENDIA_CONFIG.legal) || {};
  document.querySelectorAll("[data-legal]").forEach((el) => {
    const v = (L[el.dataset.legal] || "").trim();
    if (v) {
      el.textContent = v;
      if (el.dataset.legal === "email" && el.tagName === "A") el.href = `mailto:${v}`;
    } else if (el.dataset.optional !== undefined) {
      el.closest("[data-legal-row]")?.remove();
    } else {
      el.textContent = "pendiente de completar";
      el.classList.add("pending");
      el.removeAttribute("href");
    }
  });
  document.querySelectorAll("[data-site]").forEach((el) => { el.textContent = location.host || "Viviendia"; });
})();
