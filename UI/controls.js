
const $=id=>document.getElementById(id),paths={
sidebar:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16',
chip:'M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2ZM9 9h6v6H9ZM9 2v3m6-3v3m0 14v3m-6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
globe:'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0ZM2 12h20M12 2c-5.5 5-5.5 15 0 20 5.5-5 5.5-15 0-20Z',
layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',down:'M6 9l6 6 6-6',
pdf:'M6 2h8l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM14 2v6h5M8 12h7M8 16h5',
expand:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5',shrink:'M8 3v5H3m18 0h-5V3m0 18v-5h5M3 16h5v5',
play:'M7 4.5Q7 3 8.5 4L20 11Q21.5 12 20 13L8.5 20Q7 21 7 19.5Z',pause:'M7 5h3v14H7ZM14 5h3v14h-3Z',
left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',minus:'M5 12h14',plus:'M5 12h14M12 5v14',
chat:'M21 11.5c0 5-4 8.5-9.5 8.5-1.6 0-2.7-.2-4-.7L3 21l1.3-4.4C3.5 15.4 3 13.5 3 12a9 9 0 0 1 18-.5ZM8 10h8m-8 4h5',
wave:'M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4',speaker:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
book:'M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1ZM12 6v14',
canvas:'M3 5h18v12H3ZM8 21h8M12 17v4M7 9h5M7 13h3M15 9h2v4h-2Z',
pointer:'M4 3l6 18 2.5-8.5L21 10Z',mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
up:'M12 19V5M5 12l7-7 7 7',check:'M5 12l5 5L20 7',close:'M6 6l12 12M6 18L18 6',upload:'M12 15V3M7 8l5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4'
}
const ic=n=>'<svg aria-hidden="true" class="ic '+n+'" viewBox="0 0 24 24" stroke="currentColor" stroke-width="'+(['wave','up','down'].includes(n)?2.2:1.75)+'" fill="'+(['pause','play'].includes(n)?'currentColor':'none')+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>'
const art=n=>n==='badge'?$(n).content.firstElementChild.outerHTML:SketchlingExamples.art[n]
function showInky(container,pose){
 if(container.dataset.pose===pose)return
 container.dataset.pose=pose
 container.innerHTML=art(pose)
}
const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
document.querySelectorAll('[data-icon]').forEach(b=>b.innerHTML=ic(b.dataset.icon))
$('chatSymbol').innerHTML=ic('chat');$('voice').innerHTML=ic('wave')+'Voice'

function notice(text,time=3200){
 clearTimeout(hintTimer);$('toast').textContent=text;$('toast').hidden=false
 hintTimer=setTimeout(()=>$('toast').hidden=true,time)
}
const menu=$('menu')
function hideMenu(){menu.hidden=true;menu.dataset.who=''}
function popup(id,caption,entries,current,choose){
 if(menu.dataset.who===id)return hideMenu();$('toast').hidden=true
 menu.dataset.who=id;menu.innerHTML='<small>'+caption+'</small>'
 entries.forEach((entry,i)=>{
  const b=document.createElement('button');b.innerHTML='<bdi>'+safe(entry)+'</bdi>'+(current===i?ic('check'):'')
  b.onclick=()=>{hideMenu();choose(i);menus()};menu.appendChild(b)
 })
 menu.hidden=false
 const r=$(id).getBoundingClientRect(),a=app.getBoundingClientRect()
 menu.style.left=Math.max(6,Math.min(r.left-a.left,app.clientWidth-menu.offsetWidth-7))+'px'
 menu.style.top=(r.bottom-a.top+menu.offsetHeight+6>app.clientHeight?r.top-a.top-menu.offsetHeight-6:r.bottom-a.top+3)+'px'
}
document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!$(menu.dataset.who)?.contains(e.target))hideMenu()})
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePanel();hideMenu();cancelPoint();endCall()}})

$('focus').onclick=()=>{
 const isFull=app.classList.toggle('full')
 $('focus').innerHTML=ic(isFull?'shrink':'expand')
 $('focus').title=isFull?'Show conversation':'Focus on canvas';$('focus').setAttribute('aria-label',$('focus').title)
}

let lastFocus=null,onPanelClose=null
function panel(title,html){
 if(onPanelClose)closePanel()
 hideMenu();if($('veil').hidden)lastFocus=document.activeElement
 $('panel').innerHTML='<h2 id="paneltitle">'+title+'<span class="flex"></span><button id="close" class="bare" aria-label="Close">'+ic('close')+'</button></h2>'+html
 $('veil').hidden=false;$('close').onclick=closePanel;$('close').focus()
}
function closePanel(){if($('veil').hidden)return;$('veil').hidden=true;onPanelClose?.();onPanelClose=null;lastFocus?.focus()}
$('veil').onclick=e=>{if(e.target===$('veil'))closePanel()}
$('panel').onkeydown=e=>{if(e.key==='Tab'){const list=Array.from($('panel').querySelectorAll('button:not(:disabled),input:not([hidden]),textarea'));if(e.shiftKey&&document.activeElement===list[0]){e.preventDefault();list.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===list.at(-1)){e.preventDefault();list[0].focus()}}}
