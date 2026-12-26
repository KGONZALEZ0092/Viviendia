import re, sys, urllib.request, urllib.parse, http.cookiejar, html
B="https://serviciostelematicosext.hacienda.gob.es/SGFAL/ConsultaTipos/aspx/listado_municipiosm.aspx"
cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
op.addheaders=[("User-Agent","Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36")]
def fields(h):
    return {m.group(1): html.unescape(m.group(2)) for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', h)}
h=op.open(B,timeout=90).read().decode('utf-8','replace')
year=sys.argv[2]
f=fields(h); f.update({"__EVENTTARGET":"ctl00$MainContentPlaceHolder$lbAno","__EVENTARGUMENT":"","ctl00$MainContentPlaceHolder$lbProvincias":"08","ctl00$MainContentPlaceHolder$lbAno":year})
h=op.open(B,urllib.parse.urlencode(f).encode(),timeout=90).read().decode('utf-8','replace')
f=fields(h); f.update({"__EVENTTARGET":"ctl00$MainContentPlaceHolder$linkExcelTodo","__EVENTARGUMENT":"","ctl00$MainContentPlaceHolder$lbProvincias":"08","ctl00$MainContentPlaceHolder$lbAno":year})
r=op.open(B,urllib.parse.urlencode(f).encode(),timeout=300)
data=r.read(); print(r.headers.get('Content-Type'), r.headers.get('Content-Disposition'), len(data))
open(sys.argv[1],'wb').write(data)
