import re, json, sys
s=open(sys.argv[1],encoding='utf-8',errors='replace').read()
rows=re.findall(r'<tr[^>]*>(.*?)</tr>',s,re.S)
cell=lambda r:[re.sub(r'<[^>]+>','',c).replace('&lt;','<').replace('&gt;','>').replace('&amp;','&').strip() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>',r,re.S)]
hdr=cell(rows[2]); print('hdr tail',hdr[-30:])
data=[cell(r) for r in rows[3:]]
print('row tail',data[2][-35:])
def f(x):
    x=x.replace('.','').replace(',','.')
    try: return float(x)
    except: return None
out={}
for c in data:
    if len(c)<10 or not re.match(r'\d\d-\d\d-\d{3}$',c[0]): continue
    code=c[0][3:5]+c[0][6:9]
    u=f(c[4]); rev=int(c[6]) if c[6].isdigit() else None; ca=f(c[5])
    out[code]=[u, rev, ca, f(c[7]), c[1]]
print(len(out)); print(out.get('08003'), out.get('28079'), out.get('08019'), out.get('46250'))
json.dump({"y":int(sys.argv[3]),"m":{k:[v[0],v[1],v[3]] for k,v in out.items() if v[0] is not None}},open(sys.argv[2],'w'),ensure_ascii=False,separators=(',',':'))
