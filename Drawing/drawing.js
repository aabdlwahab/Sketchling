// Pure evaluator for a compiled unit. The only time input is the caller's playhead.
const SketchlingDrawing = (() => {
  'use strict';
  const assets=typeof module==='undefined'?SketchlingAssets:require('./assets.js');
  const assembly=typeof module==='undefined'?SketchlingAssembly:require('./assembly.js');
  const spatial=typeof module==='undefined'?SketchlingSpatial:require('./spatial.js');
  const solid=typeof module==='undefined'?SketchlingSolid:require('./solid.js');
  const kinds = ['geometry.square@1','equation@1','plot@1','table@1','process.flow@1','illustration.hiding@1'];
  const boardViews = ['map@1','formula@1','curve@1','bars@1','grid@1','passage@1','picture@1','assembly@1','spatial@1','worked@1'];
  const ops = ['tween','reveal','set','trace','inspect','resolve'];
  const boardOps = ['show','draw','remove','send','set','mark','note','focus','underline','pose'];
  const compositions = ['square-copies@1','session-lookup@1','hiding-places@1','source-answer@1','board@1'];
  const exprOps = new Set(['add','sub','mul','div','pow','neg','sqrt','abs','exp','ln','log10','sin','cos','tan','floor','ceil','round','min','max','mod']);
  const exprArity = {add:2,sub:2,mul:2,div:2,pow:2,min:2,max:2,mod:2,neg:1,sqrt:1,abs:1,exp:1,ln:1,log10:1,sin:1,cos:1,tan:1,floor:1,ceil:1,round:1};
  const clamp = (x,a,b) => Math.max(a,Math.min(x,b));
  const ensure = (ok,message) => { if (!ok) throw Error(message); };
  const own = (obj,id) => Object.prototype.hasOwnProperty.call(obj,id);
  const idOK = id => typeof id==='string' && /^[A-Za-z][\w-]{0,63}$/.test(id);
  function indexed(records) {
    ensure(Array.isArray(records) && records.length<=128,'Invalid drawing list');
    const map=Object.create(null);
    for(const r of records) {
      ensure(r && idOK(r.id) && !own(map,r.id),'Missing or repeated ID');
      map[r.id]=r;
    }
    return map;
  }
  function freeze(value) {
    if(value && typeof value==='object' && !Object.isFrozen(value)){
      for(const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  }
  function checkExpr(expr, nodes, depth=0) {
    ensure(depth<=32,'Expression too deep');
    if(typeof expr==='number') { ensure(Number.isFinite(expr),'Invalid number'); return; }
    if(typeof expr==='string') { ensure(nodes[expr]?.kind==='input'||nodes[expr]?.kind==='derived','Unknown variable: '+expr); return; }
    ensure(Array.isArray(expr) && expr.length>=2 && exprOps.has(expr[0]) && expr.length-1===exprArity[expr[0]],'Unsupported expression');
    for(let i=1;i<expr.length;i++) checkExpr(expr[i],nodes,depth+1);
  }
  function evalExpr(expr, values) {
    if(typeof expr==='number') return expr;
    if(typeof expr==='string') return own(values,expr)?values[expr]:NaN;
    const op=expr[0], a=evalExpr(expr[1],values), b=expr.length>2?evalExpr(expr[2],values):NaN;
    switch(op) {
      case 'add': return a+b;
      case 'sub': return a-b;
      case 'mul': return a*b;
      case 'div': return a/b;
      case 'pow': return Math.pow(a,b);
      case 'neg': return -a;
      case 'sqrt': return Math.sqrt(a);
      case 'abs': return Math.abs(a);
      case 'exp': return Math.exp(a);
      case 'ln': return Math.log(a);
      case 'log10': return Math.log10(a);
      case 'sin': return Math.sin(a);
      case 'cos': return Math.cos(a);
      case 'tan': return Math.tan(a);
      case 'floor': return Math.floor(a);
      case 'ceil': return Math.ceil(a);
      case 'round': return Math.floor(a+0.5);
      case 'min': return Math.min(a,b);
      case 'max': return Math.max(a,b);
      case 'mod': return a-b*Math.floor(a/b);
      default: return NaN;
    }
  }
  // Case-sensitive anchors support explicit occurrence numbers, e.g. "four.2".
  function align(events,track) {
    const times=Object.create(null);
    const words=track?.words||[];
    if(track) {
      ensure(Number.isFinite(track.ms) && track.ms>0 && words.length>0 && words.length<=10000,'Invalid timeline');
      ensure(Object.keys(track.bindings||{}).every(id=>events.some(e=>e.id===id)),'Unknown event binding');
      words.forEach(([ms,word],i) => ensure(typeof word==='string' && word.length &&
        Number.isFinite(ms) && ms>=0 && ms<track.ms && (!i || words[i-1][0]<ms),'Invalid word mark'));
    }
    function marker(key) {
      const [,word,occurrence]=/^(.+?)(?:\.(\d+))?$/.exec(key)||[];
      const hits=words.filter(w=>w[1].replace(/[.,?!]$/u,'')===word);
      const match=hits[Number(occurrence||1)-1];
      ensure(match && (occurrence || hits.length===1),'Missing or ambiguous word: '+key);
      return match[0];
    }
    let last=0;
    for(const event of events) {
      const timed=['tween','inspect'].includes(event.op);
      const anchors=track?.bindings?.[event.id];
      if(track) ensure(Array.isArray(anchors) && anchors.length===(timed?2:1),'Bad binding for '+event.id);
      const start=track?marker(anchors[0]):last+900;
      const stop=timed?(track?marker(anchors[1]):start+1100):null;
      ensure(start>=last && (!timed || stop>start),'Unordered events at '+event.id);
      times[event.id]={start,stop};
      last=stop??start;
    }
    return {times,ms:track?.ms??(last+1100),words};
  }
  // Align board@1 events ([step, word]) to either a recorded track or a calm synthetic cadence.
  function alignBoard(script, events, track) {
    const stepWords = (script||[]).map(s => String(s?.say||'').trim().split(/\s+/).filter(Boolean));
    const flat = [];
    const stepMap = [];
    stepWords.forEach((ws, si) => {
      const indices = [];
      ws.forEach((w, wi) => {
        indices.push(flat.length);
        flat.push({step:si, word:wi, text:w});
      });
      stepMap.push(indices);
    });
    const words = [];
    let totalMs = 0;
    if(track && Array.isArray(track.words) && track.words.length > 0 && Number.isFinite(track.ms) && track.ms > 0) {
      // Map recorded [ms, word] or [ms, word, step, wordInStep] entries onto the script words.
      const src = track.words;
      let lastMs = -1;
      for(let i=0;i<flat.length;i++) {
        let t;
        if(i < src.length && Number.isFinite(src[i][0])) {
          t = Math.max(lastMs + 1, Math.round(src[i][0]));
        } else {
          t = Math.max(lastMs + 1, lastMs < 0 ? 100 : lastMs + 260);
        }
        lastMs = t;
        words.push([t, flat[i].text, flat[i].step, flat[i].word]);
      }
      totalMs = Math.max(Math.round(track.ms), lastMs + 450, 1000);
    } else {
      let t = 180;
      flat.forEach((entry, i) => {
        if(i > 0 && entry.step !== flat[i-1].step) t += 520;
        words.push([t, entry.text, entry.step, entry.word]);
        const extra = /[.,;:?!،؟]$/.test(entry.text) ? 140 : 0;
        t += Math.max(210, Math.min(460, 150 + entry.text.length * 24)) + extra;
      });
      totalMs = Math.max(t + 650, 1800);
    }
    const stepTimes = stepMap.map((indices, si) => {
      if(!indices.length) return {step:si, start:si?totalMs:0, end:totalMs, fromWord:0, toWord:-1};
      const first = indices[0], lastIdx = indices[indices.length-1];
      const nextStepFirst = stepMap[si+1]?.[0];
      const start = si === 0 ? 0 : words[first][0];
      const end = nextStepFirst != null ? words[nextStepFirst][0] : totalMs;
      return {step:si, start, end, fromWord:first, toWord:lastIdx};
    });
    const wordStart = (si, wi) => {
      const indices = stepMap[si];
      if(!indices || !indices.length) return 0;
      const idx = indices[clamp(wi, 0, indices.length-1)];
      return words[idx][0];
    };
    const wordEnd = (si, wi) => {
      const indices = stepMap[si];
      if(!indices || !indices.length) return totalMs;
      const idx = indices[clamp(wi, 0, indices.length-1)];
      return idx + 1 < words.length ? words[idx+1][0] : totalMs;
    };
    const times = Object.create(null);
    for(const event of events) {
      const [si, wi] = event.at || [0, 0];
      const start = wordStart(si, wi);
      const timed = ['set','send','draw','pose'].includes(event.op);
      let stop = null;
      if(timed) {
        const [usi, uwi] = event.until || [si, wi];
        const rawEnd = wordEnd(usi, uwi);
        // A pencil needs longer than a slider to be followed by eye.
        // A step of a worked example is slid, compared or added up in front of the reader.
        const span = event.op === 'draw' ? clamp(rawEnd - start, 1100, 2600) : clamp(rawEnd - start, 550, event.pace ? 1700*event.pace : 1800);
        stop = Math.min(totalMs, Math.max(start + 450, start + span));
        if(stop <= start) stop = start + 450;
      }
      times[event.id] = {start, stop};
    }
    if(totalMs < 1000) totalMs = 1000;
    for(const t of Object.values(times)) if(t.stop && t.stop > totalMs) totalMs = t.stop + 250;
    return {times, ms:totalMs, words, stepTimes};
  }
  function prepareBoard(unit, track) {
    const d = unit.drawing;
    ensure(d.version==='drawing.v1' && idOK(d.id) && Array.isArray(d.views) && d.views.length>0 && Array.isArray(d.subject),'Unsupported board');
    const nodes = indexed(d.subject);
    const views = indexed(d.views);
    if(d.views.some(v=>v.kind==='spatial@1'))
      ensure(d.views.filter(v=>['spatial@1','assembly@1','picture@1'].includes(v.kind)).length===1,'Invalid 3D view combination');
    const events = Array.isArray(d.events) ? d.events : [];
    indexed(events);
    const derivedOrder = [];
    for(const n of d.subject) {
      if(n.kind==='input') {
        const [lo, hi] = n.range || [];
        ensure([lo, hi, n.initial].every(Number.isFinite) && lo<=n.initial && n.initial<=hi,'Invalid input range');
      } else if(n.kind==='derived') {
        checkExpr(n.expr, nodes);
        derivedOrder.push(n.id);
      } else if(n.kind==='thing'||n.kind==='asset') {
        ensure(typeof n.label==='string' && n.label.trim(),'Invalid thing');
      } else if(n.kind==='link') {
        ensure(nodes[n.from]?.kind==='thing' && nodes[n.to]?.kind==='thing','Invalid link');
      } else ensure(false,'Unknown board subject: '+n.kind);
    }
    for(const v of d.views) {
      ensure(boardViews.includes(v.kind),'Unsupported board view: '+v.kind);
      if(v.kind==='assembly@1')assembly.validate(v,nodes);
      if(v.kind==='spatial@1')spatial.validate(v,nodes,events);
      if(v.kind==='worked@1')solid.validate(v,nodes,events);
      if(v.kind==='picture@1'){
        ensure(typeof v.idea==='string' && v.idea.trim() && v.idea.length<=600,'Invalid picture');
        const seen=new Map(),taken=new Set();
        let roots=0,custom=0;
        ensure(!v.items || (Array.isArray(v.items) && v.items.length<=6),'Invalid picture items');
        for(const item of v.items||[]){
          ensure(idOK(item.id)&&nodes[item.id]?.kind==='asset'&&nodes[item.id].view===v.id&&!seen.has(item.id)&&
            typeof item.at==='string'&&typeof item.label==='string'&&item.label.trim()&&
            (!item.drive||nodes[item.drive]?.kind==='input'),'Invalid picture reference');
          const spec=assets.specFor(item);
          ensure(spec&&(!item.drive||spec.joints),'Unsupported picture asset or drive');
          if(item.asset==='custom')ensure(++custom<=1,'Multiple custom assets');
          if(item.at==='floor')ensure(++roots<=3,'Too many picture positions');
          else {
            const [parent,slot,...rest]=item.at.split('.');
            ensure(!rest.length&&seen.has(parent)&&own(seen.get(parent).anchors,slot)&&!taken.has(item.at),'Invalid picture anchor');
            taken.add(item.at);
          }
          seen.set(item.id,spec);
        }
      }
      if(v.kind==='formula@1') ensure(nodes[v.ref]?.kind==='derived','Missing formula number');
      if(v.kind==='curve@1') ensure(nodes[v.x]?.kind==='input' && nodes[v.y]?.kind==='derived','Invalid curve axes');
      if(v.kind==='bars@1') ensure(Array.isArray(v.numbers) && v.numbers.length>0 && v.numbers.every(id=>nodes[id]?.kind==='input'||nodes[id]?.kind==='derived'),'Invalid bars');
      if(v.kind==='grid@1') ensure(Array.isArray(v.head) && Array.isArray(v.rows),'Invalid grid');
      if(v.kind==='passage@1') ensure(typeof v.text==='string' && v.text.length,'Invalid passage');
    }
    for(const e of events) {
      ensure(boardOps.includes(e.op) && typeof e.target==='string' && Array.isArray(e.at) && e.at.length===2,'Invalid board event');
      const [root] = e.target.split('.');
      ensure(nodes[root]||views[root],'Unknown board event target: '+e.target);
      if(views[root]?.kind==='spatial@1'&&root!==e.target)ensure(e.op==='focus'&&/^\w+\.[1-3]$/.test(e.target),'Invalid 3D part');
      if(e.op==='pose')ensure((views[e.target]?.solid||['spatial@1','worked@1'].includes(views[e.target]?.kind))&&['home','front','inside'].includes(e.pose),'Invalid 3D pose');
    }
    const schedule = alignBoard(unit.script||[], events, track?structuredClone(track):null);
    // What each part or picture object is attached to.
    const holders = Object.create(null);
    for(const v of d.views) {
      for(const p of v.parts||[]) if(p.parent) holders[p.id] = p.parent;
      for(const i of v.items||[]) if(i.at !== 'floor') holders[i.id] = i.at.split('.')[0];
    }
    // When a map is built up card by card, a card without a cue of its own waits
    // for the first step that uses it. Otherwise the end shows before the middle.
    const waits = [], reveals = e => e.op==='show'||e.op==='draw';
    const first = events.find(reveals)?.at[0] ?? 0;
    for(const v of Object.values(views)) if(v.kind==='map@1') {
      const own = id => events.find(e => reveals(e) && e.target===id);
      if(!v.things.some(id => own(id)?.at[0] > first)) continue;
      for(const id of v.things) if(!own(id)) {
        const use = events.find(e => e.target===id || nodes[e.target]?.from===id || nodes[e.target]?.to===id);
        if(use && use.at[0] > first) waits.push(id);
      }
    }
    return freeze({unit, nodes, views, events, derivedOrder, holders, waits, isBoard:true, ...schedule});
  }
  function prepare(input,track=null) {
    const unit=structuredClone(input),d=unit.drawing;
    ensure(typeof unit.answer==='string' && unit.answer.trim(),'Missing answer');
    if(unit.source) ensure(Number.isInteger(unit.source.page) && unit.source.page>0 &&
      unit.source.quote?.trim() && unit.source.text.includes(unit.source.quote),'Invalid quote');
    if(d?.composition==='board@1') return prepareBoard(unit,track);
    if(d) ensure(d.version==='drawing.v1' && idOK(d.id) && d.views?.length && d.subject?.length,'Unsupported drawing');
    else ensure(unit.source || typeof unit.title==='string','A source answer requires a passage');
    const nodes=indexed(d?.subject||[]), views=indexed(d?.views||[]);
    const events=d?.events||[];
    indexed(events);
    for(const n of Object.values(nodes)){
      if(n.kind==='input') {
        const [lo,hi]=n.range;
        ensure([lo,hi,n.initial].every(Number.isFinite) && lo>0 && lo<=n.initial && n.initial<=hi && hi<=60000,'Invalid input range');
      }else if(n.kind==='constant') ensure(Number.isFinite(n.value),'Invalid constant');
      else if(n.kind==='derived') {
        const [op,arg,power]=n.expr;
        ensure(op==='pow' && power===2 && nodes[arg]?.kind==='input' && n.unit===nodes[arg].unit+'²','Unsupported expression');
      }else if(n.kind==='relation') {
        ensure(n.rule==='sessionLookup@1' && nodes[n.from]?.kind==='entity' && nodes[n.to]?.kind==='entity','Unknown relation');
      }else ensure(n.kind==='entity','Unknown subject');
    }
    for(const v of Object.values(views)){
      ensure(kinds.includes(v.kind),'Unsupported view');
      if(v.kind==='geometry.square@1') ensure(nodes[v.side]?.kind==='input' && nodes.A?.expr?.[1]===v.side &&
        nodes[v.tileSide]?.kind==='constant' && nodes[v.tileSide].unit===nodes[v.side].unit &&
        nodes[v.tileSide].value>0 && nodes[v.side].range[1]/nodes[v.tileSide].value<=6.000001,'Invalid tiling');
      if(v.kind==='equation@1') ensure(nodes[v.ref]?.kind==='derived','Missing equation');
      if(v.kind==='plot@1') ensure(nodes[v.y]?.expr?.[1]===v.x && nodes[v.x]?.kind==='input','Invalid plot axes');
      if(v.kind==='table@1') ensure(v.columns?.length===2 && nodes[v.columns[1]]?.expr?.[1]===v.columns[0] &&
        nodes.base?.value>0,'Invalid table columns');
      if(v.kind==='process.flow@1') ensure(nodes[v.edge]?.kind==='relation','Unknown edge');
      if(v.kind==='illustration.hiding@1') ensure(nodes.sofa?.value+nodes.table?.value===100 &&
        nodes.sofa.value>=0 && nodes.table.value>=0 && ['sofa','table'].includes(nodes.cat?.observed) &&
        nodes[nodes.cat.observed].value>0,'Invalid hiding places');
    }
    for(const e of events){
      const [root,field,extra]=e.target.split('.');
      ensure(extra===undefined && ops.includes(e.op) && (nodes[root]||views[root]),'Unknown event target or operation');
      if(e.op==='trace')ensure(nodes[e.target]?.kind==='relation','Invalid trace');
      if(e.op==='inspect'||e.op==='resolve')ensure(nodes[e.target]?.observed,'Invalid observation');
      if(e.op==='reveal')ensure((views[root]?.kind==='geometry.square@1' && field==='tiles') ||
        (views[root]?.kind==='illustration.hiding@1' && ['sofa','table'].includes(field)),'Invalid reveal');
      if(e.op==='set') ensure(field==='present' && typeof e.value==='boolean' && nodes[root]?.kind==='entity','Invalid state change');
      if(e.op==='tween') {
        const n=nodes[e.target];
        ensure(n?.kind==='input' && Number.isFinite(e.to) && n.range[0]<=e.to && n.range[1]>=e.to,'Invalid motion');
      }
    }
    const schedule=align(events,track?structuredClone(track):null);
    return freeze({unit,nodes,views,events,...schedule});
  }
  function calculate(node,values) {
    return evalExpr(node.expr,values);
  }
  function boardStateAt(plan, position, overrides, reduced) {
    const ms = clamp(position, 0, plan.ms);
    const values = Object.create(null);
    const hidden = Object.create(null);
    const removed = Object.create(null);
    const marks = Object.create(null);
    const notes = Object.create(null);
    const underlines = Object.create(null);
    const sends = [];
    let focus = null, cue = null, progress = 0, pen = null;
    // A connection makes no sense without the two things it connects, and an
    // attached object makes no sense without what it hangs on.
    const reveal = id => {
      hidden[id] = false;
      if(plan.holders[id] && hidden[plan.holders[id]]) reveal(plan.holders[id]);
      const {from, to} = plan.nodes[id] || {};
      if(from) hidden[from] = hidden[to] = false;
    };

    for(const n of Object.values(plan.nodes)) {
      if(n.kind==='input') values[n.id] = n.initial;
      if(n.kind==='thing' && n.note) notes[n.id] = n.note;
    }
    const draw=Object.create(null);
    // Blend named views on the same word clock as the parts, including after a seek.
    const poses=Object.create(null);
    const firstShowStep = plan.events.find(e => e.op === 'show'||e.op==='draw')?.at[0] ?? 0;
    for(const e of plan.events) {
      // A spatial draw traces a feature on the model. Keep the first model
      // visible during any silence before the first word.
      if(e.op==='draw'&&!own(hidden,e.target))hidden[e.target]=e.at[0]!==0||plan.views[e.target]?.kind!=='spatial@1';
      if(e.op==='show'&&!own(hidden,e.target))hidden[e.target]=e.at[0]>firstShowStep;
    }
    for(const id of plan.waits) hidden[id] = true;
    for(const e of plan.events) {
      const {start, stop} = plan.times[e.id];
      if(ms < start) break;
      if(plan.waits.includes(e.target) && hidden[e.target]) reveal(e.target);
      cue = e.id;
      progress = reduced || stop === null ? 1 : clamp((ms - start) / (stop - start), 0, 1);
      const t = e.target;
      switch(e.op) {
        case 'pose': {
          const [front,inside]=poses[t]||[0,0],u=progress*progress*(3-2*progress);
          poses[t]=[front*(1-u)+(e.pose==='front'?u:0),inside*(1-u)+(e.pose==='inside'?u:0)];
          break;
        }
        case 'draw': reveal(t);delete removed[t];draw[t]=progress;if(progress<1)pen=t;break;
        case 'show': reveal(t); if(plan.nodes[t]?.kind==='asset')delete removed[t]; break;
        case 'remove': removed[t] = true; break;
        case 'set':
          values[t] = progress === 1 ? e.to : values[t] + progress * (e.to - values[t]);
          break;
        case 'send': {
          reveal(t);
          const end = stop ?? (start + 900);
          if(ms <= end + 700) {
            sends.push({id:e.id, target:t, text:e.text||'', back:!!e.back, progress:reduced?1:clamp((ms-start)/(end-start),0,1)});
          }
          break;
        }
        case 'mark':
          if(e.as==='plain') delete marks[t]; else marks[t] = e.as;
          break;
        case 'note': notes[t] = e.text; break;
        case 'focus': focus = t; break;
        case 'underline': underlines[t] = e.words; break;
      }
    }
    for(const [id, value] of Object.entries(overrides)) {
      const n = plan.nodes[id];
      ensure(n?.kind==='input' && Number.isFinite(value) && n.range[0]<=value && value<=n.range[1],'Invalid exploration');
      values[id] = value;
    }
    for(const id of plan.derivedOrder) {
      values[id] = evalExpr(plan.nodes[id].expr, values);
    }
    const word = plan.words.findLastIndex(([t]) => t <= ms);
    const step = Math.max(0, (plan.stepTimes||[]).findLastIndex(s => s.start <= ms));
    const visible = Object.create(null);
    for(const [k, v] of Object.entries(hidden)) visible['show:'+k] = !v;
    return freeze({ms, values, visible, cue, progress, word, step, board:{hidden, removed, marks, notes, underlines, sends, focus, draw, pen,poses}});
  }
  function stateAt(plan,position,overrides={},reduced=false) {
    ensure(Number.isFinite(position),'Invalid playhead');
    if(plan.isBoard) return boardStateAt(plan, position, overrides, reduced);
    const ms=clamp(position,0,plan.ms), values=Object.create(null), visible=Object.create(null);
    let cue=null, progress=0;
    for(const n of Object.values(plan.nodes)) {
      if(n.kind==='constant') values[n.id]=n.value;
      if(n.kind==='input') values[n.id]=n.initial;
      if(n.kind==='entity') values[n.id]={...n};
    }
    for(const event of plan.events) {
      const {start,stop}=plan.times[event.id];
      if(ms<start)break;
      cue=event.id;
      progress=reduced||stop===null?1:clamp((ms-start)/(stop-start),0,1);
      const k=event.target;
      switch(event.op) {
        case 'tween': values[k]=progress===1?event.to:values[k]+progress*(event.to-values[k]);break;
        case 'set': values[k.split('.')[0]].present=event.value;break;
        case 'resolve': visible.outcome=values[k].observed;delete visible.inspect;break;
        case 'inspect': visible.inspect=reduced ? .5 : progress;break;
        case 'trace': visible.trace=k;break;
        case 'reveal': visible[k]=true;break;
      }
    }
    for(const [id,value] of Object.entries(overrides)) {
      const n=plan.nodes[id];
      ensure(n?.kind==='input' && Number.isFinite(value) && n.range[0]<=value && value<=n.range[1],'Invalid exploration');
      values[id]=value;
    }
    for(const n of Object.values(plan.nodes)) {
      if(n.kind==='derived')values[n.id]=calculate(n,values);
      if(n.kind==='relation'){
        const a=values[n.from],b=values[n.to];
        values[n.id]=a.present && b.present && a.sessionId===b.sessionId;
      }
    }
    for(const view of Object.values(plan.views)) if(view.kind==='geometry.square@1'){
      const ratio=values[view.side]/values[view.tileSide];
      const whole=Math.abs(ratio-Math.round(ratio))<1e-8;
      const key=view.id+'.tiles';
      visible[key]=whole && (visible[key]||own(overrides,view.side))?Math.round(ratio):0;
    }
    const word=plan.words.findLastIndex(([t])=>t<=ms);
    return freeze({ms,values,visible,cue,progress,word});
  }
  return {capabilities:()=>({version:'drawing.v1',compositions:[...compositions],views:[...kinds,...boardViews],operations:[...ops,...boardOps]}),
    prepare,align,calculate,evalExpr,stateAt};
})();
if(typeof module!=='undefined')module.exports=SketchlingDrawing;
