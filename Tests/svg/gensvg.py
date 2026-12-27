import json,os,re,sys,time,urllib.request
from concurrent.futures import ThreadPoolExecutor
S=json.load(open('scenes.json')); P=open('prompt2.txt' if sys.argv[1][0]!='a' else 'prompt.txt').read()
def ask(m,think=False,t=0.4,n=9000):
    r=json.load(urllib.request.urlopen(urllib.request.Request(os.environ['SKETCHLING_QWEN_URL'],json.dumps({'model':'Qwen4-35B-A3B-NVFP4','messages':m,'temperature':t,'max_tokens':n,'chat_template_kwargs':{'enable_thinking':think}}).encode(),{'Content-Type':'application/json'}),timeout=240)); return r['choices'][0]['message']['content'] or '',r['usage']['completion_tokens'],r['choices'][0]['finish_reason']
def user(s): return f"Chapter: {s['chapter']}\nPicture: {s['title']}\nIdea for the picture: {s['alt']}\n\nNarration:\n"+'\n'.join(f'Step {i+1}: {x}' for i,x in enumerate(s['say']))
def svg(t):
    m=re.search(r'<svg.*</svg>',t,re.S); return m.group(0) if m else ''
def go(a):
    i,tag,think=a; t0=time.time(); t,n,f=ask([{'role':'system','content':P},{'role':'user','content':user(S[i])}],think,n=20000 if think else 9000); v=svg(t); open(f'{tag}-{i}.svg','w').write(v); print(tag,i,round(time.time()-t0,1),'s',n,'tokens',f,len(v),flush=True)
if __name__=='__main__':
    tag=sys.argv[1]
    with ThreadPoolExecutor(3) as p: list(p.map(go,[(i,tag,'think' in tag) for i in range(4)]))
