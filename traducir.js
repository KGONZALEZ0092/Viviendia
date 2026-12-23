// Viviendia · Traducción automática del título y la descripción de cada anuncio
// 1) Traductor integrado del navegador (Chrome: en el propio dispositivo, sin límite ni envío de datos)
// 2) Servicio gratuito MyMemory (límite diario por conexión)
// 3) Si no hay ninguno disponible, abre Google Traductor con el texto
(function () {
  "use strict";
  const LANGS = [["en", "English"], ["fr", "Français"], ["de", "Deutsch"], ["it", "Italiano"], ["nl", "Nederlands"], ["pt", "Português"], ["ca", "Català"], ["sv", "Svenska"], ["ru", "Русский"], ["zh", "中文"], ["es", "Español"]];
  const PREF = "viviendia_tr_lang";
  const CACHE = "viviendia_tr_cache_v1";
  const T = (s) => window.VVLang?.t?.(s) ?? s;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const css = document.createElement("style");
  css.textContent = `
    .tr-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 2px 0 4px; font-size: .78rem; color: var(--tx-3); }
    .tr-bar select { font: inherit; font-size: .78rem; border-radius: 8px; border: 1px solid rgba(var(--slate-rgb, 100,116,139), .35); background: var(--s1, #fff); color: var(--tx-1); padding: 4px 6px; }
    .tr-bar .btn-mini-pill { padding: 4px 10px; font-size: .78rem; }
    .tr-note { font-size: .72rem; color: var(--tx-3); }
    .tr-note a { color: inherit; text-decoration: underline; cursor: pointer; }
  `;
  document.head.appendChild(css);

  const cache = (() => { try { return JSON.parse(localStorage.getItem(CACHE) || "{}") || {}; } catch (_) { return {}; } })();
  const saveCache = () => {
    try {
      const keys = Object.keys(cache);
      if (keys.length > 60) keys.slice(0, keys.length - 60).forEach((k) => delete cache[k]);
      localStorage.setItem(CACHE, JSON.stringify(cache));
    } catch (_) {}
  };
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

  // Trozos de menos de 450 caracteres por frases, conservando los párrafos
  function chunks(text) {
    const out = [];
    String(text).split(/(\n+)/).forEach((part) => {
      if (/^\n+$/.test(part) || !part.trim()) { out.push({ sep: part }); return; }
      let cur = "";
      (part.match(/[^.!?;]+[.!?;]*\s*/g) || [part]).forEach((s) => {
        if ((cur + s).length > 440 && cur) { out.push({ t: cur }); cur = ""; }
        if (s.length > 440) { for (let i = 0; i < s.length; i += 440) out.push({ t: s.slice(i, i + 440) }); }
        else cur += s;
      });
      if (cur) out.push({ t: cur });
    });
    return out;
  }

  const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

  async function detectLang(text) {
    try {
      const LD = window.LanguageDetector;
      if (!LD?.create) return "es";
      if (LD.availability && (await withTimeout(LD.availability(), 2000)) !== "available") return "es";
      const d = await withTimeout(LD.create(), 3000);
      const r = await withTimeout(d.detect(text.slice(0, 600)), 3000);
      return r?.[0]?.detectedLanguage || "es";
    } catch (_) { return "es"; }
  }

  async function translateWithBrowser(texts, target) {
    const TR = window.Translator;
    if (!TR?.create) return null;
    const src = await detectLang(texts.join(" "));
    if (src === target) return texts;
    try {
      // Solo si el idioma ya está descargado en el dispositivo (si no, se usa el servicio en línea)
      const avail = await withTimeout(TR.availability({ sourceLanguage: src, targetLanguage: target }), 2500);
      if (avail !== "available") return null;
      const tr = await withTimeout(TR.create({ sourceLanguage: src, targetLanguage: target }), 5000);
      const out = [];
      for (const t of texts) out.push(t.trim() ? await withTimeout(tr.translate(t), 20000) : t);
      return out;
    } catch (_) { return null; }
  }

  async function translateWithMyMemory(texts, target, onProgress) {
    const out = [];
    let i = 0;
    const total = texts.reduce((n, t) => n + chunks(t).filter((c) => c.t).length, 0);
    for (const t of texts) {
      const parts = chunks(t);
      let acc = "";
      for (const c of parts) {
        if (c.sep != null) { acc += c.sep; continue; }
        const lead = c.t.match(/^\s*/)[0], trail = c.t.match(/\s*$/)[0];
        const q = c.t.trim();
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${encodeURIComponent(`Autodetect|${target}`)}`;
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), 15000);
        const res = await fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(to));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        const tt = j?.responseData?.translatedText;
        if (j?.quotaFinished || !tt || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(tt) || (j.responseStatus && +j.responseStatus !== 200)) throw new Error("quota");
        const txt = document.createElement("textarea");
        txt.innerHTML = tt; // decodifica entidades HTML
        acc += lead + txt.value + trail;
        onProgress?.(++i, total);
      }
      out.push(acc);
    }
    return out;
  }

  const googleUrl = (text, target) => `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(target)}&text=${encodeURIComponent(String(text).slice(0, 4500))}&op=translate`;

  function defaultTarget() {
    try { const p = localStorage.getItem(PREF); if (p) return p; } catch (_) {}
    if (window.VVLang?.lang === "en") return "en";
    const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
    return LANGS.some(([c]) => c === nav) && nav !== "es" ? nav : "en";
  }

  function mount(item, box) {
    const descEl = box.querySelector(".ad-desc");
    const titleEl = box.querySelector(".ad-title");
    if (!descEl || box.querySelector(".tr-bar")) return;
    const orig = { title: titleEl?.textContent || "", desc: descEl.textContent || "" };
    if (!orig.desc.trim() && !orig.title.trim()) return;
    const bar = document.createElement("div");
    bar.className = "tr-bar";
    bar.innerHTML = `<span>🌐 ${esc(T("Traducir el anuncio a"))}</span>
      <select aria-label="${esc(T("Idioma de la traducción"))}">${LANGS.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("")}</select>
      <button type="button" class="btn-mini-pill tr-go">${esc(T("Traducir"))}</button>
      <span class="tr-note" aria-live="polite"></span>`;
    descEl.insertAdjacentElement("beforebegin", bar);
    window.VVIcons?.apply?.(bar);
    const sel = bar.querySelector("select"), go = bar.querySelector(".tr-go"), note = bar.querySelector(".tr-note");
    sel.value = defaultTarget();
    let showing = false;

    const showOriginal = () => {
      descEl.textContent = orig.desc;
      if (titleEl) titleEl.textContent = orig.title;
      showing = false;
      note.innerHTML = "";
      go.textContent = T("Traducir");
    };
    const showTranslated = (r, via) => {
      if (titleEl && r.title) titleEl.textContent = r.title;
      descEl.textContent = r.desc;
      showing = true;
      go.textContent = T("Ver original");
      note.innerHTML = `${esc(T("Traducción automática"))}${via ? ` · ${esc(via)}` : ""}`;
    };

    go.addEventListener("click", async () => {
      if (showing) { showOriginal(); return; }
      const target = sel.value;
      try { localStorage.setItem(PREF, target); } catch (_) {}
      const key = `${item.id}|${target}|${hash(orig.title + orig.desc)}`;
      if (cache[key]) { showTranslated(cache[key], cache[key].via); return; }
      go.disabled = true;
      note.textContent = T("Traduciendo…");
      try {
        let res = null, via = "";
        const tb = await translateWithBrowser([orig.title, orig.desc], target);
        if (tb) { res = tb; via = T("traductor del navegador"); }
        else {
          res = await translateWithMyMemory([orig.title, orig.desc], target, (i, n) => { note.textContent = `${T("Traduciendo…")} ${Math.round((i / n) * 100)} %`; });
          via = "MyMemory";
        }
        const r = { title: res[0], desc: res[1], via };
        cache[key] = r;
        saveCache();
        showTranslated(r, via);
      } catch (err) {
        note.innerHTML = `${esc(err.message === "quota" ? T("Se ha agotado la traducción gratuita de hoy.") : T("El servicio de traducción no responde ahora mismo."))} <a href="${esc(googleUrl(`${orig.title}\n\n${orig.desc}`, target))}" target="_blank" rel="noopener">${esc(T("Abrir en Google Traductor"))}</a>`;
      } finally {
        go.disabled = false;
      }
    });
  }

  document.addEventListener("vv:listing", (ev) => {
    const { item, box } = ev.detail || {};
    if (item && box) mount(item, box);
  });
  window.VVTranslate = { chunks, _mymemory: translateWithMyMemory };
})();
