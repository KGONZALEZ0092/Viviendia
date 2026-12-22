# Datos estáticos de Viviendia Data

Los archivos de `data/` se generan con estos scripts a partir de fuentes oficiales.
Se ejecutan a mano (Python 3 con `shapely`, `pyproj`, `pyogrio`, `xlrd`) desde esta carpeta;
los intermedios se guardan en `work/` (no se sube).

| Archivo | Fuente | Script | Actualización |
|---|---|---|---|
| `data/radon/` | CSN, mapa del potencial de radón (FileGDB «Descargar datos como shapefile», sede.csn.gob.es) | `radon_tiles.py <geojson en EPSG:4326> ../../data/radon 0.0006` | Cuando el CSN publique otra versión |
| `data/precios.json` | Ministerio de Vivienda, valor tasado medio de vivienda libre: `35103500.xls` (municipios > 25.000 hab.) y `35101000.xls` (provincias) en cdn.transportes.gob.es | `mivau.py` → `join.py` | Trimestral |
| `data/renta.json` | INE, Atlas de Distribución de Renta de los Hogares (operación 353) | `renta_ine.py` → `join.py` | Anual |
| `data/alquiler.json`, `data/alquiler/` | Ministerio de Vivienda, SERPAVI: libro `bd_SERPAVI_2011-2024` y secciones censales `SECC_CE_20210101_INE_WM.zip` (cdn.mivau.gob.es) | `alquiler_extract.py <xlsx> work/alq.json` → `alquiler_tiles.py <shp> work/alq.json ../../data/alquiler 0.0002` | Anual |
| `data/radon_cte.json` | BOE, Real Decreto 732/2019 (CTE DB HS-6, Apéndice B) | `pdftotext -layout` del PDF → `radon_cte_parse.py <txt> <línea inicio> <línea fin> work/zonas.json` → `radon_cte_match.py <xlsx SERPAVI> work/zonas.json work/radon_cte.json work/renta_municipios.json` | Si se modifica el Apéndice B |
| `data/precios_mapa.json` | Contornos de los 8.131 municipios (unión de las secciones censales del SERPAVI) con el valor tasado oficial (> 25.000 hab.), una estimación con el alquiler oficial para el resto y, si no hay alquiler, la media provincial | `municipios_contornos.py <shp secciones> work/municipios.json 0.002` → `precios_mapa.py work/municipios.json ../../data/precios_mapa.json` | Trimestral (con `precios.json`) |
| `data/playas.json` | Guía de Playas del Ministerio para la Transición Ecológica (3.554 playas), servicio «Playas españolas» de Esri España en services1.arcgis.com | `OUT=../../data python3 playas.py` | Si se publica una guía nueva |

Pasos para el trimestre nuevo: descargar los dos `.xls` en `work/xls/`, ejecutar
`python mivau.py && python join.py && python precios_mapa.py work/municipios.json ../../data/precios_mapa.json` y copiar `work/precios.json` y
`work/renta.json` a `../../data/`.

El IPV del INE, el ruido (Agencia Europea de Medio Ambiente) y los servicios cercanos (OpenStreetMap) no necesitan script: la web los consulta en directo.

## Evolución del precio (`data/precios_hist.json`)

Serie trimestral del valor tasado (MIVAU) para España, las 52 provincias y los municipios de más de 25.000 habitantes.
Usa las mismas tablas que `mivau.py` (35101000.xls y 35103500.xls) y `data/precios.json` para casar los municipios:

    python historico.py work/xls/35101000.xls work/xls/35103500.xls ../../data/precios.json ../../data/precios_hist.json

## IBI: tipos de gravamen por municipio (`data/ibi.json`)

Fuente: Ministerio de Hacienda, «Consulta de información impositiva municipal» (exportación Excel de todos los municipios).

```
python3 ibi_descarga.py tipos_2026.xls 2026      # descarga (≈50 MB, tabla HTML con extensión .xls)
python3 ibi_tipos.py tipos_2026.xls ../../data/ibi.json 2026
```

Formato: `m[códigoINE] = [tipo urbana %, año de la última revisión catastral, tipo rústica %]`.
Actualizar una vez al año (los ayuntamientos aprueban los tipos para el ejercicio siguiente).

## Páginas por municipio (buscadores)

`python3 tools/datos/paginas_municipio.py` regenera `zonas/*.html` (una página por municipio con precio propio), `zonas/index.html` y `sitemap.xml` a partir de los archivos de `data/`. Ejecútalo después de actualizar precios, alquiler, renta o IBI. Para que Google las encuentre antes, da de alta la web en Google Search Console y envía `sitemap.xml`.

## Renta por sección censal (`data/renta_secc/PP.json`)

INE, Atlas de Distribución de Renta de los Hogares (operación 353): renta neta media por hogar y por persona de cada sección censal, un archivo por provincia (`{"y": año, "s": {"códigoSección": [hogar, persona]}}`). La web la cruza con la sección del alquiler de referencia del punto.

    python3 tools/datos/renta_secciones.py tools/datos/work/ine

## Actualización automática cada trimestre

`.github/workflows/datos-trimestrales.yml` ejecuta `tools/datos/actualizar.sh` el día 20 de marzo, junio, septiembre y diciembre (y cuando quieras, desde *Actions → Datos trimestrales → Run workflow*). Descarga las tablas del Ministerio y del INE, regenera precios, evolución, mapa de precios, renta por municipio y por sección, y las páginas por municipio, y abre una pull request con los cambios para que la revises antes de publicarlos. `mivau.py` elige solo la hoja del último trimestre publicado.

Para que la acción pueda abrir pull requests: en GitHub, *Settings → Actions → General → Workflow permissions*, marca «Read and write permissions» y «Allow GitHub Actions to create and approve pull requests».
