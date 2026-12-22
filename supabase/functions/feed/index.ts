// Viviendia · Feed XML (Kyero v3) con los anuncios publicados de un agente.
// URL pública: https://<proyecto>.supabase.co/functions/v1/feed?t=<token>
// Publicar SIN verificación de JWT, porque los portales no envían cabeceras:
//   supabase functions deploy feed --no-verify-jwt
// Variables: SUPABASE_URL y SUPABASE_ANON_KEY (las pone Supabase) y SITE_URL (la web, para el enlace de cada anuncio).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) || "";
const x = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c] as string));
const TYPE: Record<string, string> = { "Piso": "apartment", "Ático": "penthouse", "Casa o chalet": "villa", "Local o nave": "commercial", "Terreno": "land" };

Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get("t") || "";
  if (!/^[0-9a-f-]{36}$/i.test(t)) return new Response("Falta el código del feed (?t=…)", { status: 400 });
  const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } });
  const { data, error } = await sb.rpc("feed_listings", { p_token: t });
  if (error) return new Response("Error al leer los anuncios", { status: 500 });
  const site = (env("SITE_URL") || "https://kgonzalez0092.github.io/Viviendia/").replace(/\/?$/, "/");
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const props = (data || []).map((l: Record<string, any>) => {
    const extras: string[] = l.extras || [];
    const imgs: string[] = (l.photos || []).filter((u: string) => /^https:\/\//.test(u)).slice(0, 50);
    return `  <property>
    <id>${x(l.id)}</id>
    <date>${x(String(l.updated_at || l.created_at || now).slice(0, 19).replace("T", " "))}</date>
    <ref>${x(l.id)}</ref>
    <price>${Math.round(Number(l.price) || 0)}</price>
    <currency>EUR</currency>
    <price_freq>${l.op === "alquilar" ? "month" : "sale"}</price_freq>
    <new_build>0</new_build>
    <type>${x(TYPE[l.type] || "apartment")}</type>
    <town>${x(l.city)}</town>
    <province>${x(l.province)}</province>
    <country>Spain</country>
    <location>
      <latitude>${Number(l.lat || 0).toFixed(5)}</latitude>
      <longitude>${Number(l.lng || 0).toFixed(5)}</longitude>
    </location>
    <location_detail>${x(l.display_address)}</location_detail>
    <beds>${Number(l.rooms) || 0}</beds>
    <baths>${Number(l.baths) || 0}</baths>
    <pool>${extras.some((e) => /piscina/i.test(e)) ? 1 : 0}</pool>
    <surface_area>
      <built>${Math.round(Number(l.area) || 0)}</built>
    </surface_area>
    <url>
      <es>${x(`${site}?anuncio=${encodeURIComponent(l.id)}`)}</es>
    </url>
    <title>
      <es>${x(l.title)}</es>
    </title>
    <desc>
      <es>${x(l.description)}</es>
    </desc>
    <features>
${extras.map((e) => `      <feature>${x(e)}</feature>`).join("\n")}
    </features>
    <images>
${imgs.map((u, i) => `      <image id="${i + 1}">\n        <url>${x(u)}</url>\n      </image>`).join("\n")}
    </images>
  </property>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<root>\n  <kyero>\n    <feed_version>3</feed_version>\n  </kyero>\n${props.join("\n")}\n</root>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
});
