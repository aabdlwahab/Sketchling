import json,glob,re,statistics as st
rows={}
for f in sorted(glob.glob('Q-*.log')):
    x=open(f).read(); m=re.match(r'Q-(.+)-(fast|think|q2)-(\d)\.log',f); 
    d=re.search(r'([\d.]+)s DONE accepted (\d+) rejected (\d+)',x)
    if not d: print(f,'NOT FINISHED',x.strip().splitlines()[-1][:120] if x.strip() else 'empty'); continue
    rows.setdefault(m[2],[]).append((m[1]+'#'+m[3],float(d[1]),int(d[2]),int(d[3]),re.findall(r'STRIPPED (.*)',x),x.count('sent as text')))
    
for k,v in rows.items():
    print('\n##',k,'passed',sum(r[2]>0 for r in v),'/',len(v),'first try',sum(r[2]>0 and r[3]==0 for r in v),'median s',st.median(r[1] for r in v),'rejections',sum(r[3] for r in v))
    for r in v: print('  ',r)
