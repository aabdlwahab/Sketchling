# side.py topic files... : shows every scene's last step, one row per lesson, in Sketchling's own renderer -> side-<topic>.js.png
import json,sys,subprocess,os
topic,files=sys.argv[1],sys.argv[2:]
rows=[{'label':json.load(open(f))['tag'],'scenes':json.load(open(f))['lesson']['scenes']} for f in files]
js='const rows='+json.dumps(rows,ensure_ascii=False)+''';const sleep=ms=>new Promise(r=>setTimeout(r,ms));while(loading)await sleep(50);window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);const st=document.createElement("style");st.textContent="*{transition:none!important;animation-duration:1ms!important;animation-delay:0s!important}";document.head.append(st);
const o=document.createElement('div');o.style.cssText='position:fixed;inset:0;background:#fff;z-index:99999;padding:30px 8px 8px;overflow:hidden';document.body.append(o);const ps=[];
for(const r of rows){const h=document.createElement('div');h.textContent=r.label;h.style.cssText='font:600 14px sans-serif';o.append(h);const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:8px;height:370px';o.append(row);
 for(const s of r.scenes){const c=document.createElement('div');c.style.cssText='border:1px solid #ccc;overflow:hidden;position:relative';const w=document.createElement('div');w.style.cssText='width:600px;zoom:.48';c.append(w);row.append(c);
 const el=SketchlingLesson.createScene({summary:s.summary,scenes:[s],steps:s.steps},{dir:/[\\u0600-\\u06ff]/.test(s.summary)?'rtl':'ltr'});w.append(el);ps.push([SketchlingLesson.playerFor(el),s.steps.length])}}
await sleep(600);for(let k=0;k<6;k++){for(const [p,n] of ps)if(k<n)p.show(k,{animate:false});await sleep(150)}
await sleep(5000);return 'ok'
'''
p=os.path.abspath(f'side-{topic}.js'); open(p,'w').write(js)
r=subprocess.run([os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../Sketchling.app/Contents/MacOS/Sketchling'),'--test-window'],env={**os.environ,'SKETCHLING_TEST_JS':p,'SKETCHLING_TEST_SECONDS':'50'},capture_output=True,text=True); print(topic,r.returncode,(r.stdout+r.stderr)[-400:])
