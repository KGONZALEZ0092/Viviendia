#!/usr/bin/env python3
"""Renta media por sección censal (INE, Atlas de Distribución de Renta de los Hogares).

Descarga las tablas provinciales «Indicadores de renta media y mediana» (operación 353)
y guarda, por provincia, la renta neta media por hogar y por persona del último año:
  data/renta_secc/PP.json  ->  {"y": 2024, "s": {"0800301001": [hogar, persona], ...}}
Uso: python3 tools/datos/renta_secciones.py [carpeta_temporal]
"""
import csv, io, json, os, sys, time, urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "data", "renta_secc")
TMP = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, ".tmp_ine")
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)

def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=180) as r:
                return r.read()
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(5 * (i + 1))

tablas = json.loads(get("https://servicios.ine.es/wstempus/js/ES/TABLAS_OPERACION/353"))
ids = [t["Id"] for t in tablas if t["Nombre"].strip() == "Indicadores de renta media y mediana"]
print(len(ids), "tablas")
def num(s):
    s = s.strip().replace(".", "").replace(",", ".")
    try: return float(s) if s and s != "." else None
    except ValueError: return None
total = 0
for tid in ids:
    path = os.path.join(TMP, f"{tid}.csv")
    if not os.path.exists(path):
        open(path, "wb").write(get(f"https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/{tid}.csv"))
    rows = csv.reader(io.StringIO(open(path, encoding="utf-8-sig").read()), delimiter=";")
    header = next(rows, [])
    if len(header) != 6 or "Secciones" not in header[2]: continue  # otra tabla del INE en la misma carpeta
    best = {}
    for row in rows:
        if len(row) != 6: continue
        mun, dis, sec, ind, per, val = row
        if not sec.strip() or ind not in ("Renta neta media por hogar", "Renta neta media por persona"): continue
        code = sec.split(" ")[0]
        v = num(val)
        if v is None or not per.isdigit(): continue
        d = best.setdefault(code, {})
        k = "h" if "hogar" in ind else "p"
        if int(per) >= d.get(k + "y", 0): d[k], d[k + "y"] = v, int(per)
    if not best: continue
    prov = next(iter(best))[:2]
    year = max(max(d.get("hy", 0), d.get("py", 0)) for d in best.values())
    s = {c: [round(d["h"]) if d.get("h") else None, round(d["p"]) if d.get("p") else None] for c, d in best.items() if d.get("hy") == year}
    json.dump({"y": year, "s": s}, open(os.path.join(OUT, f"{prov}.json"), "w"), separators=(",", ":"))
    total += len(s); print(tid, prov, year, len(s))
print("secciones:", total)
