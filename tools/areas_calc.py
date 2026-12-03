import re,sys
s=open(sys.argv[1]).read()
areas=re.split(r'\n## (\d)\. ',s)
res={}
for i in range(1,len(areas),2):
    n=areas[i]; body=areas[i+1]
    sec=None; done=0; tot=0
    lines=[]
    for line in body.split('\n'):  # una viñeta puede seguir en líneas sangradas: se juntan
        if lines and line.startswith('  ') and not line.strip().startswith(('-','**')) and lines[-1].strip().startswith('-'):
            lines[-1]+=' '+line.strip()
        else: lines.append(line)
    for line in lines:
        l=line.strip()
        if l.startswith('**'):
            h=l.lower()
            sec='hecho' if h.startswith('**hecho') else 'prueba' if ('prueba' in h or 'comprobar' in h) else 'falta' if h.startswith('**falta') else 'espera' if 'espera' in h else None
            continue
        m=re.search(r'×(\d)( en el cálculo)?\.?\s*$',l)
        if not l.startswith('-') or not m or sec is None: continue
        w=int(m.group(1))
        if sec=='espera' and not m.group(2): continue
        tot+=w; done+= w if sec=='hecho' else 0.8*w if sec=='prueba' else 0
    if tot: res[n]=(round(done,1),tot,round(100*done/tot))
for k,v in res.items(): print(k,v)
