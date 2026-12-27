import sys,re,glob
import xml.etree.ElementTree as E
for f in sorted(sys.argv[1:]):
    t=open(f).read(); p=[]
    try: r=E.fromstring(t)
    except Exception as e: print(f,'BROKEN XML',e); continue
    ids={e.get('id') for e in r.iter() if e.get('id')}
    for e in r.iter():
        n=e.tag.split('}')[-1]
        if n in('script','foreignObject','image','a','animate','iframe'): p.append('tag '+n)
        for k,v in e.attrib.items():
            k=k.split('}')[-1]
            if k.startswith('on'): p.append('event '+k)
            if k=='href' and (not v.startswith('#') or v[1:] not in ids): p.append('href '+v[:40])
    css=''.join(e.text or '' for e in r.iter() if e.tag.endswith('style'))
    if re.search(r'@import|url\((?!["\']?#)',css): p.append('css external')
    miss={x for x in re.findall(r'#([\w-]+)\s*[{,]',css) if x not in ids}
    if miss: p.append('css for missing ids '+str(miss))
    print(f,r.get('viewBox'),'steps in css',sorted(set(re.findall(r'data-step="?(\d)',css))),p or 'clean')
