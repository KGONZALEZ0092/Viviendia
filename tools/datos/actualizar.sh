#!/usr/bin/env bash
# Actualización trimestral de los datos de Viviendia (precios, evolución, renta y páginas por municipio).
# Uso, desde la raíz del repositorio:  bash tools/datos/actualizar.sh
# Requiere Python 3 con xlrd. La usa la GitHub Action .github/workflows/datos-trimestrales.yml
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p work/xls
for f in 35101000 35103500; do
  curl -fsSL --retry 4 --retry-delay 10 -A "Mozilla/5.0" -o "work/xls/$f.xls" "https://cdn.transportes.gob.es/estadistica/BoletinOnline2/$f.xls"
done
python3 renta_ine.py          # renta municipal del INE  -> work/renta_municipios.json
python3 mivau.py              # valor tasado (Ministerio de Vivienda) -> work/mivau.json
python3 join.py               # -> work/precios.json, work/renta.json
cp work/precios.json work/renta.json ../../data/
python3 historico.py work/xls/35101000.xls work/xls/35103500.xls ../../data/precios.json ../../data/precios_hist.json
# Mapa de precios por municipio: se reutilizan los contornos que ya tiene data/precios_mapa.json
python3 -c "import json;g=json.load(open('../../data/precios_mapa.json'));[f['properties'].__init__({'c':f['properties']['c'],'n':f['properties']['n']}) for f in g['features']];json.dump(g,open('work/municipios.json','w'),separators=(',',':'),ensure_ascii=False)"
python3 precios_mapa.py work/municipios.json ../../data/precios_mapa.json
python3 renta_secciones.py work/ine   # renta por sección censal -> data/renta_secc/
cd ../..
python3 tools/datos/paginas_municipio.py
echo "Datos actualizados: $(python3 -c "import json;print(json.load(open('data/precios.json'))['periodo'])")"
