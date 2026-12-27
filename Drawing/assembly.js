// Kinematics in local drawing units. Time enters only through boardStateAt.
// The player and SVG exporter use the very same transforms and annotations.
const SketchlingAssembly=(()=>{
  'use strict';
  const strokes=typeof module==='undefined'?SketchlingStrokes:require('./strokes.js');
  const words=typeof module==='undefined'?SketchlingText:require('./text.js');
  const colors={blue:'#5266df',mint:'#269d83',coral:'#e85f43',gold:'#e19724',ink:'#27294d',steel:'#687a96'};
  // Water in a grey or dark tank still has to look like water.
  const liquid=c=>['steel','ink'].includes(c)?'#58a6ec':colors[c];
  const shapes='bar block disc gear wheel pulley weight tank pipe triangle line'.split(' ');
  // The name gives the hinge and the way the other end goes. The values are that
  // free end, seen from the middle, and the sign of the turn. Models read these
  // names correctly. A name for the moving end (leftEndUp) was read as the hinge.
  const swings={hingeRightSwingUp:[-1,0,1],hingeRightSwingDown:[-1,0,-1],hingeLeftSwingUp:[1,0,-1],hingeLeftSwingDown:[1,0,1],
    hingeBottomSwingLeft:[0,-1,-1],hingeBottomSwingRight:[0,-1,1],hingeTopSwingLeft:[0,1,1],hingeTopSwingRight:[0,1,-1]};
  const joints=['fixed','slideX','slideY','rotate','mesh','left','right','fill','flow','split','scale','trace',...Object.keys(swings)];
  const deg=Math.PI/180,round=x=>Math.round(x*1000)/1000;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const rotate=(x,y,a)=>[x*Math.cos(a*deg)-y*Math.sin(a*deg),x*Math.sin(a*deg)+y*Math.cos(a*deg)];
  const cache=new WeakMap();
  const check=(ok,msg)=>{if(!ok)throw Error('Invalid assembly: '+msg)};
  function validate(view,nodes){
    const input=nodes[view.drive],seen=new Map(),slots=new Set();
    check(input?.kind==='input'&&input.range[1]>input.range[0],'drive');
    check(Array.isArray(view.parts)&&view.parts.length>=2&&view.parts.length<=12,'part count');
    for(const p of view.parts){
      check(typeof p.id==='string'&&nodes[p.id]?.kind==='asset'&&nodes[p.id].view===view.id&&!seen.has(p.id)&&
        typeof p.label==='string'&&p.label.trim()&&p.label.length<=80&&shapes.includes(p.shape)&&
        joints.includes(p.joint)&&Object.hasOwn(colors,p.color)&&typeof p.color==='string','part');
      check([p.x,p.y,p.w,p.h,p.travel].every(Number.isFinite)&&Math.abs(p.x)<=600&&Math.abs(p.y)<=600&&
        p.w>=2&&p.w<=400&&p.h>=2&&p.h<=400&&Math.abs(p.travel)<=1080,'geometry');
      const q=seen.get(p.parent);
      check(q||p.parent==='','parent');
      if(['tank','pipe','weight'].includes(p.shape))check(p.w>=10&&p.h>=10,'clearance');
      if(p.shape==='gear')check(Number.isInteger(p.w)&&p.w>=8&&p.w<=48&&(!q||['mesh','fixed','rotate'].includes(p.joint)),'teeth or axle');
      if(p.shape==='pulley')check(!q&&p.joint==='rotate'&&p.w>=24,'pulley');
      if(['left','right','mesh'].includes(p.joint)){
        const key=p.parent+'.'+p.joint;
        check(!slots.has(key),'occupied joint');slots.add(key);
        if(p.joint==='mesh')check(q?.shape==='gear'&&p.shape==='gear','gear connection');
        else check(q?.shape==='pulley'&&p.shape==='weight'&&p.w<=q.w-2&&
          p.y+Math.min(0,q.travel*(p.joint==='left'?-1:1))>=p.h/2+8,'rope clearance');
      }
      const needs=({fill:'tank',flow:'pipe',split:'block',trace:'line'})[p.joint];
      if(needs)check(p.shape===needs,'joint and shape');
      if(p.joint==='scale')check(p.travel>=.1&&p.travel<=4,'scale');
      if(Object.hasOwn(swings,p.joint))check(['bar','block','line','pipe'].includes(p.shape)&&p.travel>=1&&p.travel<=1080,'swing');
      if(['rotate','slideX','slideY','split'].includes(p.joint))check(p.travel!==0,'travel');
      seen.set(p.id,p);
    }
    for(const p of view.parts)if(p.shape==='pulley')check(slots.has(p.id+'.left')&&slots.has(p.id+'.right'),'rope ends');
  }
  function solve(view,fraction){
    const t=clamp(fraction),positions=new Map();
    for(const p of view.parts){
      const parent=positions.get(p.parent),j=p.joint;
      const radius=p.shape==='gear'?3*p.w:p.w/2;
      const circle=['disc','wheel','pulley','gear'].includes(p.shape);
      const width=p.shape==='gear'?2*(radius+6):p.w,height=circle?width:p.h;
      let x=p.x,y=p.y,angle=0,turn=0,scale=1,rope=0;
      if(j==='slideX')x+=p.travel*t;
      if(j==='slideY')y+=p.travel*t;
      if(j==='rotate')angle=turn=p.shape==='pulley'?p.travel*t/radius/deg:p.travel*t;
      if(j==='scale')scale=1+(p.travel-1)*t;
      if(Object.hasOwn(swings,j)){
        const [ux,uy,sign]=swings[j],rx=ux*p.w/2,ry=uy*p.h/2;
        angle=turn=sign*p.travel*t;
        const [dx,dy]=rotate(rx,ry,angle);
        x+=dx-rx;y+=dy-ry;
      }
      if(parent){
        if(j==='mesh'){
          // The pitch circles touch, and the next tooth enters the opposite gap.
          const ratio=parent.part.w/p.w;
          x=parent.x+parent.radius+radius;y=parent.y;
          turn=-parent.turn*ratio;angle=180+180/p.w-parent.angle*ratio;
        }else if(j==='left'||j==='right'){
          const sign=j==='left'?-1:1;
          rope=p.y+sign*parent.part.travel*t-p.h/2;
          x=parent.x+sign*parent.radius;y=parent.y+rope+p.h/2;
        }else{
          const [dx,dy]=rotate(x*parent.scale,y*parent.scale,parent.angle);
          x=parent.x+dx;y=parent.y+dy;scale*=parent.scale;
          angle+=parent.angle;turn+=parent.turn;
        }
      }
      const w=width+(j==='split'?Math.abs(p.travel)*t:0);
      const c=Math.abs(Math.cos(angle*deg)),s=Math.abs(Math.sin(angle*deg));
      const rx=(circle?width:c*w+s*height)*scale/2,ry=(circle?height:s*w+c*height)*scale/2;
      positions.set(p.id,{part:p,x,y,angle,turn,scale,radius,width,height,rx,ry,rope,t,root:parent?.root||p.id});
    }
    return positions;
  }
  const isRound=o=>['disc','wheel','pulley','gear'].includes(o.part.shape);
  const corners=o=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>{
    const [dx,dy]=rotate(x*o.width*o.scale/2,y*o.height*o.scale/2,o.angle);return [o.x+dx,o.y+dy]});
  // Free space between two parts as they are drawn, turned or not. 0 when they touch.
  function gap(a,b){
    const axes=[a,b].filter(o=>!isRound(o)).flatMap(o=>[rotate(1,0,o.angle),rotate(0,1,o.angle)]);
    const near=(o,x,y)=>corners(o).reduce((m,c)=>Math.hypot(c[0]-x,c[1]-y)<Math.hypot(m[0]-x,m[1]-y)?c:m);
    for(const [o,r] of [[a,b],[b,a]])if(isRound(r)){
      const [x,y]=isRound(o)?[o.x,o.y]:near(o,r.x,r.y),d=Math.hypot(x-r.x,y-r.y);
      if(d>0)axes.push([(x-r.x)/d,(y-r.y)/d]);
    }
    const span=(o,[x,y])=>{
      const all=isRound(o)?[-1,1].map(k=>o.x*x+o.y*y+k*o.radius*o.scale):corners(o).map(c=>c[0]*x+c[1]*y);
      return [Math.min(...all),Math.max(...all)];
    };
    return Math.max(0,...axes.map(k=>{const [p,q]=[span(a,k),span(b,k)];return Math.max(p[0]-q[1],q[0]-p[1])}));
  }
  // Parts that touch their parent at rest and turn around a middle nothing holds.
  function turningLoose(view){
    const pose=solve(view,0),found=[];
    for(const p of view.parts){
      const o=pose.get(p.id),q=pose.get(p.parent);
      if(p.joint!=='rotate'||!q||gap(o,q)>2)continue;
      const mine=new Set([p.id]);
      for(const c of view.parts)if(mine.has(c.parent))mine.add(c.id);
      const pin={...o,part:{shape:'disc'},radius:Math.min(p.w,p.h)/2+1,scale:1};
      if([...pose.values()].every(k=>mine.has(k.part.id)||k.root!==o.root||gap(pin,k)>0))found.push([p.id,p.parent]);
    }
    return found;
  }
  // A fixed camera for the complete stroke. Sample both endpoints and intermediate
  // angles, including invisible parts. Intentional parent/child overlap is allowed.
  function inspect(view){
    if(cache.has(view))return cache.get(view);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    const issues=new Set();
    for(const p of view.parts){
      const q=view.parts.find(q=>q.id===p.parent);
      if(p.joint==='rotate'&&q?.joint==='rotate'&&p.travel===q.travel)issues.add(
        `${p.id} turns ${p.travel} by itself while ${q.id} also carries it round by ${q.travel}, so it turns ${p.travel*2}. Make the joint of ${p.id} "fixed", and put its center half its length away from ${q.id}`);
    }
    for(const [k,p] of view.parts.entries())for(const q of view.parts.slice(0,k))
      if(p.parent&&p.parent===q.parent&&p.joint==='fixed'&&q.joint==='fixed'&&p.shape===q.shape&&p.w===q.w&&Math.hypot(p.x-q.x,p.y-q.y)<3)
        issues.add(`${q.id} and ${p.id} sit on the same spot. x and y are measured from the middle of ${p.parent}`);
    const loose=turningLoose(view),start=solve(view,0),slid=new Set();
    for(let i=0;i<=96;i++){
      const pose=solve(view,i/96);
      for(const p of view.parts)if(/^slide/.test(p.joint)&&p.parent&&gap(pose.get(p.id),pose.get(p.parent))>2&&!slid.has(p.id)){
        const o=pose.get(p.id),mine=new Set([p.id]);
        for(const c of view.parts)if(mine.has(c.parent))mine.add(c.id);
        // It left what it was touching, and nothing else holds it now.
        if(gap(start.get(p.id),start.get(p.parent))<=2&&[...pose.values()].every(k=>mine.has(k.part.id)||k.root!==o.root||gap(o,k)>2)){
          slid.add(p.id);
          issues.add(`${p.id} slides right off ${p.parent}, and then nothing holds it. Give it less travel, or make it long enough that one end stays on ${p.parent}`);
        }
      }
      for(const [p,q] of loose)if(gap(pose.get(p),pose.get(q))>2)issues.add(
        `${p} turns around its own middle and comes off ${q}. When one end is held, use a hinge joint such as hingeLeftSwingUp, which keeps that end in place`);
      const positions=[...pose.values()];
      // Follow contact outward from every root. A fixed part must be held by something.
      const held=new Set(positions.filter(p=>!p.part.parent)),touch=(p,q)=>p.root===q.root&&
        Math.abs(p.x-q.x)<=p.rx+q.rx+1&&Math.abs(p.y-q.y)<=p.ry+q.ry+1;
      for(const p of held)for(const q of positions)if(!held.has(q)&&(q.part.joint!=='fixed'&&q.part.parent===p.part.id||touch(p,q)))held.add(q);
      for(const {part:p} of positions.filter(p=>!held.has(p)))issues.add(
        `there is a gap between ${p.id} and ${p.parent}, which should hold it. x and y are measured from the middle of ${p.parent}, w goes across and h goes down`);
      for(const [k,a] of positions.entries()){
        x0=Math.min(x0,a.x-a.rx);x1=Math.max(x1,a.x+a.rx);
        y0=Math.min(y0,a.y-a.ry);y1=Math.max(y1,a.y+a.ry);
        for(const b of positions.slice(0,k)){
          if(a.root===b.root)continue;
          const overlap=(d,l,r)=>Math.abs(d)<l+r-.45*Math.min(l,r);
          if(overlap(a.x-b.x,a.rx,b.rx)&&overlap(a.y-b.y,a.ry,b.ry))
            issues.add(`${b.part.id} and ${a.part.id} overlap while moving. Move them apart, or make one the parent of the other`);
        }
      }
    }
    const bounds={cx:(x0+x1)/2,cy:(y0+y1)/2,w:x1-x0,h:y1-y0,issues:[...issues]};
    if(Object.isFrozen(view))cache.set(view,bounds);
    return bounds;
  }
  const point=(r,a)=>[round(r*Math.cos(a)),round(r*Math.sin(a))];
  function outline(o){
    const {part:p,radius:r,width:w,height:h}=o;
    if(p.shape==='gear'){
      const pts=[],step=2*Math.PI/p.w;
      for(let i=0;i<p.w;i++)for(const [f,offset] of [[-.5,-6],[-.34,-6],[-.235,0],[-.16,5],[.16,5],[.235,0],[.34,-6]])
        pts.push(point(r+offset,(i+f)*step));
      return pts;
    }
    if(['disc','wheel','pulley'].includes(p.shape))return Array.from({length:72},(_,i)=>point(r,(i/36-.5)*Math.PI));
    if(p.shape==='triangle')return [[0,-h/2],[w/2,h/2],[-w/2,h/2]];
    if(p.shape==='line')return [[-w/2,0],[w/2,0]];
    return [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
  }
  const poly=points=>'M'+points.map(p=>p.map(round).join(' ')).join('L');
  function shape(o){
    const {part:p}=o,swing=Object.hasOwn(swings,p.joint)&&swings[p.joint];
    if(!swing)return body(o);
    // A pin marks the end that stays.
    const thick=Math.min(p.w,p.h),r=Math.max(2.4,thick*.36),x=-swing[0]*(p.w/2-thick/2),y=-swing[1]*(p.h/2-thick/2);
    return body(o)+`<circle cx="${x}" cy="${y}" r="${r}" fill="${colors.ink}"/><circle cx="${x}" cy="${y}" r="${r*.42}" fill="#fff8e9"/>`;
  }
  function body(o){
    const {part:p,radius:r,width:w,height:h,t}=o,c=colors[p.color],ink=colors.ink;
    const circle=(rad,color,x=0,y=0)=>`<circle cx="${x}" cy="${y}" r="${rad}" fill="${color}"/>`;
    const box=(x,y,a,b,fill,rx=3)=>`<rect x="${x}" y="${y}" width="${a}" height="${b}" rx="${rx}" fill="${fill}"/>`;
    const path=(d,stroke,width)=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
    switch(p.shape){
      case 'gear':case 'wheel':case 'pulley':{
        const gear=p.shape==='gear';
        const body=gear?`<path d="${poly(outline(o))}Z" fill="${c}"/>`:circle(r,c);
        const inner=r*(gear ? .68 : .82);
        const holes=Array.from({length:6},(_,i)=>{
          const [x,y]=point(inner*.67,Math.PI*(i+.5)/3);
          return circle(inner*.19,'#fff8e9',x,y);
        }).join('');
        return body+circle(inner,'#ffffff35')+holes+
          `<circle r="${inner}" fill="none" stroke="#fffeef" stroke-width="1.6" opacity=".62"/>`+
          path(`M0 ${-inner*.24}V${-inner*.94}`,'#fff8e9',r*.095)+circle(r*.235,ink)+circle(r*.113,'#fff8e9')+
          circle(r*.072,'#ffdb64',0,-inner*.9);
      }
      case 'disc':return circle(r,c)+circle(r*.36,'#ffffff50',-r*.26,-r*.24);
      case 'triangle':return `<path d="${poly(outline(o))}Z" fill="${c}"/>`;
      case 'line':return path(`M${-w/2} 0h${w*(p.joint==='trace'?t:1)}`,c,h);
      case 'tank':{
        const level=(h-6)*(p.joint==='fill'?t:0);
        return box(-w/2,-h/2,w,h,'#dceff8',6)+(level>0?box(3-w/2,h/2-3-level,w-6,level,liquid(p.color),2):'')+
          `<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="6" fill="none" stroke="${c}" stroke-width="4"/>`+
          path(`M${7-w/2} ${7-h/2}v${h-14}`,'#fff9',3);
      }
      case 'pipe':{
        // The liquid runs along the longer side, so an upright pipe pours down.
        const bore=Math.min(w,h),run=h>w?`M0 ${4-h/2}V${h/2-4}`:`M${4-w/2} 0H${w/2-4}`;
        return box(-w/2,-h/2,w,h,ink,Math.min(6,bore/2))+box(2-w/2,2-h/2,w-4,h-4,c,Math.min(4,bore/2-2))+
          `<path d="${run}" stroke="#fff" stroke-width="${round(bore*.18)}" stroke-dasharray="5 10" stroke-dashoffset="${p.joint==='flow'?-t*(p.travel||90):0}"/>`;
      }
      case 'weight':
        return box(-w/2,-h/2,w,h,c,6)+box(4-w/2,4-h/2,w-8,4,'#fff6',2)+
          box(-w*.25,h*.12,w*.5,h*.15,'#14144133')+circle(w*.08,ink,0,-h/2);
      case 'block':
        if(p.joint==='split'){
          const gap=Math.abs(p.travel)*t/2;
          return box(-gap-w/2,-h/2,w/2,h,c)+box(gap,-h/2,w/2,h,c);
        }
        return box(-w/2,-h/2,w,h,c,5)+box(-w*.38,-h*.38,w*.76,h*.16,'#ffffff55');
      default:return box(-w/2,-h/2,w,h,c,Math.min(w,h)/2)+
        (h>w?box(-w*.32,-h*.42,w*.22,h*.84,'#ffffff55',2):box(-w*.42,-h*.32,w*.84,h*.22,'#ffffff55',2));
    }
  }
  // A turning gear counts in whole degrees. At rest it shows the exact angle.
  const angleShown=(turn,t)=>t>0&&t<1?Math.round(turn):Math.round(turn*10)/10;
  function paint(view,{state,plan,part,label,rect,compact}){
    const [lo,hi]=plan.nodes[view.drive].range,drive=state.values[view.drive];
    const positions=solve(view,(drive-lo)/(hi-lo)),bounds=inspect(view);
    const height=compact?388:292,center=height/2,half=compact?173:184;
    // Always check the actual pose, too. A high-speed joint can reach an
    // extremum in between two of the camera samples.
    let zoom=Math.min(3.6,(half*2-16)/bounds.w,(height-54)/bounds.h);
    for(const o of positions.values()){
      zoom=Math.min(zoom,half/(Math.abs(o.x-bounds.cx)+o.rx),(height/2-12)/(Math.abs(o.y-bounds.cy)+o.ry));
    }
    const hidden=new Set(),notes=[],b=state.board;
    let body=rect(6,4,628,height-8,18,'#fff6e4'),pencil='';
    for(const o of positions.values()){
      const {part:p,x,y,rx,ry,scale,angle,turn}=o;
      if(b.hidden[p.id]||b.removed[p.id]||hidden.has(p.parent)){hidden.add(p.id);continue}
      const sx=320+(x-bounds.cx)*zoom,sy=center+(y-bounds.cy)*zoom;
      const color=colors[p.color],focus=b.focus===p.id||b.focus===view.id;
      const mark=({good:'#19785e',bad:'#c4462c',new:'#465ae2'})[b.marks[p.id]]||color;
      const width=rx*zoom,hh=ry*zoom,hot=focus||b.marks[p.id];
      let inner=hot?rect(sx-width-6,sy-hh-6,2*width+12,2*hh+12,11,'none',mark,2):'';
      if(o.rope)inner+=`<path d="M${sx} ${sy-hh}v${-o.rope*zoom}" stroke="#393653" stroke-width="4"/>`;
      if(p.shape==='pulley'){
        const r=o.radius*zoom;
        inner+=`<path d="M${sx-r} ${sy}a${r} ${r} 0 0 1 ${2*r} 0" stroke="#393653" stroke-width="5" fill="none"/>`;
      }
      const draw=b.draw[p.id],tracing=draw!==undefined&&draw<1;
      const trace=tracing?strokes.trace(shape(o),draw):null;
      inner+=`<g transform="translate(${round(sx)} ${round(sy)}) rotate(${round(angle)}) scale(${zoom*scale})">${trace?trace.markup:shape(o)}</g>`;
      if(trace?.tip&&b.pen===p.id){
        const [dx,dy]=rotate(...trace.tip,angle);
        pencil=strokes.pencil([sx+dx*zoom*scale,sy+dy*zoom*scale],draw);
      }
      const value=p.shape==='gear'?angleShown(turn,o.t):drive,unit=p.shape==='gear'?'°':plan.nodes[view.drive].unit;
      const title=p.label+' · '+round(value)+' '+unit;
      body+=part(view,p.id,'part',title,inner,value,unit,{joint:p.joint,parent:p.parent,drive:view.drive,travel:round(drive),angle:round(turn),center:[round(x),round(y)]});
      notes.push({o,p,sx,sy,width,hot,mark,title,value,unit});
    }
    // Reserve two label columns. Distribute vertically in the same order as
    // the physical parts, keeping connectors outside the text.
    const columns=[[],[]];
    for(const n of notes.sort((a,b)=>a.sx-b.sx)){
      const side=n.sx<317?0:n.sx>323?1:Number(columns[0].length>columns[1].length);
      columns[columns[side].length>=6?1-side:side].push(n);
    }
    for(const [side,list] of columns.entries()){
      list.sort((a,b)=>a.sy-b.sy);
      const gap=Math.min(60,(height-44)/Math.max(1,list.length-1));
      for(const [i,n] of list.entries()){
        const {p,sx,sy,width,hot,mark,title,value,unit}=n;
        const y=Math.max(26+gap*i,Math.min(height-26-gap*(list.length-i-1),sy));
        n.y=i?Math.max(y,list[i-1].y+gap):y;
        // Place the dot on the transformed geometry, not the bounding box.
        const {o}=n,sign=side?1:-1,goal=side?509:131;
        const factor=p.shape==='triangle' ? .35 : p.shape==='gear' ? .78 : .91;
        let dx=sign*width*factor,dy=0;
        if(!['gear','disc','pulley','wheel','weight'].includes(p.shape)){
          const edge=o.width*(Math.cos(o.angle*deg)<0?-1:1)*sign*factor/2;
          [dx,dy]=rotate(edge*zoom*o.scale,0,o.angle);
        }
        const near=sx+dx,targetY=sy+dy;
        const name=words.fit(p.label,110,{lines:2,size:compact?18:15,min:compact?12:11});
        const color=hot?mark:'#282848',x=side?568:72;
        const row=name.size+1,down=(name.lines.length-1)*row/2;
        const text=name.lines.map((l,i)=>label(x,n.y+5-down+i*row,l,name.size,color,hot?800:660)).join('');
        const detail=p.shape==='gear'?label(x,n.y+23+down,value+'°',13,colors[p.color],700):'';
        body+=`<path d="M${goal} ${n.y}L${near} ${targetY}" fill="none" stroke="${mark}" stroke-width="${hot?2.2:1.3}" opacity=".75" pointer-events="none"/><circle cx="${near}" cy="${targetY}" r="3" fill="${mark}" stroke="#fff" pointer-events="none"/>`+
          `<g aria-hidden="true" pointer-events="none">${text}${detail}</g>`;
      }
    }
    return {body:`<g stroke-linecap="round" stroke-linejoin="round">${body}${pencil}</g>`,h:height,issues:bounds.issues};
  }
  return {validate,solve,inspect,paint};
})();
if(typeof module!=='undefined')module.exports=SketchlingAssembly;
