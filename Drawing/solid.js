// Boxes, balls, cylinders and rods in front of a camera that can turn, and the
// worked scenes made of them. The engine calculated every number and every move
// beforehand. Nothing here knows an algorithm or reads a clock.
const SketchlingSolid=(()=>{
  'use strict';
  const words=typeof module==='undefined'?SketchlingText:require('./text.js');
  const rad=Math.PI/180,round=x=>Math.round(x*100)/100;
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  // Each color has a top, a lit side, a side in the shade and its own ink.
  const COLORS={
    sky:['#e6ecff','#c8d4fb','#a9b8ec','#191b40'],blue:['#8494f7','#5a6ee9','#4053c8','#ffffff'],
    violet:['#d9cbfb','#b09beb','#8f77d3','#191b40'],coral:['#ffc2ab','#f48e6c','#d26c4a','#191b40'],
    mint:['#c4f0dc','#8fd8ba','#69ba99','#191b40'],gold:['#ffedb0','#f9d36e','#deae45','#191b40'],
    steel:['#e9ecf4','#cbd1e1','#abb3ca','#191b40'],ink:['#656a97','#454a7a','#30345f','#ffffff'],
    paper:['#ffffff','#f1f2f8','#dfe2ee','#191b40'],
  };
  const EDGE='stroke="#2b2f5e" stroke-opacity=".42" stroke-width="1"';

  function lens(yaw,pitch,scale=1,ox=0,oy=0){
    const ca=Math.cos(yaw*rad),sa=Math.sin(yaw*rad),ce=Math.cos(pitch*rad),se=Math.sin(pitch*rad);
    const quarter=Math.round(yaw/90)*90*rad,u=[Math.cos(quarter),-Math.sin(quarter)],v=[Math.sin(quarter),Math.cos(quarter)];
    return {ca,sa,ce,se,scale,yaw,pitch,ox,oy,
      // Toward the reader: right, front and up.
      sight:[sa*ce,ca*ce,se],
      // The directions in which words on a top face read best from here.
      across:u.map(round),toward:v.map(round),
      project:([x,y,z])=>[ox+scale*(ca*x-sa*y),oy+scale*((sa*x+ca*y)*se-z*ce)],
      depth:([x,y,z])=>(sa*x+ca*y)*ce+z*se};
  }
  const poly=(points,fill,edge=EDGE)=>`<path d="M${points.map(p=>round(p[0])+' '+round(p[1])).join('L')}Z" fill="${fill}" ${edge}/>`;
  // Words lying on a face. The matrix leans them, the font keeps its real size.
  function lying(value,at,right,down,size,color){
    return `<text transform="matrix(${[...right,...down,...at].map(n=>n.toFixed(3)).join(' ')})" y="${round(size*.35)}" font-size="${round(size)}" fill="${color}" font-weight="720" text-anchor="middle">${esc(value)}</text>`;
  }
  const upright=(value,[x,y],size,color,weight=720,halo='')=>`<text x="${round(x)}" y="${round(y+size*.35)}" font-size="${round(size)}" fill="${color}" font-weight="${weight}" text-anchor="middle"${halo&&` stroke="${halo}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"`}>${esc(value)}</text>`;

  const box=(el,{project,sight,across,toward,scale,se,ce})=>{
    const [x,y,z]=el.p,[w,d,h]=el.s,[top,lit,dark,ink]=COLORS[el.c]||COLORS.sky,X=w/2,Y=d/2;
    const pt=(a,b,c)=>project([x+a*X,y+b*Y,z+c*h]);
    let out='';
    if(h>.001){
      const side=(nx,ny)=>{
        const a=nx?[[nx,1],[nx,-1]]:[[-1,ny],[1,ny]];
        return poly([pt(...a[0],0),pt(...a[1],0),pt(...a[1],1),pt(...a[0],1)],ny?lit:dark);
      };
      if(Math.abs(sight[0])>1e-6)out+=side(Math.sign(sight[0]),0);
      if(Math.abs(sight[1])>1e-6)out+=side(0,Math.sign(sight[1]));
    }
    if(se>1e-6)out+=poly([pt(-1,-1,1),pt(1,-1,1),pt(1,1,1),pt(-1,1,1)],top);
    if(!el.t&&!el.d)return out;
    const flat=v=>Math.abs(v[0])>.5?[w,d]:[d,w],[wide,deep]=flat(across);
    const lay=v=>{const o=project([0,0,0]),p=project(v);return [(p[0]-o[0])/scale,(p[1]-o[1])/scale]};
    // Words belong on the front of tall things and on top of flat ones. When
    // that face is seen edge on, the other one is easier to read.
    const front=el.f?ce>.35:se<.2,tall=front?h:deep;
    const middle=front?project([x+toward[0]*w/2,y+toward[1]*d/2,z+h/2]):project([x,y,z+h]);
    const right=lay([...across,0]),down=front?[0,ce]:lay([...toward,0]);
    if(el.d){
      const s=Math.min(wide,tall)*.9*scale/24;
      return out+`<g transform="matrix(${[...right.map(n=>n*s),...down.map(n=>n*s),...middle].map(n=>n.toFixed(3)).join(' ')}) translate(-12 -12)"><path d="${el.d}" fill="none" stroke="${el.ink||(ink==='#ffffff'?ink:'#4053c8')}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    }
    const size=Math.min(tall*.56,wide*.86/words.width(el.t,1),.62)*scale;
    return size<2?out:out+lying(el.t,middle,right,down,size,ink);
  };
  const ball=(el,{project,scale})=>{
    const [cx,cy]=project(el.p),r=el.s[0]*scale,[top,lit,dark,ink]=COLORS[el.c]||COLORS.sky;
    if(r<.4)return '';
    let out=`<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}" fill="${lit}" ${EDGE}/>`;
    out+=`<circle cx="${round(cx-r*.16)}" cy="${round(cy-r*.18)}" r="${round(r*.74)}" fill="${top}" opacity=".62"/>`;
    if(el.t)out+=upright(el.t,[cx,cy],Math.min(r*.92,1.72*r/words.width(el.t,1)),ink);
    return out;
  };
  const cylinder=(el,{project,scale,se,ce})=>{
    const [r,,h]=el.s,[top,lit,dark,ink]=COLORS[el.c]||COLORS.sky,[x,y,z]=el.p;
    const [cx,low]=project([x,y,z]),[,high]=project([x,y,z+h]),R=r*scale,q=Math.max(.01,R*se);
    const n=[cx-R,cx+R,cx+R*.35].map(round),a=`A${round(R)} ${round(q)} 0 0 `;
    let out=`<path d="M${n[0]} ${round(high)}V${round(low)}${a}0 ${n[1]} ${round(low)}V${round(high)}" fill="${lit}" ${EDGE}/>`;
    out+=`<path d="M${n[2]} ${round(high+q*.93)}V${round(low+q*.93)}${a}0 ${n[1]} ${round(low)}V${round(high)}${a}1 ${n[2]} ${round(high+q*.93)}Z" fill="${dark}" opacity=".6"/>`;
    out+=`<ellipse cx="${round(cx)}" cy="${round(high)}" rx="${round(R)}" ry="${round(q)}" fill="${top}" ${EDGE}/>`;
    if(el.t)out+=upright(el.t,el.f?[cx,(low+high)/2+q*.8]:[cx,high],Math.min(R*.8,1.5*R/words.width(el.t,1)),ink);
    return out;
  };
  // A pointer that stands on its tip.
  const cone=(el,{project,scale,se})=>{
    const [x,y,z]=el.p,[r,,h]=el.s,[top,lit]=COLORS[el.c]||COLORS.coral,tip=project([x,y,z]),[cx,cy]=project([x,y,z+h]),R=r*scale,q=Math.max(.01,R*se);
    return `<path d="M${round(tip[0])} ${round(tip[1])}L${round(cx-R)} ${round(cy)}A${round(R)} ${round(q)} 0 0 0 ${round(cx+R)} ${round(cy)}Z" fill="${lit}" ${EDGE}/><ellipse cx="${round(cx)}" cy="${round(cy)}" rx="${round(R)}" ry="${round(q)}" fill="${top}" ${EDGE}/>`;
  };
  const rod=(el,{project,scale})=>{
    const p=project(el.p),q=project(el.q),color=(COLORS[el.c]||COLORS.steel)[2],wide=Math.max(.8,el.w*scale*1.7);
    const len=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(len<.5)return '';
    const [ux,uy]=[(q[0]-p[0])/len,(q[1]-p[1])/len],head=el.arrow?Math.min(len*.6,wide*1.6+5):0,end=[q[0]-ux*head*.8,q[1]-uy*head*.8];
    let out=`<path d="M${p.map(round).join(' ')}L${end.map(round).join(' ')}" fill="none" stroke="${color}" stroke-width="${round(wide)}" stroke-linecap="round"/>`;
    if(head)out+=`<path d="M${q.map(round).join(' ')}L${[1,-1].map(s=>[q[0]-ux*head-s*uy*head*.58,q[1]-uy*head+s*ux*head*.58].map(round).join(' ')).join('L')}Z" fill="${color}" stroke="${color}" stroke-width="1" stroke-linejoin="round"/>`;
    return out;
  };
  const patch=(el,{project,depth})=>{
    // The near wall of a bowl would hide what rolls inside it.
    const [a,b,c]=el.pts,n=[0,1,2].map(i=>{const [j,k]=[(i+1)%3,(i+2)%3];return (b[j]-a[j])*(c[k]-a[k])-(b[k]-a[k])*(c[j]-a[j])});
    const inside=depth(n)>=0===n[2]>=0,[top,lit]=COLORS[el.c];
    return `<g opacity="${inside?1:.2}">${poly(el.pts.map(project),inside?top:lit,'stroke="#ffffff" stroke-width=".8" stroke-opacity=".8"')}</g>`;
  };
  const DRAW={box,ball,cyl:cylinder,cone,rod,poly:patch};

  // The corners of the space that something fills.
  function room(el){
    if(el.k==='rod')return [[0,1,2].map(i=>Math.min(el.p[i],el.q[i])-el.w),[0,1,2].map(i=>Math.max(el.p[i],el.q[i])+el.w)];
    if(el.k==='tag')return [el.p,el.p];
    const [x,y,z]=el.p,[w,d,h]=el.s;
    if(el.k==='ball')return [[x-w,y-w,z-w],[x+w,y+w,z+w]];
    const [X,Y]=el.k==='box'?[w/2,d/2]:[w,w];
    return [[x-X,y-Y,z],[x+X,y+Y,z+h]];
  }
  // Wide and shallow, like a screen, a page or a sign.
  function thin(els){
    const all=els.map(room),size=i=>Math.max(...all.map(r=>r[1][i]))-Math.min(...all.map(r=>r[0][i]));
    return size(1)<size(0)*.5&&size(1)<size(2);
  }
  const corners=([a,b])=>[0,1,2,3,4,5,6,7].map(i=>[0,1,2].map(k=>i>>k&1?b[k]:a[k]));
  // 1 when b covers a, -1 when a covers b, 0 when they do not meet on screen.
  function covers(a,b,sight,depth){
    if(a.el.k==='rod'&&b.el.k==='rod')return Math.sign(b.deep-a.deep);
    if(a.el.k==='rod')return -beside(b,a,depth,sight);
    if(b.el.k==='rod')return beside(a,b,depth,sight);
    for(let i=0;i<3;i++){
      if(Math.abs(sight[i])<1e-6)continue;
      if(a.hi[i]<=b.lo[i]+1e-4)return Math.sign(sight[i]);
      if(b.hi[i]<=a.lo[i]+1e-4)return -Math.sign(sight[i]);
    }
    return Math.sign(b.deep-a.deep);
  }
  // A long diagonal rod is only in front of a solid where the two really cross.
  function beside(a,r,depth,sight){
    const {p,q}=r.el;
    // A connection starts and ends inside a ball. It never crosses the name on it.
    if(a.el.k==='ball'&&[p,q].some(e=>Math.hypot(...e.map((x,i)=>x-a.el.p[i]))<a.el.s[0]))return -1;
    const meet=[];
    for(let k=0;k<=16;k++){
      const at=[0,1,2].map(i=>p[i]+(q[i]-p[i])*k/16),[x,y]=r.lens.project(at);
      if(x>=a.x0&&x<=a.x1&&y>=a.y0&&y<=a.y1)meet.push(at);
    }
    if(!meet.length)return 0;
    const at=meet[meet.length>>1];
    if(a.el.k==='ball')return depth(at)>a.deep+a.el.s[0]*.5?1:-1;
    for(let i=0;i<3;i++){
      if(Math.abs(sight[i])<1e-6)continue;
      if(at[i]>=a.hi[i]-1e-4)return Math.sign(sight[i]);
      if(at[i]<=a.lo[i]+1e-4)return -Math.sign(sight[i]);
    }
    return -1;
  }
  // Far things first. Two solids that overlap on screen are compared along an
  // axis that separates them, which a single distance would often get wrong.
  function sorted(els,lens){
    const all=els.map(el=>{
      const [lo,hi]=room(el),spots=corners([lo,hi]).map(lens.project),xx=spots.map(p=>p[0]),yy=spots.map(p=>p[1]);
      return {el,lens,lo,hi,deep:lens.depth([0,1,2].map(i=>(lo[i]+hi[i])/2)),x0:Math.min(...xx),x1:Math.max(...xx),y0:Math.min(...yy),y1:Math.max(...yy),behind:[]};
    }).sort((a,b)=>a.x0-b.x0);
    for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length&&all[j].x0<all[i].x1;j++){
      const [a,b]=[all[i],all[j]];
      if(a.y1<=b.y0||b.y1<=a.y0)continue;
      const c=covers(a,b,lens.sight,lens.depth);
      if(c>0)b.behind.push(a);else if(c<0)a.behind.push(b);
    }
    const out=[],visit=a=>{if(a.done)return;a.done=true;a.behind.sort((p,q)=>p.deep-q.deep).forEach(visit);out.push(a.el)};
    all.sort((a,b)=>a.deep-b.deep).forEach(visit);
    return out;
  }
  function draw(els,lens){
    const seen=els.filter(e=>(e.o??1)>.01&&e.k!=='tag'),flat=seen.filter(e=>e.k==='poly');
    flat.sort((a,b)=>lens.depth(a.pts[0])-lens.depth(b.pts[0]));
    let out='';
    for(const el of [...flat,...sorted(seen.filter(e=>e.k!=='poly'),lens)]){
      const body=DRAW[el.k](el,lens),o=el.o??1;
      out+=o<.995?`<g opacity="${round(o)}">${body}</g>`:body;
    }
    return out;
  }

  // What a part looks like at one moment: its start, with every change up to now.
  const mix=(a,b,k)=>Array.isArray(a)?a.map((x,i)=>x+(b[i]-x)*k):a+(b-a)*k;
  function moment(el,t){
    if(!el.a)return el;
    const now={...el,o:el.o??1};
    for(const [end,over,change] of el.a){
      const k=Math.min(1,(t-end+over)/over);
      if(k<=0)break;
      const e=k*k*(3-2*k);
      for(const key in change)now[key]=typeof change[key]==='string'?k>=.5?change[key]:now[key]:k===1?change[key]:mix(now[key],change[key],e);
    }
    return now;
  }
  // Everything the scene will ever fill, so it never jumps while it plays.
  const reach=new WeakMap();
  function extent(scene){
    if(reach.has(scene))return reach.get(scene);
    const spots=[],tags=[],seen=new Set();
    for(const el of scene.els){
      if(el.k==='tag'){tags.push(el);continue}
      if(el.k==='poly'){spots.push(...el.pts);continue}
      let now={...el},steps=[now];
      for(const [,,change] of el.a||[]){now={...now,...change};steps.push(now)}
      for(const s of steps)if((s.o??1)>0||s===steps.at(-1)&&(el.o??1)>0)for(const c of corners(room(s))){
        const key=c.map(x=>x.toFixed(1)).join();
        if(!seen.has(key)){seen.add(key);spots.push(c)}
      }
    }
    const result={spots,tags};
    reach.set(scene,result);
    return result;
  }
  // Largest scale at which the points, and the words beside them, fit in w × h.
  function fit(yaw,pitch,spots,tags,w,h){
    const one=lens(yaw,pitch),all=[...spots.map(p=>[...one.project(p),0,0]),...tags.map(t=>[...one.project(t.p),t.half,t.high])];
    // Words keep their size while the solids grow, so halve the distance to the answer.
    const size=scale=>{
      let x0=1/0,x1=-1/0,y0=1/0,y1=-1/0;
      for(const [x,y,a,b] of all){x0=Math.min(x0,x*scale-a);x1=Math.max(x1,x*scale+a);y0=Math.min(y0,y*scale-b);y1=Math.max(y1,y*scale+b)}
      return {x:(x0+x1)/2,y:(y0+y1)/2,ok:x1-x0<=w&&y1-y0<=h};
    };
    let low=1,high=400;
    for(let i=0;i<12;i++){const mid=(low+high)/2;if(size(mid).ok)low=mid;else high=mid}
    return {scale:low,...size(low)};
  }

  function validate(v,nodes,events){
    const n=nodes[v.drive],s=v.scene,ok=(yes,why)=>{if(!yes)throw Error('Invalid worked '+why)};
    const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
    ok(n?.kind==='input'&&n.range[0]===0&&n.range[1]===s?.last,'drive');
    ok(Array.isArray(s.els)&&s.els.length>0&&s.els.length<=600&&Array.isArray(s.notes)&&[s.yaw,s.pitch].every(Number.isFinite),'scene');
    const look=(el,what)=>{
      ok((el.c===undefined||COLORS[el.c])&&['p','q','s'].every(k=>el[k]===undefined||point(el[k]))&&['o','w'].every(k=>el[k]===undefined||Number.isFinite(el[k]))&&(el.t===undefined||typeof el.t==='string'),what);
    };
    for(const el of s.els){
      ok(el.k==='poly'?el.pts?.length>2&&el.pts.every(point)&&COLORS[el.c]:el.k==='tag'?point(el.p)&&el.t:DRAW[el.k]&&point(el.p)&&(el.k==='rod'?point(el.q)&&Number.isFinite(el.w):point(el.s)),'part');
      look(el,'part');
      for(const [end,over,change] of el.a||[]){ok(Number.isFinite(end)&&over>0,'time');look(change,'change')}
    }
    for(const e of events)if(e.op==='set'&&e.target===v.drive)ok(e.to>=0&&e.to<=s.last,'step');
  }
  function cameraFor(home,blend,manual={}){
    // Straight on: from above for things that lie down, from the front for the rest.
    const front=home.pitch>28?[0,86]:[0,3],k=manual.pose?+(manual.pose==='front'):blend?.[0]||0;
    return {yaw:manual.yaw??home.yaw+(front[0]-home.yaw)*k,pitch:manual.pitch??home.pitch+(front[1]-home.pitch)*k,zoom:manual.zoom??1};
  }
  // A sum runs from left to right also with Arabic names in it, or "1 − 1 = 0"
  // would be read backwards and an arrow would point at the wrong word.
  const sum=line=>line.replace(/[\u0600-\u06ff]+(?:\s+[\u0600-\u06ff]+)*/g,'\u2067$&\u2069');
  function paint(v,{plan,state,part,compact,camera}){
    const t=state.values[v.drive],{scene}=v,W=640,H=compact?440:372,foot=compact?64:48;
    const cam=cameraFor(scene,state.board.poses[v.id],camera),font=compact?22:15.5,issues=[];
    const note=scene.notes.findLast(([at])=>at<=t+1e-6&&t>0)?.[1]||'';
    const {spots,tags}=extent(scene);
    const shown=tags.map(el=>{
      const now=moment(el,t),f=words.fit(el.t,compact?210:170,{size:el.name?font:font-.5,min:compact?15:10.5,lines:2});
      if(f.cut)issues.push(`"${el.t}" is cut off in ${v.id}; use fewer words`);
      return {...now,...f,half:Math.max(...f.lines.map(l=>words.width(l,f.size)))/2+3,high:f.lines.length*f.size*.62};
    });
    const {scale,x,y}=fit(cam.yaw,cam.pitch,spots,shown,W-36,H-foot-20);
    const eye=lens(cam.yaw,cam.pitch,scale*cam.zoom,W/2-x*cam.zoom,(H-foot)/2+4-y*cam.zoom);
    let body=draw(scene.els.map(el=>moment(el,t)),eye);
    for(const el of shown){
      if(el.o!==undefined&&el.o<=.01)continue;
      const [px,py]=eye.project(el.p),color=el.c==='ink'?'#191b40':COLORS[el.c][2];
      body+=`<g opacity="${round(el.o??1)}">`+el.lines.map((l,i)=>upright(l,[px,py+(i-(el.lines.length-1)/2)*el.size*1.15],el.size,color,740,'#fffef6')).join('')+'</g>';
    }
    // The sum that the voice is talking about, exactly as it was worked out.
    if(note){
      const f=words.fit(note,W-70,{size:compact?25:18,min:compact?15:11,lines:2}),wide=Math.max(...f.lines.map(l=>words.width(l,f.size)))+30,tall=f.lines.length*f.size*1.2+12;
      const mid=H-foot/2-2;
      body+=`<rect x="${round((W-wide)/2)}" y="${round(mid-tall/2)}" width="${round(wide)}" height="${round(tall)}" rx="12" fill="#edf0ff"/>`+
        f.lines.map((l,i)=>upright(sum(l),[W/2,mid+(i-(f.lines.length-1)/2)*f.size*1.2],f.size,'#27309a',720)).join('');
    }
    const space={id:v.id,model:v.method,drive:v.drive,value:t,unit:'',now:note,...cam};
    const title=v.method.replaceAll('_',' ')+(note?' · '+note:'');
    body=`<rect width="${W}" height="${H}" fill="#fffef6"/>`+body;
    return {h:H,space,issues,body:`<defs><clipPath id="edge-${v.id}"><rect width="${W}" height="${H}"/></clipPath></defs>`+
      `<g data-spatial="${v.id}" clip-path="url(#edge-${v.id})" stroke-linejoin="round" direction="ltr">${part(v,v.id,'scene',title,body,Math.ceil(t-1e-6),'',{drive:v.drive,space})}</g>`};
  }
  return {validate,paint,draw,lens,fit,moment,corners,room,thin,sorted,cameraFor};
})();
if(typeof module!=='undefined')module.exports=SketchlingSolid;
