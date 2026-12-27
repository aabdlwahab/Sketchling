# textcheck.py round : problems the engine cannot see (stray English in Arabic lessons, marks, chart numbers to check)
import json,glob,re,sys
T=json.load(open('topics.json')); r=sys.argv[1]
for f in sorted(glob.glob(f'L-*-{r}-*.json')):
    d=json.load(open(f))
    if 'lesson' not in d: print(f,'NO LESSON',d['log'][-1]); continue
    t=T[d['topic']]; sc=d['lesson']['scenes']; j='\n'.join([x['say'] for s in sc for x in s['steps']]+[s['summary'] for s in sc]); a=str(d.get('answer')); b=[]
    if '::' in j+a: b.append('MARKS')
    if 'Arabic' in t['language']:
        for n,x in(('lesson',j),('answer',a)):
            e=[w for w in re.findall(r'[A-Za-z]{2,}',x) if w!='EGP']
            if e: b.append(f'english in {n}: '+' '.join(e[:10]))
    doc=set(re.findall(r'\d+',' '.join(t['pages'])))
    for s in sc:
        if s['kind'] in('chart','plot'): b.append(s['kind']+' '+json.dumps([[p['label'],p.get('value')] for p in s['parts']]+[x.get('values') for x in s['steps']],ensure_ascii=False))
    print(f,d['secs'],'s rejected',len(d['rejected']),[s['kind'] for s in sc],'; '.join(b))
