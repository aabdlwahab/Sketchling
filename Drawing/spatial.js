// Orthographic Board models. Input is a checked view and one playback frame.
// No DOM or clock here: the lesson checker, exported stills and player agree.
const SketchlingSpatial=(()=>{
  'use strict';
  const words=typeof module==='undefined'?SketchlingText:require('./text.js');
  const strokes=typeof module==='undefined'?SketchlingStrokes:require('./strokes.js');
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),rad=Math.PI/180;
  const interp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  const round=x=>Math.round(100*x)/100;
  function validate(v,nodes,events){
    const n=nodes[v.drive],check=(ok,why)=>{if(!ok)throw Error('Invalid 3D '+why)};
    check(['fault','cube','crank'].includes(v.model),'model');
    check(v.model!=='fault'||['down','up','right','left'].includes(v.slip),'slip');
    check(Array.isArray(v.labels)&&v.labels.length===3&&v.labels.every(s=>typeof s==='string'&&s.trim()&&[...s].length<=24),'labels');
    check(typeof v.drive==='string'&&n?.kind==='input'&&n.range[1]>n.range[0]&&typeof n.unit==='string','drive');
    const [lo,hi]=n.range;
    check(v.model==='fault'?lo===0&&hi<=1e12:v.model==='cube'?lo===0&&hi===100:lo>=-3600&&hi<=3600,'range');
    for(const e of events)if(e.op==='set'&&e.target===v.drive)
      check(Number.isFinite(e.to)&&e.to>=lo&&e.to<=hi,'motion');
  }

  // A center plane z + t(x+y) = 0. At half tilt the plane crosses two
  // vertices, so the neighboring edges must contribute each point only once.
const cube=Array.from({length:8},(_,i)=>[1,2,4].map(n=>i&n?1:-1));
const edges=[];
for(let k=0;k<8;k++)for(const bit of [1,2,4])if(!(k&bit))edges.push([cube[k],cube[k+bit]]);
function crossSection(t){
 const points=[],h=p=>p[2]+t*(p[0]+p[1]);
 for(const [a,b] of edges){
   const x=h(a),y=h(b);
   if(x*y>0)continue;
   const k=Math.abs(y-x)<1e-8?0:x/(x-y),p=interp(a,b,k);
   if(!points.some(q=>Math.hypot(...q.map((v,i)=>v-p[i]))<.0001))points.push(p);
 }
 const angle=p=>Math.atan2(p[1],p[0]);
 return points.sort((a,b)=>angle(a)-angle(b));
}
  // The piston pin stays on x=0. Pick the upper intersection with the
  // fixed-length rod's circle. Exploding the view never changes this solution.
  function crankPosition(degrees){
    const a=degrees*rad,r=.72,rod=1.92,x=r*Math.sin(a),z=r*Math.cos(a)-.95;
    return {pin:[x,z],piston:[0,z+Math.sqrt(rod*rod-x*x)]};
  }

  // A slip leaves part of the break uncovered on one side only, so look from
  // there. A sideways slip is measured on the ground, so look from higher up.
  const sideways=v=>v.slip==='right'||v.slip==='left';
  function cameraFor(v,value,blend,manual={}){
    const tilt=value/100,{model}=v,from=v.slip==='up'||v.slip==='right'?-1:1;
    const [home,front,inside]=model==='fault'?
        sideways(v)?[[28*from,43,0],[0,84,0],[41*from,37,1]]:[[28*from,21,0],[0,3,0],[41*from,25,1]]:
      model==='cube'?[[31-43*tilt,26-7*tilt,0],[0,0,0],[45,Math.atan2(1,Math.SQRT2*tilt)/rad,1]]:
      [[28,14,0],[0,0,0],[54,21,1]];
    const [a,b]=manual.pose?[+(manual.pose==='front'),+(manual.pose==='inside')]:blend||[0,0];
    const [yaw,pitch,open]=home.map((v,i)=>v+(front[i]-v)*a+(inside[i]-v)*b);
    return {yaw:manual.yaw??yaw,pitch:manual.pitch??pitch,open,zoom:manual.zoom??1};
  }

  function paint(v,{plan,state,part,label,compact,selected,camera}){
    const drive=plan.nodes[v.drive], value=state.values[v.drive], unit=drive.unit;
    const cam=cameraFor(v,value,state.board.poses[v.id],camera);
    const space={id:v.id,model:v.model,...v.slip&&{slip:v.slip},drive:v.drive,value,unit,...cam};
    const W=640,H=compact?415:356, blue='#3447ba',red='#be392c';
    const ca=Math.cos(cam.yaw*rad),sa=Math.sin(cam.yaw*rad),ce=Math.cos(cam.pitch*rad),se=Math.sin(cam.pitch*rad);
    const guided=camera?.yaw==null&&cam.zoom<=1.08;
    const chosen=key=>selected===v.id+'.'+v.id+'.'+key;
    // The voice points at a part by the place of its label: cut.2.
    const named={fault:[sideways(v)?'line':'bed','fault','offset'],cube:['cube','section','corners'],crank:['crank','rod','piston']}[v.model];
    const pointed=named[Number(String(state.board.focus||'').split(v.id+'.')[1])-1];
    const hot=key=>chosen(key)||pointed===key;
    // A label and the faces it names share one selection and one tab stop.
    const seen=new Set();
    function pick(key,title,body){
      if(seen.has(key))return '<g data-part="'+v.id+'.'+v.id+'.'+key+'" aria-pressed="'+chosen(key)+'">'+body+'</g>';
      seen.add(key);
      return part(v,v.id,key,title,body,value,unit,space);
    }
    const [first,second,third]=v.labels;
    const amount=n=>Number(n.toPrecision(5))+(unit?' '+unit:'');
    // An Arabic or Hebrew name with a number after it reads from the right, and
    // the number keeps its own direction: 3 m stays 3 m.
    const caption=(name,n)=>/[\u0590-\u08ff]/.test(name)?'\u2067'+name+' · \u2068'+n+'\u2069\u2069':name+' · '+n;
    let scale,ox,oy;
function project([x,y,z]){
 return [ox+scale*(ca*x-sa*y),oy+scale*((sa*x+ca*y)*se-z*ce)];
}
const xy=p=>p.map(round).join(',');
const path=(points,fill,stroke='none',width=1,more='')=>'<path d="M'+points.map(xy).join('L')+(fill==='none'?'':'Z')+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" '+more+'/>';
const poly=(points,...rest)=>path(points.map(project),...rest);
const dot=([x,y],r,fill,edge='none',sw=1)=>'<circle cx="'+round(x)+'" cy="'+round(y)+'" r="'+r+'" fill="'+fill+'" stroke="'+edge+'" stroke-width="'+sw+'"/>';
function fit(points,fraction,margin){
 scale=1;ox=oy=0;
 const a=points.map(project),xx=a.map(p=>p[0]),yy=a.map(p=>p[1]);
 const xmin=Math.min(...xx),xmax=Math.max(...xx),ymin=Math.min(...yy),ymax=Math.max(...yy);
 scale=cam.zoom*Math.min(W*fraction/(xmax-xmin),(H-margin)/(ymax-ymin));
 ox=W/2-scale*(xmin+xmax)/2;oy=H/2-scale*(ymin+ymax)/2;
}
    // Keep captions upright in screen space. Labels use the same escaping and
    // text fitting as the rest of the board, including in SVG exports.
    function tag(p,where,title,key,color){
      const f=words.fit(title,205,{size:compact?23:17,min:15,lines:2});
      const w=Math.max(...f.lines.map(t=>words.width(t,f.size)))+24,h=f.lines.length*f.size*1.18+12;
      const x=clamp(W*where[0],w/2+4,W-w/2-4),y=clamp(H*where[1],h/2+4,H-h/2-4);
      let body=path([p,[x+clamp(p[0]-x,-w*.36,w*.36),y]],'none',color,1.65)+dot(p,5,color,'#fffef6',2);
      body+='<rect x="'+(x-w/2)+'" y="'+(y-h/2)+'" width="'+w+'" height="'+h+'" rx="10" fill="'+(hot(key)?'#ffe279':'#fff')+'" stroke="'+color+'" stroke-opacity=".45"/>';
      f.lines.forEach((t,i)=>body+=label(x,y+f.size*(.34+(i-(f.lines.length-1)/2)*1.18),t,f.size,color,730));
      return pick(key,title,body);
    }
    function trace(lines){
      const f=state.board.draw[v.id];
      if(f==null||f>=1)return '';
      const n=lines.reduce((s,l)=>s+l.length-1,0);
      let left=f*n,body='',tip;
      for(const line of lines){
        const upto=Math.min(line.length-1,left),i=Math.floor(upto);
        const done=line.slice(0,i+1);
        tip=interp(line[i],line[i+1]||line[i],upto-i);
        done.push(tip);
        body+=path(done,'none','#ad4428',5)+path(done,'none','#ffed91',2.8);
        left-=line.length-1;
        if(left<=0)break;
      }
      return '<g pointer-events="none">'+body+(tip?strokes.pencil(tip,f):'')+'</g>';
    }
const geologyDefs=`<defs>
<pattern id="sand" patternUnits="userSpaceOnUse" width=".34" height=".25">
 <path d="M.03 .08h.044m.13 .11h.07M.12 .04h.017" fill="none" stroke="#553d40" stroke-width=".013" stroke-linecap="round" opacity=".32"/>
 <circle cx=".12" cy=".16" r=".012" fill="#fff7df" opacity=".9"/><circle cx=".28" cy=".06" r=".01" fill="#6f4233" opacity=".45"/>
</pattern>
<pattern id="shale" patternUnits="userSpaceOnUse" width=".55" height=".16">
 <path d="M0 .03h.16m.045 0H.55M.08 .115h.36" stroke="#30364b" opacity=".25" stroke-width=".012"/>
 <path d="M.26 .05h.15" stroke="#fff" opacity=".55" stroke-width=".009"/>
</pattern>
<pattern id="striations" patternUnits="userSpaceOnUse" width=".22" height=".58">
 <path d="M.02 .12v.41M.102 .22v.29M.17 .03v.16" fill="none" stroke="#f3fbff" stroke-linecap="round" stroke-width=".015" opacity=".5"/>
</pattern>
<pattern id="turf" patternUnits="userSpaceOnUse" width=".51" height=".44">
 <path d="M.05 .03h.06m.2 .19h.07M.19 .32h.035" stroke="#355c46" stroke-width=".016" stroke-linecap="round" opacity=".4"/>
 <circle cx=".28" cy=".06" r=".022" fill="#ebeb9c"/><circle cx=".45" cy=".35" r=".014" fill="#edf7c2"/>
</pattern>
<linearGradient id="moss" x1="0%" x2="88%" y2="88%"><stop stop-color="#dce793"/><stop offset="1" stop-color="#93c989"/></linearGradient>
<radialGradient id="shade"><stop stop-color="#5a4b45" stop-opacity=".23"/><stop offset="1" stop-color="#4e4760" stop-opacity="0"/></radialGradient>
</defs>`;
function plane(origin,ex,ey){
 const [x,y]=project(origin),u=project(ex),v=project(ey);
 return '<g transform="matrix('+[u[0]-x,u[1]-y,v[0]-x,v[1]-y,x,y].map(a=>a.toFixed(4)).join(' ')+')">';
}
const heights=[-.94,-.68,-.43,-.25,-.055,.095,.345,.47,.715,.87,.96];
const strata=['#726979','#9690a2','#e9b57f','#f9d59b','#f4533e','#f8dba2','#bd764f','#eab477','#99644e','#6ca261'];
const bed=(x,y,k)=>heights[k]+(k>0&&k<9?.045*Math.sin(2.15*x+.51*y)+.022*Math.cos(3.2*y+x)+.012*Math.sin(4*x-1.3*y):0);
const L=2.21,B=1.22,flat=sideways(v);
function side(x,y,dx,dy,len,[shift,along,dz],inner,darken){
 const pt=t=>[x+dx*t+shift,y+dy*t+along,dz];
 let im=plane(pt(0),pt(1),[x+shift,y+along,dz+1]);
 const edges=heights.map((_,k)=>Array.from({length:17},(_,i)=>{
   const t=len*i/16;return [t,bed(x+dx*t,y+dy*t,k)];
 }));
 const outline=[[0,heights[0]],[len,heights[0]],[len,.96],[0,.96]];
 im+=path(outline,'#e0af77');
 strata.forEach((color,i)=>{
   const strip=[...edges[i],...edges[i+1].slice().reverse()];
   if(hot('bed')&&i!==4)color='#d3c6ac';
   im+=i===4&&!flat?pick('bed',first,path(strip,color,color,.007)):path(strip,color,color,.007);
   if(i!==4&&i!==9)im+=path(strip,i<2||i===6?'url(#shale)':'url(#sand)');
   if(i===4)im+=path(edges[i].map(([u,z])=>[u,z+ .086]),'none','#ffb697',.019,'pointer-events="none"');
   if(i===2||i===7)im+=path(edges[i].map(([u,z])=>[u,z+.043]),'none','#a95f42',.013);
 });
 im+=path(outline,'#272443','none',0,'pointer-events="none" opacity="'+darken+'"');
 if(inner)im+=pick('fault',second,path(outline,'#576fae','none',0,'opacity=".38"')+path(outline,'url(#striations)')+path(outline,'transparent','#3c3d7a',.019));
 else im+=path(outline,'transparent','#624a46',.011,'pointer-events="none"');
 return im+'</g>';
}
const forest=[[-1.75,-.51,.56],[-1.33,-.82,.42],[-1.42,-.29,.34],[-.63,.65,.39],[-.9,.82,.24],
 [.5,-.69,.41],[.82,-.82,.29],[1.77,.48,.49],[1.4,.76,.33],[1.88,-.76,.29]];
function tree([x,y,h],[shift,along,dz]){
 const v=[x+shift,y+along,.96+dz],p=project(v),top=project([v[0],v[1],v[2]+h]);
 const w=h*scale*.225;
 let a=path([p,interp(p,top,.5)],'none','#73483b',Math.max(1.4,w*.5));
 for(let j=0;j<3;j++){
  const level=.21+j*.213,r=w*(1-.19*j);
  const ring=Array.from({length:9},(_,k)=>{
   const t=k*Math.PI*.25;
   return [p[0]+Math.cos(t)*r,p[1]-level*h*ce*scale+Math.sin(t)*r*se];
  });
  const apex=interp(p,top,j===2?1:level+.45);
  for(let k=4;k<8;k++)a+=path([ring[k],ring[k+1],apex],'#236453','#236453',.4);
  for(let k=0;k<4;k++){
   const c=[['#1b554b','#256b54','#34805e','#469367'],['#186354','#2b7d5a','#449563','#65a96b'],['#2e7953','#419459','#70ac63','#96bd66']][j][k];
   a+=path([ring[k],ring[k+1],apex],c,c,.4);
  }
 }
 return a;
}
// Only the right block moves. Its layers, line and trees move with it.
function block(sign,gap,[along,dz]){
 const x=sign===1?0:-L,X=x+L,shift=sign*gap*.5,at=[shift,sign===1?along:0,sign===1?dz:0],xf=sa>0?X:x,yf=ca>0?B:-B;
 const trees=forest.filter(t=>sign*t[0]>0).sort((a,b)=>sa*(a[0]-b[0])+ca*(a[1]-b[1]));
 let s=side(x,yf,1,0,L,at,false,ca>=0?.02:.12);
 if(Math.abs(sa)>.0001)s+=side(xf,-B,0,1,B*2,at,xf===0,.19);
 const top=[[x,-B],[X,-B],[X,B],[x,B]];
 const [,b,h]=at,up=h+.96;
 s+=plane([shift,b,up],[1+shift,b,up],[shift,1+b,up]);
 s+=path(top,'url(#moss)','#477b57',.014);
 for(let j=0;j<4;j++){
  const a=x+.29+(.91*j)%1.62,b=Math.sin(j*2.96+.55)*.87;
  s+='<ellipse cx="'+a+'" cy="'+b+'" rx=".26" ry=".16" fill="#669b5e" opacity=".24"/>';
 }
 s+=path(top,'url(#turf)');
 if(flat){
  const band=[[x,-.15],[X,-.15],[X,.15],[x,.15]];
  s+=pick('line',first,path(band,hot('line')?'#ffe279':'#f7ead0','#a98a63',.02)+
   path([[x,0],[X,0]],'none','#e0513d',.05,'stroke-dasharray=".16 .1"'));
 }
 for(const [u,v,h] of trees)s+='<ellipse cx="'+(u+.115)+'" cy="'+(v+.035)+'" rx="'+(h*.42)+'" ry="'+(h*.21)+'" fill="#213e40" opacity=".26"/>';
 s+='</g>';
 for(const t of trees)s+=tree(t,at);
 return pick(sign<0?'left':'right',caption(third,amount(sign<0?0:value)),s);
}
    function geology(){
      // Relative display scale is fixed for the whole lesson. Opening the
      // fault is an illustrative separation, independent of the measured slip.
      const part=value/drive.range[1],gap=cam.open*1.5;
      const moved={down:[0,-.6*part],up:[0,.6*part],right:[.8*part,0],left:[-.8*part,0]}[v.slip];
      const points=[];
      // Fit every position of the moving block, so the scene keeps its size.
      const reach={down:[0,-.6],up:[0,.6],right:[.8,0],left:[-.8,0]}[v.slip];
      for(const s of [-1,1])for(const x of [0,L])for(const y of [-B,B])for(const z of [-.94,.96])
        for(const m of s>0?[0,1]:[0])points.push([s*(x+gap/2),y+m*reach[0],z+m*reach[1]]);
      for(const [x,y,h] of forest)for(const m of x>0?[0,1]:[0])
        points.push([x+Math.sign(x)*gap/2,y+m*reach[0],h+.96+m*reach[1]]);
      fit(points,compact?.96:.85,compact?110:65);
      const rear=sa>=0?-1:1;
      let a=geologyDefs+'<ellipse cx="320" cy="'+H*.82+'" rx="260" ry="63" fill="url(#shade)"/>';
      a+=block(rear,gap,moved)+block(-rear,gap,moved);
      // The same bed, or the same line on the ground, on either side.
      const face=ca>=0?B:-B;
      const at=(x,right)=>project([x+(right?1:-1)*gap/2,(flat?0:face)+(right?moved[0]:0),(flat?.96:bed(x,face,4)+.075)+(right?moved[1]:0)]);
      if(guided){
        // Mirror the captions with the camera, away from the uncovered face.
        const far=sa>=0,edge=x=>far?x:1-x;
        if(gap>1){
          const inner=far?project([-gap/2,.52,.36]):project([gap/2,.52+moved[0],.36+moved[1]]);
          a+=tag(inner,[edge(.61),.067],second,'fault',blue);
          a+=tag(at(far?1.39:-1.39,far),[edge(.83),flat?.1:.93],first,flat?'line':'bed',red);
        }else if(gap<.08){
          const p=at(0,false),q=at(0,true),d=Math.hypot(q[0]-p[0],q[1]-p[1]);
          const out=d>3?[(q[1]-p[1])*13/d,(p[0]-q[0])*13/d]:[0,0],off=r=>[r[0]+out[0],r[1]+out[1]];
          if(d>3)a+=path([p,off(p),off(q),q],'none','#262745',2);
          a+=tag(interp(off(p),off(q),.5),flat?[.8,.1]:[.81,.91],caption(third,amount(value)),'offset',blue);
          a+=tag(at(-1.55,false),flat?[.17,.1]:[.17,.88],first,flat?'line':'bed',red);
          if(hot('fault')){
            // The middle of the uncovered part of the break, or the closed crack.
            const [y,z]=moved.map(m=>m/2);
            a+=tag(project(d<=3?[0,.6,.96]:flat?[0,B+y,0]:[0,.4,.96+z]),flat?[.5,.93]:[.5,.067],second,'fault',blue);
          }
        }
      }
      a+=trace([false,true].map(right=>Array.from({length:17},(_,i)=>at(L*(i/16-(right?0:1)),right))));
      return a;
    }
    function geometry(){
      const t=value/100,pts=crossSection(t),eye=[sa*ce,ca*ce,se];
      const flat=cam.open>.999&&camera?.yaw==null;
      space.sides=pts.length;
      space.regular=t===0||t===1;
      fit(cube,.8,compact?88:53);
      let back='',front='',faces='';
      for(let j=0;j<3;j++){
        const hi=eye[j]>0?1:-1,axis=[0,1,2].filter(i=>i!==j);
        const angle=p=>Math.atan2(p[axis[1]],p[axis[0]]);
        const corners=cube.filter(p=>p[j]===hi).sort((a,b)=>angle(a)-angle(b));
        faces+=poly(corners,['#485cdf','#798dff','#a6baff'][j],'none',0,'opacity=".16"');
      }
      for(const [a,b] of edges){
        if(a.some((v,i)=>v===b[i]&&v*eye[i]>1e-8))front+=poly([a,b],'none',blue,2.35);
        else back+=poly([a,b],'none',blue,1.6,'stroke-dasharray="5 5" opacity=".64"');
      }
      const screen=pts.map(project);
      let s='<defs><linearGradient id="sectionPaint" x1="0%" x2="90%" y2="92%"><stop stop-color="#ffcc69"/><stop offset="1" stop-color="#ff735e"/></linearGradient>'+
        '<pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0v9" stroke="#953a2b" stroke-width="1.7" opacity=".24"/></pattern></defs>';
      s+=pick('cube',first,faces+back);
      let cut=path(screen,'url(#sectionPaint)',red,hot('section')?5:2.8,'fill-opacity=".92"')+path(screen,'url(#hatch)');
      const outline=caption(third,pts.length);
      if(flat){
        const lengths=screen.map(([x,y],i)=>{const p=screen[(i+1)%pts.length];return Math.hypot(p[0]-x,p[1]-y)});
        for(let i=0;i<pts.length;i++){
          const p=screen[i],q=screen[(i+1)%pts.length],mid=interp(p,q,.5);
          if(space.regular)cut+=path([interp([ox,oy],mid,.96),interp([ox,oy],mid,1.04)],'none','#912d20',2.5);
          else if(lengths[i]<Math.max(...lengths)-.01)cut+=path([p,q],'none','#7c193d',4);
        }
      }
      s+=pick('section',second+' · '+outline,cut);
      s+='<g pointer-events="none" opacity="'+(flat?.13:.94)+'">'+front+'</g>';
      s+=pick('corners',outline,screen.map(p=>dot(p,6,'#e5452f','#fff7de',2.4)).join(''));
      if(guided){
        const left=screen.reduce((a,b)=>a[0]<b[0]?a:b),right=screen.reduce((a,b)=>a[0]>b[0]?a:b);
        if(hot('cube'))s+=tag(cube.map(project).reduce((a,b)=>a[0]-a[1]>b[0]-b[1]?a:b),[.84,.12],first,'cube',blue);
        s+=tag(left,[.16,.14],second,'section',red)+tag(right,[.84,.86],outline,'corners',blue);
      }
      return s+trace([[...screen,screen[0]]]);
    }
    // Extrude a convex loop. Draw the far cap first and only those walls
    // facing the camera, then the near cap. The bearing pins run along y.
    function solid(base,axis,depth,fill,wall){
      const offset=p=>p.map((x,i)=>x+(i===axis?depth:0));
      const cap=base.map(offset);
      const [far,near]=[sa*ce,ca*ce,se][axis]>=0?[base,cap]:[cap,base];
      let result=poly(far,wall,wall,.7);
      const center=base.reduce((c,p)=>c.map((x,i)=>x+p[i]/base.length),[0,0,0]);
      const eye=[sa*ce,ca*ce,se],u=(axis+1)%3,v=(axis+2)%3;
      for(let i=0;i<base.length;i++){
        const p=base[i],q=base[(i+1)%base.length];
        const side=r=>(q[v]-p[v])*r[u]-(q[u]-p[u])*r[v];
        if(side(eye)*side(p.map((x,i)=>x-center[i]))>0)
          result+=poly([p,q,offset(q),offset(p)],wall,wall,.65);
      }
      return result+poly(near,fill,'#292e52',1.2);
    }
    function crank(){
      const {pin,piston}=crankPosition(value),hub=[0,-.95],split=cam.open;
      const rotorY=-.43-1.4*split,rodY=0,pistonY=.28+1.4*split;
      space.pin=pin;space.piston=piston;
      const ring=(a,r,y)=>Array.from({length:40},(_,i)=>{
        const t=i*Math.PI/20;return [a[0]+Math.sin(t)*r,y,a[1]+Math.cos(t)*r];
      });
      const place=(a,y)=>[a[0],y,a[1]];
      const disc=(a,r,y,d,c,k)=>solid(ring(a,r,y),1,d,c,k);
      const bar=(a,b,r,y,d,c,k)=>{
        const t=Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2;
        const loop=[a,b].flatMap(([x,z],i)=>Array.from({length:15},(_,j)=>{
          const theta=t+(i+j/14)*Math.PI;
          return [x+r*Math.cos(theta),y,z+r*Math.sin(theta)];
        }));
        return solid(loop,1,d,c,k);
      };
      const steel='#aabbd5',shadow='#535b7c';
      const bounds=[...ring(hub,1.05,rotorY),...ring(hub,1.05,rotorY+.28),...ring([0,1.82],.61,pistonY+.33),
        ...ring([0,1.82],.61,pistonY-.33),...ring([0,-1.7],.4,rodY+.3)];
      fit(bounds,.78,compact?88:46);
      // The path is the permitted motion of the pin, not another component.
      let s=poly([[0,pistonY,.25],[0,pistonY,1.69]],'none','#7889aa',1.8,'stroke-dasharray="5 5"');
      if(split>.01){
        s+=poly([place(pin,rotorY),place(pin,rodY+.27)],'none',blue,1.7,'stroke-dasharray="5 4"');
        s+=poly([place(piston,rodY),place(piston,pistonY+.14)],'none',blue,1.7,'stroke-dasharray="5 4"');
      }
      const wheel=disc(hub,1,rotorY,.25,'#556be3','#303d9f')+
        disc(hub,.84,rotorY+.25,.02,'#dbe4ff','#4252c0')+
        bar(hub,pin,.205,rotorY+.27,.05,'#465ae2','#3544a5')+
        disc(hub,.145,rotorY+.32,.06,steel,shadow)+disc(pin,.138,rotorY+.32,.16,'#ffbe62','#c27a2a');
      const rod=bar(pin,piston,.129,rodY-.11,.21,'#f08350','#903e2f')+
        bar(interp(pin,piston,.19),interp(pin,piston,.81),.043,rodY+.10,.012,'#ffc392','#bc502e')+
        [pin,piston].map(p=>disc(p,.21,rodY-.12,.25,'#ff9865','#a54531')+
          disc(p,.114,rodY+.13,.04,steel,shadow)+disc(p,.062,rodY+.17,.01,'#242f52',shadow)).join('');
      // The piston is a cylindrical slider with the wrist pin through its skirt.
      function barrel(z,h,r,c,w){
        const loop=ring([0,pistonY],r,z).map(([x,y,z])=>[x,z,y]);
        return solid(loop,2,h,c,w);
      }
      const z=piston[1];
      let head=barrel(z-.19,.57,.47,'#d9e3fa','#98aed2');
      for(const dz of [.12,.23])head+=barrel(z+dz,.05,.475,'#697f9e','#35435f');
      head+=barrel(z+.3,.09,.48,'#edf1ff','#778dac');
      head+=disc(piston,.122,pistonY+.45,.04,'#546783',shadow)+disc(piston,.067,pistonY+.49,.02,'#deebfd',shadow);
      const pieces=[pick('crank',first,wheel),pick('rod',second,rod),pick('piston',third,head)];
      s+=(ca>=0?pieces:pieces.reverse()).join('');
      if(guided){
        s+=tag(project(place(hub,rotorY+.3)),[.19,.84],first,'crank',blue);
        s+=tag(project(place(interp(pin,piston,.53),rodY+.11)),[.82,.56],second,'rod',red);
        s+=tag(project(place(piston,pistonY+.33)),[.18,.13],third,'piston',blue);
      }
      return s+trace([ring(hub,1,rotorY+.25).map(project)]);
    }
    const body=v.model==='fault'?geology():v.model==='cube'?geometry():crank();
    return {h:H,space,body:'<defs><clipPath id="modelBounds"><rect width="640" height="'+H+'"/></clipPath></defs>'+
      '<g data-spatial="'+v.id+'" clip-path="url(#modelBounds)" stroke-linejoin="round" stroke-linecap="round">'+body+'</g>'};
  }
  return {validate,paint,crossSection,crankPosition,cameraFor};
})();
if(typeof module!=='undefined')module.exports=SketchlingSpatial;
