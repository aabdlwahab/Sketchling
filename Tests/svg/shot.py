# shot.py out tag... : rows = 4 scenes x tags; columns = 3 steps. SVGs are shown as data: images, so nothing in them can run.
import json,sys,os,subprocess,urllib.parse
out,scenes,tags=sys.argv[1],[int(c) for c in sys.argv[2]],sys.argv[3:]
rows=[]
for i in scenes:
    for t in tags:
        v=open(f'{t}-{i}.svg').read()
        rows.append({'l':f'{t} {i}','u':['data:image/svg+xml,'+urllib.parse.quote(v.replace('data-step="1"',f'data-step="{k}"',1)) for k in (1,2,3)]})
js='const rows='+json.dumps(rows)+''';const sleep=ms=>new Promise(r=>setTimeout(r,ms));const o=document.createElement('div');o.style.cssText='position:fixed;inset:0;background:#fff;z-index:99999;display:grid;grid-template-rows:repeat('+rows.length+',1fr);gap:6px;padding:34px 8px 8px';document.body.append(o);
for(const r of rows){const d=document.createElement('div');d.style.cssText='display:flex;gap:6px;min-height:0';o.append(d);for(const u of r.u){const i=new Image();i.src=u;i.style.cssText='flex:1 1 0;width:0;min-width:0;height:100%;object-fit:contain;border:1px solid #ccc';d.append(i)}}
await sleep(1500);return JSON.stringify([...document.querySelectorAll('img')].filter(i=>i.src.startsWith('data:image/svg')).map(i=>i.naturalWidth))'''
p=os.path.abspath(out+'.js'); open(p,'w').write(js)
r=subprocess.run([os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../Sketchling.app/Contents/MacOS/Sketchling'),'--test-window'],env={**os.environ,'SKETCHLING_TEST_JS':p,'SKETCHLING_TEST_SECONDS':'30'},capture_output=True,text=True); print(out,r.returncode,(r.stdout+r.stderr)[-300:])
