// Draws what every teacher made for the same document, side by side.
// node Tests/evaluation-report.cjs <folder with lessons> <report.html>
const {readdirSync,readFileSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const drawing=require('../Drawing/drawing.js'),views=require('../Drawing/views.js');
const [folder,target]=process.argv.slice(2);
const lessons=readdirSync(folder).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync(join(folder,f),'utf8')));
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const label={codex:'Codex',qwen:'Qwen 4'},order=['gears','pulley','rotor','wiper','bridge','signal','lid','tank','objects','process','decay','source','arabic'];
const middle=list=>[...list].sort((a,b)=>a-b)[list.length>>1];
let serial=0;
function strip(unit){
  if(!unit?.drawing)return `<p class="words" dir="auto">${esc(unit?.answer||'')}</p>`;
  const plan=drawing.prepare(unit),last=plan.stepTimes.length-1;
  // The first, middle and last sentence, each just before the next one starts.
  // Something that swings there and back is shown at the far end.
  const moment=i=>{
    const moves=plan.events.filter(e=>e.op==='set'&&e.at[0]===i);
    return moves.length>1?plan.times[moves[0].id].stop??plan.times[moves[0].id].start:plan.stepTimes[i].end-60;
  };
  return '<div class="strip">'+[...new Set([0,Math.round(last/2),last])].map(i=>{
    const frame=views.render(plan,drawing.stateAt(plan,Math.max(0,moment(i))),{prefix:'e'+(++serial)});
    return `<figure>${views.snapshot(frame)}<figcaption dir="auto"><b>${i+1}/${last+1}</b> ${esc(unit.script[i].say)}</figcaption></figure>`;
  }).join('')+'</div>';
}
const teachers=[...new Set(lessons.map(l=>l.teacher))];
const summary=teachers.map(t=>{
  const all=lessons.filter(l=>l.teacher===t),good=all.filter(l=>l.pass);
  const cell=(n,text)=>`<td><b>${n}</b> ${text}</td>`;
  return `<tr><th>${label[t]||t}</th>${cell(good.length+'/'+all.length,'correct')}${cell(good.filter(l=>!l.repairs).length+'/'+all.length,'right first time')}`+
    `${cell(good.filter(l=>!l.notes.length).length+'/'+all.length,'clean drawings')}${cell((middle(all.map(l=>l.ms))/1000).toFixed(0)+' s','typical wait')}</tr>`;
}).join('');
const names=[...order,...new Set(lessons.map(l=>l.name).filter(n=>!order.includes(n)))].filter(n=>lessons.some(l=>l.name===n));
const body=names.map(name=>{
  const same=lessons.filter(l=>l.name===name);
  return `<section><h2>${esc(same[0].question)}</h2><p class="doc">${esc(same[0].doc)}</p>`+teachers.map(t=>{
    const runs=same.filter(l=>l.teacher===t).sort((a,b)=>a.run-b.run);
    if(!runs.length)return '';
    // The typical lesson is the first one, not the best one. A failure is shown when there is one.
    const shown=[runs[0],...runs.slice(1).filter(l=>!l.pass)];
    return shown.map(l=>`<h3>${label[t]||t} <span class="${l.pass?'ok':'bad'}">${l.pass?'correct':'failed'}</span>`+
      `<small>run ${l.run} of ${runs.length} · ${(l.ms/1000).toFixed(0)} s${l.repairs?' · fixed once by the checker':''} · ${runs.filter(r=>r.pass).length}/${runs.length} runs correct</small></h3>`+
      (l.error?`<p class="note">${esc(l.error)}</p>`:'')+(l.notes||[]).map(n=>`<p class="note">${esc(n)}</p>`).join('')+(l.unit?strip(l.unit):'')).join('');
  }).join('')+'</section>';
}).join('');
writeFileSync(target,`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sketchling evaluation</title><style>
body{margin:0;background:#f4f3fb;color:#191b40;font:500 16px/1.5 system-ui,sans-serif}main{max-width:1240px;margin:auto;padding:28px 16px 60px}
h1{font-size:30px;letter-spacing:-.03em;margin:0 0 14px}section,table{background:#fffef6;border:1px solid #e3e2d9;border-radius:18px;padding:18px;margin:16px 0}
h2{font-size:20px;margin:0 0 4px;letter-spacing:-.01em}.doc{color:#656984;margin:0 0 10px;font-size:14.5px;max-width:900px}
h3{font-size:16px;margin:18px 0 6px;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}small{color:#656984;font-weight:500;font-size:13.5px}
.ok,.bad{font-size:13px;padding:1px 9px;border-radius:12px;background:#def5ea;color:#147964}.bad{background:#ffe5d9;color:#bd4628}
.strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}figure{margin:0}figure svg{width:100%;height:auto;display:block;border-radius:12px;border:1px solid #eceadd}
figcaption{font-size:14px;padding:7px 2px;line-height:1.4}figcaption b{color:#465ae2;font-size:12px}.note{color:#bd4628;font-size:14px;margin:2px 0 6px}
.words{font-size:17px}table{border-spacing:0;width:100%}td,th{padding:6px 14px;text-align:left}td b{font-size:20px}
@media(max-width:760px){.strip{grid-template-columns:1fr}table,tbody,tr,td,th{display:block}}</style></head><body><main>
<h1>Same document, different teachers</h1><table>${summary}</table>${body}</main></body></html>`);
console.log(`${lessons.length} lessons, ${names.length} questions → ${target}`);
