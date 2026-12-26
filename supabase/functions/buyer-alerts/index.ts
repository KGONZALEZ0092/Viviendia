// Viviendia · Avisos por email
// 1) Compradores de los agentes que han aceptado recibir avisos (crm_buyers).
// 2) Búsquedas guardadas en el portal con el aviso por email activado (saved_searches).
// 3) Anuncios seguidos que han bajado de precio (price_watches).
// Busca los anuncios publicados desde el último aviso y envía un email con los que encajan.
// Se ejecuta programada (ver AVISOS.md). Secretos (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   clave de Resend (https://resend.com)
//   ALERT_FROM       remitente verificado, p. ej. "Viviendia <avisos@tudominio.es>"
//   SITE_URL         dirección de la web, p. ej. https://kgonzalez0092.github.io/Viviendia/
//   CRON_SECRET      contraseña larga inventada; la programación la envía en la cabecera x-cron-secret
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase automáticamente.
import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const MAX_PER_EMAIL = 10;

type Buyer = {
  id: string; owner_id: string; name: string; email: string; op: string; type: string; zones: string;
  max_price: number | null; min_area: number | null; min_rooms: number | null;
  alert_consent_at: string | null; last_alert_at: string | null; unsub_token: string;
};
type Listing = {
  id: string; created_at: string; op: string; type: string; title: string; city: string; province: string;
  display_address: string; price: number; area: number; rooms: number; baths: number; extras: string[] | null;
  lat: number; lng: number; photos: string[] | null; owner_id: string;
};
type Saved = {
  id: string; user_id: string; name: string; op: string; type: string; created_at: string;
  filters: { pmin?: number; pmax?: number; amin?: number; rooms?: number; baths?: number; extras?: string[] } | null;
  polygon: [number, number][] | null; bbox: [number, number, number, number] | null; last_alert_at: string | null; unsub_token: string;
};

function pointInPoly(lat: number, lng: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Misma lógica que listingMatchesSearch() en index.html
function matchesSaved(s: Saved, l: Listing): boolean {
  if (l.op !== s.op) return false;
  if (s.type && s.type !== "all" && l.type !== s.type) return false;
  const f = s.filters || {};
  const price = Number(l.price) || 0, area = Number(l.area) || 0;
  if (f.pmin && price < f.pmin) return false;
  if (f.pmax && price > f.pmax) return false;
  if (f.amin && area < f.amin) return false;
  if (f.rooms && (Number(l.rooms) || 0) < f.rooms) return false;
  if (f.baths && (Number(l.baths) || 0) < f.baths) return false;
  if (f.extras?.length && !f.extras.every((x) => (l.extras || []).includes(x))) return false;
  if (s.polygon && s.polygon.length > 2) return pointInPoly(l.lat, l.lng, s.polygon);
  if (s.bbox) { const [so, w, n, e] = s.bbox; return l.lat >= so && l.lat <= n && l.lng >= w && l.lng <= e; }
  return true;
}

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function matches(b: Buyer, l: Listing): boolean {
  if (l.op !== (b.op || "comprar")) return false;
  if (b.type && b.type !== "Cualquiera" && l.type !== b.type) return false;
  if (b.max_price && Number(l.price) > Number(b.max_price)) return false;
  if (b.min_area && Number(l.area) < Number(b.min_area)) return false;
  if (b.min_rooms && (l.rooms || 0) < b.min_rooms) return false;
  const zones = String(b.zones || "").split(",").map(norm).filter(Boolean);
  if (zones.length) {
    const hay = norm(`${l.city} ${l.province} ${l.display_address}`);
    if (!zones.some((z) => hay.includes(z))) return false;
  }
  return true;
}

function emailHtml(b: Pick<Buyer, "name">, list: Listing[], agent: Record<string, string> | null, site: string, unsub: string, searchName = "") {
  const color = agent?.color && /^#[0-9a-f]{6}$/i.test(agent.color) ? agent.color : "#15803d";
  const who = agent?.agency || agent?.name || "Viviendia";
  const items = list.map((l) => {
    const url = `${site}?anuncio=${encodeURIComponent(l.id)}`;
    const photo = l.photos?.[0] && /^https:\/\//.test(l.photos[0]) ? l.photos[0] : "";
    return `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;">
      ${photo ? `<a href="${esc(url)}"><img src="${esc(photo)}" width="140" style="float:left;margin-right:12px;border-radius:8px;max-height:100px;object-fit:cover;" alt=""></a>` : ""}
      <a href="${esc(url)}" style="color:#0f172a;font-weight:700;text-decoration:none;font-size:15px;">${esc(l.title)}</a><br>
      <span style="color:${color};font-weight:800;font-size:17px;">${fmt(l.price)} €${l.op === "alquilar" ? "/mes" : ""}</span><br>
      <span style="color:#64748b;font-size:13px;">${fmt(l.area)} m²${l.rooms ? ` · ${l.rooms} hab.` : ""} · ${esc(l.city || l.display_address)}</span>
    </td></tr>`;
  }).join("");
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 10px;">
  <table width="100%" style="max-width:600px;background:#fff;border-radius:12px;" cellpadding="0" cellspacing="0">
    <tr><td style="padding:18px 22px;border-bottom:3px solid ${color};font-size:18px;font-weight:800;color:${color};">${esc(who)}</td></tr>
    <tr><td style="padding:18px 22px;color:#0f172a;font-size:15px;">
      Hola${b.name ? ` ${esc(String(b.name).split(" ")[0])}` : ""},<br><br>
      Han entrado ${list.length === 1 ? "un inmueble nuevo que encaja" : `${list.length} inmuebles nuevos que encajan`} con ${searchName ? `tu búsqueda «${esc(searchName)}»` : "lo que buscas"}:
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;">${items}</table>
      <p style="margin-top:16px;">${searchName ? "Abre el anuncio y pulsa «💬 Contactar» para escribir al anunciante." : `Si alguno te interesa, responde a este email${agent?.phone ? ` o llama al ${esc(agent.phone)}` : ""} y organizamos una visita.`}</p>
      ${agent ? `<p style="margin:0;">${esc(agent.name)}${agent.agency && agent.name ? `<br>${esc(agent.agency)}` : ""}</p>` : ""}
    </td></tr>
    <tr><td style="padding:12px 22px;color:#94a3b8;font-size:11px;">
      ${searchName ? "Recibes este email porque guardaste esta búsqueda en Viviendia con el aviso por email activado." : `Recibes este email porque pediste a ${esc(who)} que te avisara de inmuebles que encajen con tu búsqueda.`}
      <a href="${esc(unsub)}" style="color:#64748b;">Darme de baja</a> · <a href="${esc(site)}privacidad.html" style="color:#64748b;">Privacidad</a>
    </td></tr>
  </table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  const secret = env("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("No autorizado", { status: 401 });
  for (const k of ["RESEND_API_KEY", "ALERT_FROM", "SITE_URL"]) if (!env(k)) return new Response(`Falta el secreto ${k}`, { status: 500 });

  const site = env("SITE_URL").replace(/\/?$/, "/");
  const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const dry = new URL(req.url).searchParams.get("dry") === "1";

  const { data: buyers, error: be } = await sb.from("crm_buyers")
    .select("id, owner_id, name, email, op, type, zones, max_price, min_area, min_rooms, alert_consent_at, last_alert_at, unsub_token")
    .eq("alert_email", true).neq("email", "");
  if (be) return new Response(`Error leyendo compradores: ${be.message}`, { status: 500 });
  // Las búsquedas guardadas son opcionales: si la tabla aún no existe, se siguen enviando los avisos de compradores
  const { data: searches } = await sb.from("saved_searches")
    .select("id, user_id, name, op, type, created_at, filters, polygon, bbox, last_alert_at, unsub_token").eq("alert_email", true);
  const { data: watches } = await sb.from("price_watches")
    .select("id, user_id, listing_id, price_at, notified_price, unsub_token").eq("alert_email", true).limit(5000);
  if (!buyers?.length && !searches?.length && !watches?.length) return Response.json({ buyers: 0, searches: 0, watches: 0, sent: 0 });

  const day = new Date(Date.now() - 86400000).toISOString();
  const since = [...(buyers || []).map((b) => b.last_alert_at || b.alert_consent_at || day), ...(searches || []).map((s) => s.last_alert_at || s.created_at || day)]
    .reduce((m, t) => (t < m ? t : m), new Date().toISOString());
  const { data: listings, error: le } = await sb.from("listings")
    .select("id, created_at, op, type, title, city, province, display_address, price, area, rooms, baths, extras, lat, lng, photos, owner_id")
    .eq("status", "published").gt("created_at", since).order("created_at", { ascending: false }).limit(1000);
  if (le) return new Response(`Error leyendo anuncios: ${le.message}`, { status: 500 });

  const owners = [...new Set((buyers || []).map((b) => b.owner_id))];
  const { data: profiles } = await sb.from("agent_profiles").select("user_id, name, agency, phone, email, color").in("user_id", owners);
  const profileOf = (id: string) => (profiles || []).find((p) => p.user_id === id) || null;

  const now = new Date().toISOString();
  const result: Array<Record<string, unknown>> = [];
  for (const b of (buyers || []) as Buyer[]) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) continue;
    const from = b.last_alert_at || b.alert_consent_at || new Date(Date.now() - 86400000).toISOString();
    const list = ((listings || []) as Listing[]).filter((l) => l.created_at > from && matches(b, l)).slice(0, MAX_PER_EMAIL);
    if (!list.length) continue;
    const agent = profileOf(b.owner_id);
    const unsub = `${site}baja.html?t=${encodeURIComponent(b.unsub_token)}`;
    const subject = list.length === 1 ? `Nuevo inmueble: ${list[0].title}` : `${list.length} inmuebles nuevos que encajan con tu búsqueda`;
    if (dry) { result.push({ buyer: b.id, would_send: list.length }); continue; }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env("ALERT_FROM"), to: [b.email], subject,
        reply_to: agent?.email && agent.email.includes("@") ? agent.email : undefined,
        html: emailHtml(b, list, agent, site, unsub),
        headers: { "List-Unsubscribe": `<${unsub}>` }
      })
    });
    if (!res.ok) { result.push({ buyer: b.id, error: `${res.status} ${await res.text()}`.slice(0, 300) }); continue; }
    await sb.from("crm_buyers").update({ last_alert_at: now }).eq("id", b.id);
    await sb.from("crm_events").insert({
      owner_id: b.owner_id, kind: "email", buyer_id: b.id, done: true,
      title: `Aviso automático con ${list.length} inmueble${list.length === 1 ? "" : "s"}`, text: list.map((l) => l.title).join(", ").slice(0, 3900)
    });
    result.push({ buyer: b.id, sent: list.length });
  }

  // Búsquedas guardadas del portal (email de la cuenta del usuario)
  for (const s of (searches || []) as Saved[]) {
    const from = s.last_alert_at || s.created_at;
    const list = ((listings || []) as Listing[]).filter((l) => l.created_at > from && l.owner_id !== s.user_id && matchesSaved(s, l)).slice(0, MAX_PER_EMAIL);
    if (!list.length) continue;
    const { data: u } = await sb.auth.admin.getUserById(s.user_id);
    const email = u?.user?.email || "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) continue;
    const unsub = `${site}baja.html?s=${encodeURIComponent(s.unsub_token)}`;
    const subject = list.length === 1 ? `Nuevo en «${s.name}»: ${list[0].title}` : `${list.length} anuncios nuevos en «${s.name}»`;
    if (dry) { result.push({ search: s.id, would_send: list.length }); continue; }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env("ALERT_FROM"), to: [email], subject,
        html: emailHtml({ name: String(u?.user?.user_metadata?.name || "") }, list, null, site, unsub, s.name),
        headers: { "List-Unsubscribe": `<${unsub}>` }
      })
    });
    if (!res.ok) { result.push({ search: s.id, error: `${res.status} ${await res.text()}`.slice(0, 300) }); continue; }
    await sb.from("saved_searches").update({ last_alert_at: now }).eq("id", s.id);
    result.push({ search: s.id, sent: list.length });
  }
  // Bajadas de precio de anuncios seguidos: un email por usuario con todas sus bajadas
  if (watches?.length) {
    const ids = [...new Set(watches.map((w) => w.listing_id))];
    const { data: cur } = await sb.from("listings").select("id, op, title, city, display_address, price, area, rooms, photos, status").in("id", ids);
    const byId = new Map((cur || []).map((l) => [l.id, l]));
    const perUser = new Map<string, Array<{ w: typeof watches[number]; l: Record<string, any>; was: number }>>();
    for (const w of watches) {
      const l = byId.get(w.listing_id);
      if (!l || l.status !== "published") continue;
      const was = Number(w.notified_price || w.price_at);
      if (!(Number(l.price) > 0 && Number(l.price) < was)) continue;
      perUser.set(w.user_id, [...(perUser.get(w.user_id) || []), { w, l, was }]);
    }
    for (const [uid, drops] of perUser) {
      const { data: u } = await sb.auth.admin.getUserById(uid);
      const email = u?.user?.email || "";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) continue;
      if (dry) { result.push({ watch_user: uid, would_send: drops.length }); continue; }
      const unsub = `${site}baja.html?w=${encodeURIComponent(drops[0].w.unsub_token)}`;
      const rows = drops.slice(0, MAX_PER_EMAIL).map(({ l, was }) => {
        const url = `${site}?anuncio=${encodeURIComponent(l.id)}`;
        const pct = Math.round(((was - l.price) / was) * 1000) / 10;
        return `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;"><a href="${esc(url)}" style="color:#0f172a;font-weight:700;text-decoration:none;font-size:15px;">${esc(l.title)}</a><br>
          <span style="color:#94a3b8;text-decoration:line-through;">${fmt(was)} €</span> → <span style="color:#15803d;font-weight:800;font-size:17px;">${fmt(l.price)} €${l.op === "alquilar" ? "/mes" : ""}</span>
          <span style="color:#15803d;font-weight:700;"> (−${String(pct).replace(".", ",")} %)</span><br><span style="color:#64748b;font-size:13px;">${esc(l.city || l.display_address || "")}</span></td></tr>`;
      }).join("");
      const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 10px;">
        <table width="100%" style="max-width:600px;background:#fff;border-radius:12px;" cellpadding="0" cellspacing="0">
        <tr><td style="padding:18px 22px;border-bottom:3px solid #15803d;font-size:18px;font-weight:800;color:#15803d;">Viviendia</td></tr>
        <tr><td style="padding:18px 22px;color:#0f172a;font-size:15px;">📉 ${drops.length === 1 ? "Un anuncio que sigues ha bajado de precio" : `${drops.length} anuncios que sigues han bajado de precio`}:
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;">${rows}</table></td></tr>
        <tr><td style="padding:12px 22px;color:#94a3b8;font-size:11px;">Recibes este email porque pulsaste «🔔 Avisarme si baja» en Viviendia. <a href="${esc(unsub)}" style="color:#64748b;">Dejar de seguir este anuncio</a> · <a href="${esc(site)}privacidad.html" style="color:#64748b;">Privacidad</a></td></tr>
        </table></td></tr></table></body></html>`;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env("ALERT_FROM"), to: [email], subject: drops.length === 1 ? `📉 Ha bajado de precio: ${drops[0].l.title}` : `📉 ${drops.length} anuncios que sigues han bajado de precio`, html, headers: { "List-Unsubscribe": `<${unsub}>` } })
      });
      if (!res.ok) { result.push({ watch_user: uid, error: `${res.status} ${await res.text()}`.slice(0, 300) }); continue; }
      for (const { w, l } of drops) await sb.from("price_watches").update({ notified_price: l.price }).eq("id", w.id);
      result.push({ watch_user: uid, sent: drops.length });
    }
  }
  return Response.json({ buyers: buyers?.length || 0, searches: searches?.length || 0, watches: watches?.length || 0, listings: listings?.length || 0, result });
});
