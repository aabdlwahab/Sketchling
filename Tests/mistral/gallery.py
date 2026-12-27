# gallery.py out file.json... : draws every step with Sketchling's renderer, one row per lesson; saves out.js.png and out.svgs.json
import json,sys,subprocess,os
out,files=sys.argv[1],sys.argv[2:]
rows=[]
for f in files:
    d=json.load(open(f))
    if 'turns' in d:
        scs=[s for s in d['turns'][0]['lesson']['scenes'] if s['kind']=='illustration']; label='codex'
    else:
        if 'lesson' not in d: print('skip',f); continue
        scs=[s for s in d['lesson']['scenes'] if s['kind']=='illustration'][:1]; label=f[:-5]
    for i,s in enumerate(scs): rows.append({'label':f'{label}{i if len(scs)>1 else ""}','scene':s})
js='const rows='+json.dumps(rows,ensure_ascii=False)+''';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));while(loading)await sleep(100);window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);
const o=document.createElement('div');o.style.cssText='position:fixed;inset:0;background:#fff;z-index:99999;display:grid;grid-template-rows:repeat('+rows.length+',1fr);gap:6px;padding:34px 8px 8px';document.body.append(o);
const res=[];
for(const r of rows){const row=document.createElement('div');row.style.cssText='display:flex;gap:6px;min-height:0;width:100%';o.append(row);const svgs=[];
 const n=r.scene.steps.length;
 for(let k=0;k<n;k++){const host=document.createElement('div');host.style.cssText='position:fixed;left:-3000px;width:900px';document.body.append(host);
  const saved={summary:'x',scenes:[r.scene],kind:'none',steps:r.scene.steps,parts:[],links:[]};
  const b=SketchlingLesson.createScene(saved,{});const el=b.block||b;host.append(el);const p=SketchlingLesson.playerFor(el);await sleep(300);p.show(k,{animate:false});
  const svg=el.querySelector('[data-kind=illustration] svg').cloneNode(true);svg.style.cssText='flex:1 1 0;width:0;min-width:0;height:100%;border:1px solid #ccc';row.append(svg);svgs.push(svg.outerHTML);p.stop?.();host.remove()}
 res.push({label:r.label,scene:{title:r.scene.title||r.scene.summary,steps:r.scene.steps},svgs})}
await sleep(300);return JSON.stringify(res)'''
p=os.path.abspath(out+'.js'); open(p,'w').write(js)
r=subprocess.run([os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../Sketchling.app/Contents/MacOS/Sketchling'),'--test-window'],env={**os.environ,'SKETCHLING_TEST_JS':p,'SKETCHLING_TEST_SECONDS':'55'},capture_output=True,text=True)
if r.returncode: print(r.stdout[-1500:],r.stderr[-1500:]); sys.exit(1)
open(out+'.svgs.json','w').write(r.stdout); print([ (x['label'],len(x['svgs'])) for x in json.loads(r.stdout)])
