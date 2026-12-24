// Viviendia · iconos propios (estilo "neón fino")
// Iconos de línea en blanco (tema noche) o negro (tema día) con un halo suave.
// Sustituye automáticamente los emojis del texto de la página por estos iconos,
// también en el contenido que se genera después (fichas, ventanas, avisos...).
(function () {
  "use strict";

  // Dibujos (viewBox 0 0 24 24, solo trazo)
  const P = {
    home: '<path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/>',
    building: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7.2h1.2M13.8 7.2H15M9 10.8h1.2M13.8 10.8H15M9 14.4h1.2M13.8 14.4H15M10.4 21v-3.2h3.2V21"/>',
    bank: '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5 10v7.5M9.7 10v7.5M14.3 10v7.5M19 10v7.5M3.5 20.5h17M4 18h16"/>',
    shop: '<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 11.5V20h13v-8.5M10 20v-5h4v5"/>',
    pin: '<path d="M12 21s-6.8-6-6.8-11.1a6.8 6.8 0 0 1 13.6 0C18.8 15 12 21 12 21z"/><circle cx="12" cy="9.9" r="2.4"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m20 20-4.7-4.7"/>',
    heart: '<path d="M12 19.8s-7.6-4.5-7.6-10.2a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.7-7.6 10.2-7.6 10.2z"/>',
    heartFill: '<path class="vi-fill" d="M12 19.8s-7.6-4.5-7.6-10.2a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.7-7.6 10.2-7.6 10.2z"/>',
    bell: '<path d="M6.2 16.4v-5.1a5.8 5.8 0 0 1 11.6 0v5.1l1.6 2H4.6z"/><path d="M10 20.6a2.1 2.1 0 0 0 4 0"/>',
    calc: '<rect x="5.5" y="3" width="13" height="18" rx="2.2"/><path d="M8.6 7.2h6.8M8.8 11.4h.01M12 11.4h.01M15.2 11.4h.01M8.8 14.8h.01M12 14.8h.01M15.2 14.8h.01M8.8 18.2h.01M12 18.2h.01M15.2 18.2h.01"/>',
    doc: '<path d="M7 3h7.2L18 6.8V21H7z"/><path d="M14 3v4h4M9.6 11.6h5M9.6 14.8h5M9.6 18h3"/>',
    magnet: '<path d="M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4z"/><path d="M6 8h4M14 8h4"/>',
    cube: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
    layers: '<path d="m12 4-9 5 9 5 9-5z"/><path d="m3 13.6 9 5 9-5"/>',
    gear: '<circle cx="12" cy="12" r="2.6"/><path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6"/><circle cx="12" cy="12" r="6.2"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrowR: '<path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5"/>',
    arrowL: '<path d="M19.5 12h-15M10 6.5 4.5 12l5.5 5.5"/>',
    ext: '<path d="M8 6h10v10M18 6 6.5 17.5"/>',
    down: '<path d="M12 4v12M6.5 11 12 16.5 17.5 11M5 20h14"/>',
    upload: '<path d="M12 16V4M6.5 9 12 3.5 17.5 9M5 14v6h14v-6"/>',
    chevD: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
    chevU: '<path d="m6.5 14.5 5.5-5.5 5.5 5.5"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    undo: '<path d="M9 8 4.5 12.5 9 17"/><path d="M4.5 12.5H14a5.5 5.5 0 0 1 0 11"/>',
    scale: '<path d="M12 4v16M7 20h10M5 7.5h14"/><path d="m5 7.5-2.5 6a3 3 0 0 0 5 0zM19 7.5l-2.5 6a3 3 0 0 0 5 0z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r=".9"/>',
    clipboard: '<rect x="5.5" y="4.5" width="13" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5M9 10h6M9 13.5h6M9 17h3.5"/>',
    briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5h6v2.5M3.5 12.5h17"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
    chat: '<path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z"/>',
    pen: '<path d="M15.5 4.5 19.5 8.5 8.5 19.5H4.5v-4z"/><path d="m13 7 4 4"/>',
    chart: '<path d="M4 4v16h16"/><path d="m7.5 15 3.5-4 3 2.5 5-6.5"/>',
    trendDown: '<path d="M4 4v16h16"/><path d="m7.5 8.5 3.5 4 3-2.5 5 6.5"/>',
    bars: '<path d="M4 20h16M6.5 20v-6M11 20V9M15.5 20v-8.5M20 20V5"/>',
    idcard: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.8 15.5a3 3 0 0 1 5.4 0M14 10h4M14 13.5h3"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    euro: '<path d="M17.5 6.5a6.5 6.5 0 1 0 0 11"/><path d="M4.5 10.5h9M4.5 13.5h9"/>',
    gift: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M3.5 9h17M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zM12 9c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2"/><path d="M11 17.8h2"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
    ruler: '<path d="m4 16.5 12.5-12.5 3.5 3.5L7.5 20z"/><path d="m8 12.5 1.6 1.6M10.6 10l1.6 1.6M13.2 7.4l1.6 1.6"/>',
    bolt: '<path d="M13.5 3 5.5 13.5h6L10.5 21l8-10.5h-6z"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    hospital: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17h.01"/>',
    printer: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="7.5" rx="1.5"/><path d="M7 14h10v6.5H7z"/>',
    car: '<path d="M4.5 16.5V12l2-5h11l2 5v4.5"/><path d="M3.5 12h17v4.5h-17zM6.5 19v-2.5M17.5 19v-2.5"/><circle cx="7.5" cy="14.3" r=".6"/><circle cx="16.5" cy="14.3" r=".6"/>',
    star: '<path d="m12 3.8 2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.6l-5.1 2.7L8 13.7l-4.2-4 5.7-.7z"/>',
    box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9"/>',
    shield: '<path d="M12 3.5 19 6v6c0 4.3-3 7.3-7 8.5-4-1.2-7-4.2-7-8.5V6z"/>',
    shieldCheck: '<path d="M12 3.5 19 6v6c0 4.3-3 7.3-7 8.5-4-1.2-7-4.2-7-8.5V6z"/><path d="m8.7 12 2.3 2.3 4.3-4.3"/>',
    bus: '<rect x="5" y="3.5" width="14" height="14.5" rx="2.5"/><path d="M5 11h14M8 18v2.5M16 18v2.5M8 14.5h.01M16 14.5h.01M8 7h8"/>',
    school: '<path d="m2.5 9 9.5-4.5L21.5 9 12 13.5z"/><path d="M6.5 11v4.5c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3V11M21.5 9v5.5"/>',
    cart: '<path d="M3 4h2.5l2.2 11h10.6L20.5 7.5H6.4"/><circle cx="9" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
    tree: '<path d="M12 21v-5.5"/><path d="M12 3c3.3 0 6 2.7 6 6 0 1.5-.6 2.9-1.5 4H7.5A6 6 0 0 1 12 3z"/><path d="M7.5 13A3.5 3.5 0 0 0 12 15.5 3.5 3.5 0 0 0 16.5 13"/>',
    train: '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 10.5h12M9.5 14h.01M14.5 14h.01M8.5 17l-2.5 4M15.5 17l2.5 4"/>',
    hourglass: '<path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5s8 3.5 8 8.5"/>',
    list: '<path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12"/><path d="M4 6.5h.01M4 12h.01M4 17.5h.01"/>',
    map: '<path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
    user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    contrast: '<circle cx="12" cy="12" r="8.5"/><path class="vi-fill" d="M12 3.5a8.5 8.5 0 0 1 0 17z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    video: '<rect x="3" y="6.5" width="13" height="11" rx="2"/><path d="m16 10.5 5-3v9l-5-3"/>',
    sparkle: '<path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2z"/>',
    food: '<path d="M7 3.5v7M5 3.5v4.5a2 2 0 0 0 4 0V3.5M7 10.5v10M16.5 20.5v-17c-2.5 1-3.5 4-3.5 7.5h3.5"/>',
    pill: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="m9.5 9.5 5 5"/>',
    traffic: '<rect x="7.5" y="2.8" width="9" height="18.4" rx="3"/><circle cx="12" cy="7.2" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="16.8" r="1.6"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16.5 6.5l2.5 2.5M14.5 8.5l2 2"/>',
    folder: '<path d="M3.5 6.5h6l2 2.5h9v10h-17z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z"/><circle cx="8" cy="8.5" r="1.3"/>',
    satellite: '<path d="m7 10 7 7M5 12l3-3 7 7-3 3zM14 4l6 6-3 3-6-6z"/><path d="M5 19a3 3 0 0 0 3 3M3 19a5 5 0 0 0 5 5" transform="translate(0 -3)"/>',
    fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    camera: '<path d="M4 7.5h3.5L9 5h6l1.5 2.5H20V19H4z"/><circle cx="12" cy="13" r="3.5"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m3.5 17 5-4.5 4 3.5 3-2.5 5 4"/>',
    beach: '<path d="M4.5 10.5a8 8 0 0 1 15 0z"/><path d="m12 10.5-3 10M3.5 20.5h17"/>',
    road: '<path d="M8.5 3.5 5 20.5M15.5 3.5 19 20.5M12 4v3M12 10.5v3M12 17v3.5"/>',
    plane: '<path d="M10.5 13.5 3 11.5l1.5-1.5 7 .5 4.5-5a1.8 1.8 0 0 1 2.5 2.5l-5 4.5.5 7-1.5 1.5-2-7.5"/>',
    fuel: '<path d="M5 20.5V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 14 5v15.5M3.5 20.5h12M5 10h9"/><path d="M14 8h2.5l2 2v7.5a1.5 1.5 0 0 0 3 0V9l-2.5-3"/>',
    police: '<path d="M12 3.5 19 6v6c0 4.3-3 7.3-7 8.5-4-1.2-7-4.2-7-8.5V6z"/><path d="m12 8.5 1 2.2 2.4.3-1.8 1.6.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z"/>',
    flag: '<path d="M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12"/>',
    offline: '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 6.5-.5M5 13a10 10 0 0 1 4-2.5M2 9.5a14.5 14.5 0 0 1 4-2.5M12 20h.01M17.5 12.5a10 10 0 0 0-2-1.5M22 9.5A14.5 14.5 0 0 0 12 5.5"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.5 1.5 3.8 3.8 0 0 1-.5 7.5z"/>',
    save: '<path d="M5 3.5h11l3.5 3.5v13.5h-14.5z"/><path d="M8 3.5v5h7v-5M8 20.5v-6h8v6"/>',
    bookmark: '<path d="M6.5 3.5h11v17L12 16.5l-5.5 4z"/>',
    handshake: '<path d="m2.5 11 4-4.5 4 1.5 2-1.5 3 .5 6 4.5"/><path d="m21.5 11.5-4 4M2.5 11l4.5 5 2 1.5a1.3 1.3 0 0 0 2-1.5M9.5 14l2.5 2.5a1.3 1.3 0 0 0 2-1.6M12 12l3 3a1.3 1.3 0 0 0 2-1.5l-4.5-5"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5M12 3.5C9.6 5.9 8.5 8.7 8.5 12s1.1 6.1 3.5 8.5"/>',
    sign: '<path d="M12 21v-9.5M4.5 4h15v7.5h-15z"/><path d="M8 7.8h8"/>',
    pause: '<path d="M9 5.5v13M15 5.5v13"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7.5h5.5L18 16M10 8.5 8.5 5.5H7M12 16l3.5-7.5"/>',
    walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="m10 21 2-6-2.5-3 1.2-4.5L14.5 10 17 11.5M12 15l3 6M9.7 7.5 6.5 9.5 6 12.5"/>',
    chart2: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="m7.5 15 3-3.5 2.5 2 4-5"/>',
    dot: '<circle class="vi-fill" cx="12" cy="12" r="6.5"/>'
  };

  // Emoji → icono
  const E = {
    "🏠": "home", "🏡": "home", "🏚": "home", "🏢": "building", "🏛": "bank", "🏦": "bank", "🏪": "shop",
    "📍": "pin", "🔍": "search", "🔎": "search", "♡": "heart", "♥": "heartFill", "❤": "heartFill",
    "🔔": "bell", "🧮": "calc", "📄": "doc", "📑": "doc", "🧾": "doc", "📰": "doc", "📃": "doc",
    "🗂": "layers", "🧊": "cube", "🧲": "magnet", "⚙": "gear", "✕": "close", "✗": "close", "✖": "close", "❌": "close",
    "✓": "check", "✔": "check", "✅": "check", "➕": "plus", "→": "arrowR", "➜": "arrowR", "←": "arrowL",
    "↗": "ext", "⬇": "down", "📥": "down", "📤": "upload", "▾": "chevD", "▼": "chevD", "▲": "chevU",
    "↺": "refresh", "🔄": "refresh", "↩": "undo", "⚖": "scale", "🎯": "target", "📋": "clipboard",
    "💼": "briefcase", "✉": "mail", "📩": "mail", "📧": "mail", "🗑": "trash", "💬": "chat",
    "✍": "pen", "🖋": "pen", "✏": "pen", "📝": "pen", "📊": "bars", "📈": "chart", "📉": "trendDown",
    "🪪": "idcard", "🔗": "link", "💶": "euro", "💸": "euro", "💰": "euro", "🎁": "gift",
    "👁": "eye", "👀": "eye", "📞": "phone", "📱": "phone", "📲": "phone", "📅": "calendar", "🗓": "calendar",
    "📏": "ruler", "📐": "ruler", "⚡": "bolt", "🧭": "compass", "🏥": "hospital", "⚠": "warn",
    "🖨": "printer", "🚗": "car", "★": "star", "⭐": "star", "📦": "box", "🛡": "shieldCheck",
    "🚌": "bus", "🎓": "school", "🏫": "school", "🛒": "cart", "🌳": "tree", "🌲": "tree", "🚆": "train", "🚉": "train",
    "⏳": "hourglass", "🗺": "map", "☰": "list", "👤": "user", "🧑": "user", "🌓": "contrast", "☀": "sun", "🌙": "moon",
    "🎥": "video", "✨": "sparkle", "🍽": "food", "💊": "pill", "🚦": "traffic", "🔒": "lock", "🔑": "key",
    "📂": "folder", "🕘": "clock", "⏱": "clock", "🆕": "tag", "🔖": "bookmark", "🛰": "satellite",
    "⛶": "fullscreen", "📷": "camera", "🖼": "image", "🏖": "beach", "🛣": "road", "✈": "plane",
    "⛽": "fuel", "🚓": "police", "🏳": "flag", "📴": "offline", "☁": "cloud", "💾": "save",
    "🤝": "handshake", "🌐": "globe", "🪧": "sign", "⏸": "pause", "▶": "play", "🚲": "bike", "🚶": "walk"
  };
  // Círculos de semáforo: se mantienen como puntos de color (su color tiene significado)
  const DOTS = { "🟢": "#22c55e", "🟡": "#eab308", "🔴": "#ef4444", "🟠": "#f97316", "🔵": "#3b82f6", "🟣": "#a855f7", "⚪": "#94a3b8", "🟩": "#22c55e" };

  const RE = /(?:[\u2190-\u21FF\u2300-\u23FF\u25A0-\u25FF\u2600-\u27BF\u2B00-\u2BFF\u2934\u2935]|[\u{1F000}-\u{1FAFF}])\uFE0F?/gu;
  const known = (ch) => E[ch] || DOTS[ch];
  const base = (m) => m.replace(/\uFE0F/g, "");

  function svgFor(ch) {
    if (DOTS[ch]) return `<svg class="vi vi-dot" viewBox="0 0 24 24" aria-hidden="true" style="color:${DOTS[ch]}"><use href="#vi-dot"/></svg>`;
    return `<svg class="vi" viewBox="0 0 24 24" aria-hidden="true"><use href="#vi-${E[ch]}"/></svg>`;
  }
  // Para usar desde el código: VVIcon("home")
  window.VVIcon = (name) => (P[name] ? `<svg class="vi" viewBox="0 0 24 24" aria-hidden="true"><use href="#vi-${name}"/></svg>` : "");

  function injectSprite(doc) {
    if (doc.getElementById("vi-sprite")) return;
    const wrap = doc.createElement("div");
    wrap.innerHTML = `<svg id="vi-sprite" xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"><defs>${Object.entries(P).map(([k, v]) => `<symbol id="vi-${k}" viewBox="0 0 24 24">${v}</symbol>`).join("")}</defs></svg>`;
    doc.body.prepend(wrap.firstChild);
  }

  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "TITLE", "NOSCRIPT", "CODE", "PRE"]);

  function fixText(node) {
    const t = node.nodeValue;
    if (!t || !RE.test(t)) return;
    RE.lastIndex = 0;
    const parent = node.parentNode;
    if (!parent || SKIP.has(parent.nodeName) || parent.closest?.("[contenteditable],svg")) return;
    // Dentro de <option> no se puede dibujar: se quita el emoji
    if (parent.nodeName === "OPTION" || parent.nodeName === "OPTGROUP") {
      node.nodeValue = t.replace(RE, (m) => (known(base(m)) ? "" : m)).replace(/^\s+/, "");
      return;
    }
    let html = "", last = 0, changed = false;
    const escT = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    t.replace(RE, (m, off) => {
      const ch = base(m);
      if (!known(ch)) return m;
      html += escT(t.slice(last, off)) + svgFor(ch);
      last = off + m.length; changed = true;
      return m;
    });
    if (!changed) return;
    html += escT(t.slice(last));
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    parent.replaceChild(tpl.content, node);
  }

  function fixAttrs(el) {
    for (const a of ["title", "aria-label", "placeholder", "data-tip"]) {
      const v = el.getAttribute?.(a);
      if (v && RE.test(v)) { RE.lastIndex = 0; el.setAttribute(a, v.replace(RE, (m) => (known(base(m)) ? "" : m)).replace(/^\s+/, "")); }
      RE.lastIndex = 0;
    }
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (SKIP.has(root.nodeName) || root.id === "vi-sprite") return; fixAttrs(root); }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === 1 && (SKIP.has(n.nodeName) || n.nodeName === "svg") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    const texts = [];
    let n;
    while ((n = tw.nextNode())) { if (n.nodeType === 3) texts.push(n); else fixAttrs(n); }
    texts.forEach(fixText);
  }

  function start() {
    injectSprite(document);
    walk(document.body);
    let queue = new Set(), scheduled = false;
    const flush = () => { scheduled = false; const q = queue; queue = new Set(); q.forEach((x) => { if (x.isConnected) walk(x); }); };
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "characterData") queue.add(m.target);
        else if (m.type === "attributes") fixAttrs(m.target);
        else m.addedNodes.forEach((x) => queue.add(x));
      }
      if (!scheduled) { scheduled = true; requestAnimationFrame(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["title", "aria-label", "placeholder"] });
    // El título de la pestaña no admite iconos
    document.title = document.title.replace(RE, (m) => (known(base(m)) ? "" : m)).trim();
  }

  // Para documentos aparte (informe que se imprime): VVIcons.apply(doc)
  window.VVIcons = {
    apply(doc) {
      try {
        injectSprite(doc);
        const st = doc.createElement("style"); st.textContent = CSS + ":root{--vi-color:#111;--vi-glow:none}"; doc.head.appendChild(st);
        const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        const list = []; let x; while ((x = w.nextNode())) list.push(x);
        list.forEach((node) => {
          const t = node.nodeValue; if (!RE.test(t)) return; RE.lastIndex = 0;
          if (!node.parentNode || SKIP.has(node.parentNode.nodeName)) return;
          const html = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(RE, (m) => (known(base(m)) ? svgFor(base(m)) : m));
          const tpl = doc.createElement("template"); tpl.innerHTML = html; node.parentNode.replaceChild(tpl.content, node);
        });
      } catch (_) {}
    }
  };

  // Estilo "neón fino": trazo fino con halo suave, blanco en tema noche y negro en tema día
  const CSS = `
  .vi { width: 1.15em; height: 1.15em; vertical-align: -0.2em; flex: none; display: inline-block;
        fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round;
        color: var(--vi-color, currentColor); filter: var(--vi-glow); overflow: visible; }
  .vi .vi-fill, .vi use { }
  .vi-dot { stroke: none; fill: currentColor; filter: none; width: .85em; height: .85em; vertical-align: -0.05em; }
  #vi-sprite .vi-fill { fill: currentColor; }
  :root, html[data-theme="light"] { --vi-color: #0b0f14; --vi-glow: drop-shadow(0 0 1.2px rgba(0,0,0,.28)); }
  html[data-theme="dark"] { --vi-color: #ffffff; --vi-glow: drop-shadow(0 0 1.5px rgba(255,255,255,.85)) drop-shadow(0 0 4px rgba(255,255,255,.45)); }
  @media print { :root, html[data-theme="light"] { --vi-color: #111; --vi-glow: none; } }
  `;
  const style = document.createElement("style");
  style.id = "vi-style";
  style.textContent = CSS;
  (document.head || document.documentElement).appendChild(style);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
