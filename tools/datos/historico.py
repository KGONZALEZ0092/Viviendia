"""Serie trimestral del valor tasado (MIVAU) por provincia, España y municipio (>25.000 hab.).
Uso: python historico.py <35101000.xls> <35103500.xls> data/precios.json data/precios_hist.json
Salida: {"desde":"1995T1","hasta":"2026T2","nac":[...],"prov":{"08":[...]},"muni":{"08019":["2005T1",[...]]}}
Listas trimestrales consecutivas (null donde falta el dato)."""
import xlrd, json, re, unicodedata, sys
PROV={'01':'Araba/Alava','02':'Albacete','03':'Alicante','04':'Almería','05':'Ávila','06':'Badajoz','07':'Balears (Illes)','08':'Barcelona','09':'Burgos','10':'Cáceres','11':'Cádiz','12':'Castellón','13':'Ciudad Real','14':'Córdoba','15':'Coruña (A)','16':'Cuenca','17':'Girona','18':'Granada','19':'Guadalajara','20':'Gipuzkoa','21':'Huelva','22':'Huesca','23':'Jaén','24':'León','25':'Lleida','26':'Rioja (La)','27':'Lugo','28':'Madrid','29':'Málaga','30':'Murcia','31':'Navarra','32':'Ourense','33':'Asturias','34':'Palencia','35':'Palmas (Las)','36':'Pontevedra','37':'Salamanca','38':'Santa Cruz de Tenerife','39':'Cantabria','40':'Segovia','41':'Sevilla','42':'Soria','43':'Tarragona','44':'Teruel','45':'Toledo','46':'Valencia','47':'Valladolid','48':'Bizkaia','49':'Zamora','50':'Zaragoza','51':'Ceuta','52':'Melilla'}
def norm(s):
    s=unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower().strip()
    m=re.match(r'^(.*)\(([^)]*)\)\s*$',s)
    if m: s=m.group(2)+' '+m.group(1)
    s=re.sub(r"[^a-z0-9]+",' ',s)
    toks=[t for t in s.split() if t not in ('el','la','los','las','l','les','o','a','os','as','s','de','del','d','i','y')]
    return ''.join(toks)
num=lambda v: float(v) if isinstance(v,(int,float)) or re.match(r'^-?\d+(\.\d+)?$',str(v).strip()) else None
pkeys={norm(v):k for k,v in PROV.items()}
pkeys[norm('Alicante/Alacant')]='03'; pkeys[norm('Castellón/Castelló')]='12'; pkeys[norm('Valencia/València')]='46'
pkeys[norm('Madrid (Comunidad de)')]='28'; pkeys[norm('Murcia (Región de)')]='30'; pkeys[norm('Navarra (Comunidad Foral de)')]='31'
pkeys[norm('Asturias (Principado de)')]='33'; pkeys[norm('Cantabria')]='39'; pkeys[norm('Rioja (La)')]='26'; pkeys[norm('Balears (Illes)')]='07'
pkeys[norm('Santa Cruz de')]='38'; pkeys[norm('Tenerife')]='38'; pkeys[norm('Valladodid')]='47'; pkeys[norm('Santa Cruz de Tenerife')]='38'
P_XLS, M_XLS, PRECIOS, OUT = sys.argv[1:5]
qi = lambda y, q: (y - 1995) * 4 + (q - 1)
# --- Provincias y España: hojas de 4 años x 4 trimestres (columnas 2..17)
b = xlrd.open_workbook(P_XLS); nac = {}; prov = {}
for name in b.sheet_names():
    years = [int(y) for y in re.findall(r'\d{4}', name)]
    sh = b.sheet_by_name(name)
    for r in range(14, sh.nrows):
        n = str(sh.cell_value(r, 1)).strip()
        if not n: continue
        k = 'nac' if n.upper().startswith('TOTAL NACIONAL') else pkeys.get(norm(n))
        if not k: continue
        tgt = nac if k == 'nac' else prov.setdefault(k, {})
        for yi, y in enumerate(years):
            for q in range(4):
                c = 2 + yi * 4 + q
                if c >= sh.ncols or not re.match(r'^\s*\d\s*º', str(sh.cell_value(13, c))): continue  # columnas de variación no
                v = num(sh.cell_value(r, c))
                if v is not None and qi(y, q + 1) not in tgt: tgt[qi(y, q + 1)] = round(v)
last = max(nac)
def series(d, start=0):
    return [d.get(i) for i in range(start, last + 1)]
# --- Municipios: una hoja por trimestre "T{q}A{año}"
pr = json.load(open(PRECIOS, encoding='utf-8'))
mkeys = {}
for code, row in pr['muni'].items():
    mkeys[(code[:2], norm(row[-1]))] = code
mb = xlrd.open_workbook(M_XLS); muni = {}
for name in mb.sheet_names():
    m = re.match(r'T(\d)A(\d{4})', name.strip())
    if not m: continue
    i = qi(int(m.group(2)), int(m.group(1))); sh = mb.sheet_by_name(name); cur = None
    # Cabecera: fila con «Provincia». Las hojas antiguas (2005-2006) tienen «Valor medio total» en la columna 3;
    # las recientes separan por antigüedad y el total está en la columna 5.
    hr = next(r for r in range(5, 25) if str(sh.cell_value(r, 1)).strip() == 'Provincia')
    vcol = 5 if 'Hasta cinco' in str(sh.cell_value(hr + 1, 3)) else 3
    for r in range(hr + 1, sh.nrows):
        p = str(sh.cell_value(r, 1)).strip(); mn = str(sh.cell_value(r, 2)).strip()
        if p: cur = p
        if not mn or not cur: continue
        pk_ = pkeys.get(norm(cur)); code = mkeys.get((pk_, norm(mn))) if pk_ else None
        v = num(sh.cell_value(r, vcol))
        if code and v and v >= 200: muni.setdefault(code, {})[i] = round(v)
lab = lambda i: f"{1995 + i // 4}T{i % 4 + 1}"
out = {'fuente': 'Ministerio de Vivienda y Agenda Urbana · Valor tasado medio de vivienda libre (€/m²)',
       'desde': lab(0), 'hasta': lab(last), 'nac': series(nac), 'prov': {k: series(v) for k, v in sorted(prov.items())},
       'muni': {k: [lab(min(v)), series(v, min(v))] for k, v in sorted(muni.items())}}
print('provincias', len(prov), 'municipios', len(muni), 'de', len(pr['muni']), 'hasta', lab(last), file=sys.stderr)
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
