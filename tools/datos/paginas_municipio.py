"""Genera páginas estáticas por municipio para buscadores (zonas/*.html), su índice y sitemap.xml.

Uso (desde la raíz del repositorio):
    python3 tools/datos/paginas_municipio.py [URL_BASE]

Solo se crean páginas para municipios con dato propio de precio (valor tasado oficial o estimación
a partir del alquiler oficial), para no publicar páginas vacías. Todos los datos salen de data/*.json.
"""
import html
import json
import math
import os
import re
import sys
import unicodedata

BASE = (sys.argv[1] if len(sys.argv) > 1 else "https://kgonzalez0092.github.io/Viviendia/").rstrip("/") + "/"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = lambda f: json.load(open(os.path.join(ROOT, "data", f), encoding="utf-8"))
OUT = os.path.join(ROOT, "zonas")

mapa = D("precios_mapa.json")
hist = D("precios_hist.json")
alq = D("alquiler.json")
renta = D("renta.json")
ibi = D("ibi.json")
radon = D("radon_cte.json")
precios = D("precios.json")

PROV = {k: v[-1] for k, v in precios["prov"].items()}
for k, v in alq["prov"].items():
    PROV.setdefault(k, v.get("n", k))

e = html.escape


def slug(t):
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def eur(v):
    return f"{round(v):,}".replace(",", ".") + " €"


def dec(v, n=1):
    return f"{v:.{n}f}".replace(".", ",")


def pct(v):
    return ("+" if v > 0 else "") + dec(v) + " %"


def centroid(geom):
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    best, area = None, -1
    for p in polys:
        ring = p[0]
        a = abs(sum(ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1] for i in range(len(ring) - 1))) / 2
        if a > area:
            best, area = ring, a
    xs = [c[0] for c in best]
    ys = [c[1] for c in best]
    return (min(ys) + max(ys)) / 2, (min(xs) + max(xs)) / 2


def series_for(code):
    """Serie trimestral de valor tasado: la del municipio si existe, si no la de la provincia."""
    m = hist.get("muni", {}).get(code)
    if m:
        y0, q0 = int(m[0][:4]), int(m[0][-1])
        return m[1], y0, q0, True
    p = hist["prov"].get(code[:2])
    if p:
        return p, int(hist["desde"][:4]), int(hist["desde"][-1]), False
    return None, None, None, False


def annual(series, y0, q0):
    out = {}
    for i, v in enumerate(series):
        if not v:
            continue
        q = q0 - 1 + i
        y = y0 + q // 4
        out.setdefault(y, []).append(v)
    return {y: sum(v) / len(v) for y, v in out.items() if len(v) >= 2 or y == max(out)}


def svg_chart(years):
    ys = sorted(years)
    if len(ys) < 3:
        return ""
    vals = [years[y] for y in ys]
    lo, hi = min(vals), max(vals)
    W, H, P = 640, 200, 34
    x = lambda i: P + i * (W - 2 * P) / (len(ys) - 1)
    yv = lambda v: H - P - (v - lo) / ((hi - lo) or 1) * (H - 2 * P)
    pts = " ".join(f"{x(i):.0f},{yv(v):.0f}" for i, v in enumerate(vals))
    labels = "".join(f'<text x="{x(i):.0f}" y="{H - 10}" text-anchor="middle">{y}</text>' for i, y in enumerate(ys) if i % max(1, len(ys) // 7) == 0 or i == len(ys) - 1)
    return (f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="Evolución del valor tasado en €/m²">'
            f'<text x="{P}" y="16">{eur(hi)}/m²</text><text x="{P}" y="{H - 26}">{eur(lo)}/m²</text>'
            f'<polyline points="{pts}" fill="none" stroke="#15803d" stroke-width="3" stroke-linejoin="round"/>{labels}</svg>')


feats = [f for f in mapa["features"] if f["properties"].get("k") in ("o", "e")]
info = {}
for f in feats:
    p = f["properties"]
    lat, lng = centroid(f["geometry"])
    info[p["c"]] = {"code": p["c"], "name": p["n"], "v": p["v"], "k": p["k"], "lat": lat, "lng": lng, "slug": f"{slug(p['n'])}-{p['c']}"}


def near(code, n=8):
    a = info[code]
    d = sorted((((b["lat"] - a["lat"]) ** 2 + ((b["lng"] - a["lng"]) * math.cos(math.radians(a["lat"]))) ** 2), c) for c, b in info.items() if c != code)
    return [info[c] for _, c in d[:n]]


CSS = """:root{--g:#15803d;--ink:#0f172a;--mute:#475569;--line:#e2e8f0;--bg:#f8fafc}*{box-sizing:border-box}
body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg)}a{color:var(--g)}
.in{max-width:960px;margin:0 auto;padding:0 18px}header{background:#fff;border-bottom:1px solid var(--line)}
header .in{display:flex;justify-content:space-between;align-items:center;height:58px}.brand{display:inline-flex;align-items:center;gap:6px;font-weight:900;font-size:1.2rem;color:var(--g);text-decoration:none}.brand svg{width:22px;height:22px;flex:0 0 auto;filter:none!important}header a{white-space:nowrap}
h1{font-size:clamp(1.6rem,4vw,2.4rem);line-height:1.15;margin:28px 0 6px;letter-spacing:-.02em}.lead{color:var(--mute);margin:0 0 18px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:16px 0}
.k{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px}.k small{display:block;color:var(--mute);font-size:.8rem}.k b{font-size:1.5rem}
.k em{display:block;font-style:normal;color:var(--mute);font-size:.78rem}.up{color:#b91c1c}.down{color:#15803d}
section{background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px 18px;margin:14px 0}h2{font-size:1.2rem;margin:0 0 8px}
section svg{width:100%;height:auto}section svg text{font-size:12px;fill:#64748b}table{width:100%;border-collapse:collapse;font-size:.92rem}td{padding:6px 4px;border-bottom:1px solid var(--line)}td:last-child{text-align:right;font-weight:700}
.btn{display:inline-block;background:var(--g);color:#fff;text-decoration:none;font-weight:800;border-radius:12px;padding:11px 18px;margin:4px 6px 4px 0}.btn.o{background:#fff;color:var(--g);border:2px solid var(--g)}
.near{display:flex;flex-wrap:wrap;gap:8px}.near a{background:#f1f5f9;border-radius:999px;padding:4px 12px;text-decoration:none;font-size:.9rem}
.note{color:var(--mute);font-size:.82rem}footer{color:var(--mute);font-size:.82rem;padding:24px 0 40px}
.prov{columns:3 220px}.prov a{display:block;text-decoration:none;padding:2px 0}@media(max-width:600px){.prov{columns:2}.prov a{font-size:.92rem;padding:3px 0}section{padding:14px}h1{margin-top:20px}.kpis{grid-template-columns:1fr 1fr;gap:8px}.k{padding:11px}.k b{font-size:1.2rem}.k em{font-size:.72rem}}"""


def page(m):
    code, name = m["code"], m["name"]
    prov = PROV.get(code[:2], "")
    ser, y0, q0, own = series_for(code)
    years = annual(ser, y0, q0) if ser else {}
    last_y = max(years) if years else None
    ch = lambda n: (years[last_y] / years[last_y - n] - 1) * 100 if last_y and (last_y - n) in years and years[last_y - n] else None
    c1, c5, c10 = ch(1), ch(5), ch(10)
    a = alq["muni"].get(code)
    r = renta["muni"].get(code)
    ib = ibi["m"].get(code)
    rz = radon["muni"].get(code)
    off = m["k"] == "o"
    v = m["v"]
    rent_m2 = a.get("vc") if a else None
    yield_b = (rent_m2 * 12 / v * 100) if rent_m2 and v else None
    title = f"Vivienda en {name} ({prov}): precio del m², alquiler y datos de la zona"
    desc = (f"Precio de la vivienda en {name}: {'' if off else '≈ '}{eur(v)}/m²"
            + (f", alquiler {dec(rent_m2)} €/m² al mes" if rent_m2 else "")
            + (f", {pct(c1)} en un año" if c1 is not None else "")
            + ". Evolución, IBI, radón, renta y anuncios en Viviendia.")
    url = f"{BASE}zonas/{m['slug']}.html"
    mapa_url = f"{BASE}index.html#zona={m['lat']:.5f},{m['lng']:.5f},14"
    kp = [f'<div class="k"><small>Precio de la vivienda</small><b>{"" if off else "≈ "}{eur(v)}/m²</b><em>{"Valor tasado medio · Ministerio de Vivienda" if off else "Estimación con el alquiler oficial del municipio"}</em></div>']
    if c1 is not None:
        kp.append(f'<div class="k"><small>Variación en un año</small><b class="{"up" if c1 > 0 else "down"}">{pct(c1)}</b><em>{"del municipio" if own else f"media de la provincia de {e(prov)}"}</em></div>')
    if rent_m2:
        kp.append(f'<div class="k"><small>Alquiler</small><b>{dec(rent_m2)} €/m²·mes</b><em>Pisos · típico {eur(a["mc"])}/mes · {a["y"]}</em></div>')
    if yield_b:
        kp.append(f'<div class="k"><small>Rentabilidad bruta</small><b>{dec(yield_b)} %</b><em>Alquiler anual ÷ precio de compra</em></div>')
    rows = []
    if c5 is not None:
        rows.append(("Variación en 5 años", pct(c5)))
    if c10 is not None:
        rows.append(("Variación en 10 años", pct(c10)))
    if a and a.get("vu"):
        rows.append(("Alquiler de casas (unifamiliares)", f"{dec(a['vu'])} €/m²·mes · {eur(a['mu'])}/mes"))
    if r:
        rows.append(("Renta media por hogar (INE)", f"{eur(r[0])} al año"))
        rows.append(("Renta media por persona (INE)", f"{eur(r[1])} al año"))
    if ib:
        rows.append(("Tipo del IBI urbano", f"{dec(ib[0], 3)} % · revisión catastral {ib[1]}"))
        rows.append(("IBI de una vivienda de 90 m² (aprox.)", eur(0.5 * v * 90 * 0.6 * ib[0] / 100) + " al año"))
    if rz is not None:
        rows.append(("Zona de radón (CTE)", {0: "Sin zona: no requiere protección", 1: "Zona I: barrera de protección", 2: "Zona II: barrera y ventilación o despresurización"}.get(rz, str(rz))))
    nb = near(code)
    ld = {"@context": "https://schema.org", "@type": "Place", "name": name, "address": {"@type": "PostalAddress", "addressLocality": name, "addressRegion": prov, "addressCountry": "ES"},
          "geo": {"@type": "GeoCoordinates", "latitude": round(m["lat"], 5), "longitude": round(m["lng"], 5)}, "url": url}
    return f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)} · Viviendia</title><meta name="description" content="{e(desc)}"><link rel="canonical" href="{url}">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{url}">
<link rel="icon" href="../icons/icon-192.png"><link rel="stylesheet" href="zonas.css">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script></head>
<body><header><div class="in"><a class="brand" href="../index.html"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;filter:drop-shadow(0 0 2px rgba(255,255,255,.5))"><path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/></svg> Viviendia</a><a href="index.html">Todos los municipios</a></div></header>
<main class="in"><h1>Vivienda en {e(name)}</h1><p class="lead">{e(prov)} · precio del metro cuadrado, alquiler, evolución y datos oficiales de la zona.</p>
<div class="kpis">{''.join(kp)}</div>
<p><a class="btn" href="{mapa_url}">Ver anuncios en {e(name)}</a><a class="btn o" href="{BASE}index.html#data={m['lat']:.6f},{m['lng']:.6f}">Datos catastrales en el mapa</a></p>
{f'<section><h2>Evolución del precio{"" if own else f" (provincia de {e(prov)})"}</h2>{svg_chart(years)}<p class="note">Valor tasado medio de vivienda libre, media anual. Fuente: Ministerio de Vivienda y Agenda Urbana.</p></section>' if len(years) >= 3 else ''}
{f'<section><h2>Más datos de {e(name)}</h2><table>{"".join(f"<tr><td>{e(k)}</td><td>{e(val)}</td></tr>" for k, val in rows)}</table></section>' if rows else ''}
<section><h2>Municipios cercanos</h2><div class="near">{''.join(f'<a href="{n["slug"]}.html">{e(n["name"])} · {"" if n["k"] == "o" else "≈"}{eur(n["v"])}/m²</a>' for n in nb)}</div></section>
<p class="note">Datos públicos: Ministerio de Vivienda y Agenda Urbana (valor tasado y alquiler), INE (renta), Ministerio de Hacienda (IBI), CTE DB HS-6 (radón). Valores orientativos: no son una tasación oficial. Actualizado: {e(precios.get('periodo', ''))}.</p>
</main><footer class="in"><a href="../index.html">Viviendia</a> · <a href="../privacidad.html">Privacidad</a> · <a href="../aviso-legal.html">Aviso legal</a></footer></body></html>
"""


os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.endswith(".html"):
        os.remove(os.path.join(OUT, f))
open(os.path.join(OUT, "zonas.css"), "w", encoding="utf-8").write(CSS)
for m in info.values():
    open(os.path.join(OUT, m["slug"] + ".html"), "w", encoding="utf-8").write(page(m))

byprov = {}
for m in info.values():
    byprov.setdefault(m["code"][:2], []).append(m)
idx = "".join(f'<section><h2>{e(PROV.get(p, p))}</h2><div class="prov">{"".join(f"<a href={chr(34)}{m["slug"]}.html{chr(34)}>{e(m["name"])}</a>" for m in sorted(ms, key=lambda x: slug(x["name"])))}</div></section>'
              for p, ms in sorted(byprov.items(), key=lambda x: slug(PROV.get(x[0], x[0]))))
open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Precio de la vivienda por municipio en España · Viviendia</title><meta name="description" content="Precio del m², alquiler y datos de {len(info)} municipios de España con datos oficiales.">
<link rel="canonical" href="{BASE}zonas/index.html"><link rel="stylesheet" href="zonas.css"></head>
<body><header><div class="in"><a class="brand" href="../index.html"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;filter:drop-shadow(0 0 2px rgba(255,255,255,.5))"><path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/></svg> Viviendia</a></div></header>
<main class="in"><h1>Precio de la vivienda por municipio</h1><p class="lead">{len(info)} municipios con datos oficiales de precio y alquiler.</p>{idx}</main></body></html>
""")
urls = [f"{BASE}index.html", f"{BASE}precios.html", f"{BASE}zonas/index.html"] + [f"{BASE}zonas/{m['slug']}.html" for m in info.values()]
open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8").write(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + "".join(f"<url><loc>{e(u)}</loc></url>\n" for u in urls) + "</urlset>\n")
print(len(info), "páginas")
