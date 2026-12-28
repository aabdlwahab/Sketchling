// Actors, systems and the connections between them. Placement is worked out once
// for the whole lesson, so a reveal, a longer note or a removal never moves a card.
const SketchlingMap=(()=>{
  'use strict';
  const text=typeof module==='undefined'?SketchlingText:require('./text.js');
  const strokes=typeof module==='undefined'?SketchlingStrokes:require('./strokes.js');
  const solid=typeof module==='undefined'?SketchlingSolid:require('./solid.js');
  const objects=typeof module==='undefined'?SketchlingObjects:require('./objects.js');
  const ink='#191b40',blue='#465ae2',coral='#bd4628',faint='#69718b';
  // Compact 24x24 icon paths. Everything else is a small solid from objects.js.
  const ICON_PATHS={
    person:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20c0-3.5 3.5-5.5 8-5.5s8 2 8 5.5',
    people:'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11Zm7 1a2.6 2.6 0 1 0 0-5.2M3 19c0-2.8 2.6-4.5 6-4.5s6 1.7 6 4.5m1-4c2.4.3 5 1.5 5 4',
    doctor:'M12 4v16M4 12h16M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z',
    computer:'M3 5h18v11H3ZM8 20h8M12 16v4',
    phone:'M7 3h10v18H7ZM11 17.5h2',
    browser:'M3 5h18v14H3ZM3 9h18M6.5 7h.01M9.5 7h.01',
    server:'M4 5h16v5H4ZM4 14h16v5H4ZM8 7.5h.01M8 16.5h.01',
    database:'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3Zm0 0v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
    cloud:'M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 9 3.8 3.8 0 0 0 7 18Z',
    document:'M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h4',
    folder:'M3 7h6l2 2h10v10H3Z',
    code:'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12',
    key:'M8.5 15a4 4 0 1 1 2.8-6.8L20 8v3h-2.5v2.5H15V11h-3.2A4 4 0 0 1 8.5 15Z',
    lock:'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 1 1 7 0v3',
    ticket:'M4 7h16v3.5a1.8 1.8 0 0 0 0 3.6V17H4v-2.9a1.8 1.8 0 0 0 0-3.6Z',
    mail:'M3 6h18v12H3ZM3 7l9 6 9-6',
    message:'M4 5h16v11H9l-5 4Z',
    coin:'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-11.5v7M9.5 11.5h5',
    money:'M3 7h18v10H3ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
    bank:'M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 18h18M12 4 3 10h18Z',
    card:'M3 6h18v12H3ZM3 10h18M7 14.5h4',
    house:'M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5',
    building:'M5 20V4h14v16M9 8h2M13 8h2M9 12h2M13 12h2M10 20v-4h4v4',
    factory:'M3 20V10l5 3V10l5 3V6h7v14Z',
    shop:'M4 9l1.5-5h13L20 9M5 9v11h14V9M9 20v-6h6v6',
    box:'M12 3 4 7.5v9L12 21l8-4.5v-9ZM12 12l8-4.5M12 12v9M12 12 4 7.5',
    truck:'M3 7h11v9H3ZM14 10h4l3 3v3h-7ZM7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
    clock:'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l3 2',
    calendar:'M4 6h16v14H4ZM8 3v4M16 3v4M4 10h16',
    book:'M4 5.5C6.5 4 9.5 4 12 5.5c2.5-1.5 5.5-1.5 8 0V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0ZM12 5.5V19',
    gear:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-11v2.5M12 17.5V20M4 12h2.5M17.5 12H20M6.3 6.3l1.8 1.8M15.9 15.9l1.8 1.8M17.7 6.3l-1.8 1.8M8.1 15.9l-1.8 1.8',
    battery:'M4 8h14v8H4ZM18 10.5h2v3h-2M7.5 11v2M11 11v2',
    bulb:'M9 17h6M10 20h4M8.5 14C7 12.6 6.5 10.8 6.5 9.5a5.5 5.5 0 1 1 11 0c0 1.3-.5 3.1-2 4.5H8.5Z',
    magnet:'M6 5v7a6 6 0 1 0 12 0V5M6 8h3M15 8h3',
    flask:'M9 3h6M10 3v5.5L5.5 18a2 2 0 0 0 1.7 3h9.6a2 2 0 0 0 1.7-3L14 8.5V3',
    scale:'M12 4v16M7 20h10M5 8h14M6 8l-2 5h4Zm12 0-2 5h4Z',
    sun:'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-12v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4',
    drop:'M12 3.5C9 8 6.5 11 6.5 14a5.5 5.5 0 1 0 11 0c0-3-2.5-6-5.5-10.5Z',
    flame:'M12 3c2 3 5 5.5 5 10a5 5 0 1 1-10 0c0-2.5 1.3-4.6 3-6.2.2 1.6 1 2.4 2 2.4.5-2.2.2-4.2 0-6.2Z',
    snow:'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9',
    leaf:'M6 18C6 10 11 5 19 5c0 8-5 13-13 13Zm0 0 7-7',
    cell:'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-5.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
    heart:'M12 20s-7.5-4.7-7.5-10a4.3 4.3 0 0 1 7.5-2.8A4.3 4.3 0 0 1 19.5 10c0 5.3-7.5 10-7.5 10Z',
    brain:'M9.5 5a3.5 3.5 0 0 0-3.5 3.5c0 .7.2 1.3.5 1.8A3.2 3.2 0 0 0 6 16a3 3 0 0 0 3 3h3V5Zm5 0a3.5 3.5 0 0 1 3.5 3.5c0 .7-.2 1.3-.5 1.8A3.2 3.2 0 0 1 18 16a3 3 0 0 1-3 3h-3V5Z',
    atom:'M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM4 12c0-2.5 3.6-4.5 8-4.5s8 2 8 4.5-3.6 4.5-8 4.5-8-2-8-4.5Zm4-6.9c2.2-1.2 5.7.9 7.8 4.7 2.1 3.8 2 7.9-.2 9.1-2.2 1.2-5.7-.9-7.8-4.7-2.1-3.8-2-7.9.2-9.1Z',
    wave:'M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0',
    earth:'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM4.5 12h15M12 4c-2.5 2.5-2.5 13.5 0 16 2.5-2.5 2.5-13.5 0-16Z',
  };
  function drawIcon(name,x,y,size,color){
    const d=ICON_PATHS[name],s=size/24;
    if(!d){
      const {markup,x0,y0,wide,tall}=model(name,28,38),k=(size+6)/Math.max(wide,tall);
      return `<g transform="translate(${round(x+size/2-(x0+wide/2)*k)} ${round(y+size/2-(y0+tall/2)*k)}) scale(${round(k*100)/100})" stroke-linejoin="round">${markup}</g>`;
    }
    return `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></g>`;
  }

  const round=x=>Math.round(x*10)/10;
  const known=name=>name&&(ICON_PATHS[name]||objects.build(name));
  // A solid drawn at 40 pixels a unit, and the space it takes on screen.
  const plain=[{k:'box',p:[0,0,0],s:[1.1,.8,.6],c:'steel'}],models=new Map();
  function model(name,yaw,pitch){
    const key=[name,round(yaw),round(pitch)].join();
    if(!models.has(key)){
      const els=objects.build(name,ICON_PATHS[name])||plain,eye=solid.lens(yaw,pitch,40);
      const spots=els.flatMap(e=>solid.corners(solid.room(e))).map(eye.project),xx=spots.map(p=>p[0]),yy=spots.map(p=>p[1]);
      const x0=Math.min(...xx),y0=Math.min(...yy);
      if(models.size>240)models.clear();
      models.set(key,{markup:solid.draw(els,eye),x0,y0,wide:Math.max(...xx)-x0,tall:Math.max(...yy)-y0,thin:solid.thin(els)});
    }
    return models.get(key);
  }
  const box=(cx,cy,w,h)=>({cx,cy,w,h});
  const hits=(a,b,gap=0)=>Math.abs(a.cx-b.cx)<(a.w+b.w)/2+gap&&Math.abs(a.cy-b.cy)<(a.h+b.h)/2+gap;
  // The point where a ray from the middle of a card leaves it.
  function edge(a,[x,y],gap=5){
    const dx=x-a.cx,dy=y-a.cy,s=Math.min((a.w/2+gap)/(Math.abs(dx)||1e-9),(a.h/2+gap)/(Math.abs(dy)||1e-9),1);
    return [a.cx+dx*s,a.cy+dy*s];
  }
  function along(line,t){
    const steps=line.slice(1).map((p,i)=>Math.hypot(p[0]-line[i][0],p[1]-line[i][1]));
    let left=steps.reduce((a,b)=>a+b,0)*t;
    for(const [i,step] of steps.entries()){
      if(left<=step||i===steps.length-1){
        const k=step?Math.min(1,left/step):0;
        return [0,1].map(j=>line[i][j]+(line[i+1][j]-line[i][j])*k);
      }
      left-=step;
    }
    return line[0];
  }
  // On a phone, a row or a ring becomes a column that is still readable.
  const caches=[new WeakMap(),new WeakMap()];
  function layout(view,plan,compact=false){
    compact=compact&&!['hub','sides'].includes(view.layout);
    const cache=caches[Number(compact)];
    let W=compact?400:640;
    if(cache.has(view))return cache.get(view);
    const things=view.things.map(id=>plan.nodes[id]),n=things.length;
    const links=view.links.map(id=>plan.nodes[id]);
    const kind=compact?'stack':view.layout==='cycle'&&n<3||view.layout==='hub'&&n<2?'row':view.layout||'row';
    // Solids need more room than icons, and most of them stand above their name.
    const tall=kind==='row'||view.solid&&kind!=='stack',art=view.solid?74:36,aside=view.solid?98:58,issues=new Set(),at=Object.create(null),routes=Object.create(null),placed=[];
    // Reserve room for every note a step will write under a card.
    const notes=t=>[t.note,...plan.events.filter(e=>e.op==='note'&&e.target===t.id).map(e=>e.text)].filter(Boolean);
    const icon=t=>view.solid||known(t.icon)?1:0;
    let size=14.5,small=11.5;
    function measure(w){
      let most=0;
      const room=t=>w-(tall?16:icon(t)?aside:20);
      for(const t of things){
        const name=text.fit(t.label,room(t),{lines:3,size:14.5});
        size=Math.min(size,name.size);
        if(name.cut)issues.add(`the name of ${t.id} is cut off; shorten "${t.label}"`);
        for(const note of notes(t)){
          const fitted=text.fit(note,room(t),{lines:3,size:11.5,min:10});
          small=Math.min(small,fitted.size);
          if(fitted.cut)issues.add(`the note under ${t.id} is cut off; shorten "${note}"`);
        }
      }
      // One long name must not shrink the others.
      size=Math.max(size,12.5);
      for(const t of things){
        const name=text.fit(t.label,room(t),{lines:3,size}).lines.length;
        const note=Math.max(0,...notes(t).map(s=>text.fit(s,room(t),{lines:3,size:small,min:small}).lines.length));
        most=Math.max(most,(tall&&icon(t)?art:0)+name*17+(note?note*14+2:0)+20);
      }
      return Math.max(tall?62:view.solid?74:54,most);
    }
    const tag=(label,room,lines=2)=>{
      const f=text.fit(label,room,{lines,size:11.5,min:10});
      return {...f,w:Math.max(0,...f.lines.map(l=>text.width(l,f.size)))+14,h:f.lines.length*13.5+5};
    };
    function keep(link,d,name,spot){
      const line=strokes.path(d)[0],end=line.at(-1),back=line.at(-2);
      const len=Math.hypot(end[0]-back[0],end[1]-back[1])||1,ux=(end[0]-back[0])/len,uy=(end[1]-back[1])/len;
      const head=[-1,1].map(s=>[end[0]-ux*9+s*uy*5,end[1]-uy*9-s*ux*5].map(round).join(' '));
      routes[link.id]={d,line,head:`M${head[0]}L${end.map(round).join(' ')}L${head[1]}`,name:name&&{...name,...spot}};
      const others=things.filter(t=>t.id!==link.from&&t.id!==link.to).map(t=>at[t.id]);
      if(line.some(([x,y])=>others.some(o=>hits(box(x,y,0,0),o))))
        issues.add(`the arrow ${link.id} crosses another card; reorder the things, or remove a link`);
      if(name){
        if(name.cut)issues.add(`the label "${link.label}" is cut off; use fewer words`);
        const spot2=box(spot.cx,spot.cy,name.w,name.h);
        if(placed.some(p=>hits(p,spot2,-3))||things.some(t=>hits(at[t.id],spot2,-3)))
          issues.add(`the label of ${link.id} covers something else; shorten it, or use fewer links`);
        placed.push(spot2);
      }
    }
    // Arrows that arch over a line of cards. Longer ones go outside shorter ones,
    // so they never run through a card. "turn" maps this onto rows and stacks.
    function arches(list,order,{edgeAt,turn,step,room}){
      const spans=list.map(link=>{
        const [a,b]=[order.indexOf(link.from),order.indexOf(link.to)];
        return {link,lo:Math.min(a,b),hi:Math.max(a,b),back:a>b,level:0};
      }).sort((a,b)=>(a.hi-a.lo)-(b.hi-b.lo)||a.lo-b.lo);
      for(const [i,s] of spans.entries()){
        s.level=1+Math.max(0,...spans.slice(0,i).filter(o=>o.lo<s.hi&&s.lo<o.hi).map(o=>o.level));
      }
      const share=(s,end)=>{
        const same=spans.filter(o=>o[end]===s[end]).sort((a,b)=>b.level-a.level);
        return (same.indexOf(s)+1)/(same.length+1)*.42*(end==='lo'?1:-1);
      };
      return spans.map(s=>{
        const p=edgeAt(order[s.lo],share(s,'lo')),q=edgeAt(order[s.hi],share(s,'hi'));
        const name=s.link.label?tag(s.link.label,room(q-p,s.level)):null;
        return {...s,p,q,name};
      }).map((s,_,all)=>{
        const out=step(s.level,all);
        const [a,b]=s.back?[s.q,s.p]:[s.p,s.q];
        const c=out*4/3,pt=(u,v)=>turn(u,v).map(round).join(' ');
        const [cx,cy]=turn((s.p+s.q)/2,out);
        return ()=>keep(s.link,`M${pt(a,5)}C${pt(a,c)} ${pt(b,c)} ${pt(b,5)}`,s.name,{cx,cy});
      });
    }
    const height=(level,all)=>{
      let y=6;
      for(let l=1;l<=level;l++){
        const h=Math.max(13,...all.filter(s=>s.level===l&&s.name).map(s=>s.name.h));
        y+=l===level?h/2+10:h+8;
      }
      return y;
    };
    const depth=spans=>spans.length?height(Math.max(...spans.map(s=>s.level)),spans)+
      Math.max(9,...spans.map(s=>s.name?s.name.h/2:0))+5:0;
    // Free-form connections: bend around cards, then slide the label to a clear spot.
    function direct(link,want=0){
      const a=at[link.from],b=at[link.to],dx=b.cx-a.cx,dy=b.cy-a.cy,len=Math.hypot(dx,dy)||1;
      const others=things.filter(t=>t.id!==link.from&&t.id!==link.to).map(t=>at[t.id]);
      let best;
      for(const extra of [0,24,-24,48,-48,80,-80,120,-120,170,-170]){
        const bend=want+extra,c=[(a.cx+b.cx)/2+dy/len*bend,(a.cy+b.cy)/2-dx/len*bend];
        const p=edge(a,c),q=edge(b,c),line=strokes.path(`M${p.join(' ')}Q${c.join(' ')} ${q.join(' ')}`)[0];
        const bad=line.filter(([x,y])=>others.some(o=>hits(box(x,y,0,0),o,5))||x<6||x>W-6||y<6).length*10+Math.abs(extra)/60;
        if(!best||bad<best.bad)best={bad,line,d:`M${p.map(round).join(' ')}Q${c.map(round).join(' ')} ${q.map(round).join(' ')}`};
        if(bad<3)break;
      }
      let name=null,spot;
      if(link.label)for(const room of [104,62]){
        const name2=tag(link.label,room,room>99?2:3);
        if(room<99&&(spot.bad<1||name2.cut))break;
        // A label on the line hides part of it. Beside a short arrow is clearer.
        const [p,q]=[best.line[0],best.line.at(-1)],run=Math.hypot(q[0]-p[0],q[1]-p[1])||1;
        const [nx,ny]=[-(q[1]-p[1])/run,(q[0]-p[0])/run];
        const covers=Math.min(name2.w/(Math.abs(ny)||1e-9),name2.h/(Math.abs(nx)||1e-9));
        const aside=(Math.abs(nx)*name2.w+Math.abs(ny)*name2.h)/2+5,buried=run-covers<34?.6:0;
        for(const off of [0,aside,-aside])for(const t of [.5,.42,.58,.34,.66,.26,.74]){
          const [x,y]=along(best.line,t);
          const s=box(Math.max(name2.w/2+4,Math.min(W-name2.w/2-4,x+nx*off)),Math.max(name2.h/2+4,y+ny*off),name2.w,name2.h);
          const bad=[...things.map(t=>at[t.id]),...placed].filter(o=>hits(o,s,1)).length+(off?.3:buried)+Math.abs(t-.5)/10;
          if(!spot||bad<spot.bad){spot={bad,cx:s.cx,cy:s.cy};name=name2}
        }
      }
      keep(link,best.d,name,spot);
    }
    const joined=links.filter(l=>view.things.includes(l.from)&&view.things.includes(l.to)&&l.from!==l.to);
    const twoWay=l=>joined.some(o=>o.from===l.to&&o.to===l.from);
    // Plain arrows when their words fit between neighbors. Otherwise all arch.
    function plain(list,order,gap){
      const next=list.filter(l=>Math.abs(order.indexOf(l.from)-order.indexOf(l.to))===1);
      const fits=l=>list.filter(o=>o.from===l.from&&o.to===l.to).length===1&&
        (!l.label||!text.fit(l.label,gap-24,{lines:2,size:11.5,min:10}).cut);
      return gap>=44&&next.every(fits)?next:[];
    }
    function short(l,gap){
      const a=at[l.from],b=at[l.to],s=Math.sign(b.cx-a.cx),two=twoWay(l),y=a.cy+(two?s*-14:0);
      const name=l.label?tag(l.label,gap-10):null;
      keep(l,`M${round(a.cx+s*(a.w/2+4))} ${round(y)}L${round(b.cx-s*(b.w/2+6))} ${round(y)}`,name,
        {cx:(a.cx+b.cx)/2,cy:y+(two&&s<0?1:-1)*((name?.h||0)/2+5)});
    }
    let H=0,backdrop=[];
    if(kind==='row'&&n<=4){
      const w=[180,176,140,130][n-1]||130,h=measure(w),gap=n>1?Math.min(160,(W-32-n*w)/(n-1)):0;
      const left=(W-n*w-(n-1)*gap)/2,order=view.things,x=i=>left+i*(w+gap)+w/2;
      const flat=plain(joined,order,gap),arched=joined.filter(l=>!flat.includes(l));
      const forward=l=>order.indexOf(l.from)<order.indexOf(l.to);
      const setup=(list,top)=>{
        let spans=[];
        const draw=arches(list,order,{edgeAt:(id,share)=>x(order.indexOf(id))+share*w,
          turn:(u,v)=>[u,top?H0-v:H0+h+v],room:d=>Math.max(60,d+8),step:(level,all)=>{spans=all;return height(level,all)}});
        return {draw,get room(){return depth(spans)}};
      };
      let H0=0;
      const up=arched.filter(forward),down=arched.filter(l=>!forward(l));
      // Measure first, then draw once the space above the cards is joined.
      const above=Math.max(18,setup(up,true).room),below=Math.max(18,setup(down,false).room);
      H0=above;H=Math.max(168,above+h+below);
      H0+=(H-above-h-below)/2;
      order.forEach((id,i)=>at[id]=box(x(i),H0+h/2,w,h));
      for(const draw of [...setup(up,true).draw,...setup(down,false).draw])draw();
      for(const l of flat)short(l,gap);
    }else if(kind==='row'){
      // Two rows that read like a path: across, down, and back.
      const per=Math.ceil(n/2),w=per>3?130:140,h=measure(w),gap=(W-32-per*w)/(per-1);
      const rows=[view.things.slice(0,per),view.things.slice(per)];
      const x=(r,i)=>r?W-16-w/2-i*(w+gap):16+w/2+i*(w+gap);
      const inside=r=>joined.filter(l=>rows[r].includes(l.from)&&rows[r].includes(l.to));
      const across=joined.filter(l=>!inside(0).includes(l)&&!inside(1).includes(l));
      const flat=[0,1].map(r=>plain(inside(r),rows[r],gap));
      const setup=(r,y)=>{
        const order=r?[...rows[1]].reverse():rows[0];
        let spans=[];
        const draw=arches(inside(r).filter(l=>!flat[r].includes(l)),order,{edgeAt:(id,share)=>x(r,rows[r].indexOf(id))+share*w,
          turn:(u,v)=>[u,r?y+h+v:y-v],room:d=>Math.max(60,d+8),step:(level,all)=>{spans=all;return height(level,all)}});
        return {draw,room:Math.max(14,depth(spans))};
      };
      const above=setup(0,0).room,band=across.some(l=>l.label)?66:across.length?44:24;
      const tops=[above,above+h+band];
      H=tops[1]+h+setup(1,0).room;
      rows.forEach((row,r)=>row.forEach((id,i)=>at[id]=box(x(r,i),tops[r]+h/2,w,h)));
      for(const r of [0,1]){
        for(const draw of setup(r,tops[r]).draw)draw();
        for(const l of flat[r])short(l,gap);
      }
      for(const l of across)direct(l,twoWay(l)?16:0);
    }else if(kind==='stack'){
      const w=compact?212:286,h=measure(w),gap=joined.some(l=>l.label)?34:26,order=view.things;
      H=24+n*h+(n-1)*gap;
      const y=i=>12+i*(h+gap)+h/2;
      const flat=joined.filter((l,i)=>order.indexOf(l.to)-order.indexOf(l.from)===1&&
        joined.findIndex(o=>o.from===l.from&&o.to===l.to)===i);
      const rest=joined.filter(l=>!flat.includes(l)),ahead=l=>order.indexOf(l.from)<order.indexOf(l.to);
      const setup=s=>{
        let out=0;
        const draw=arches(rest.filter(l=>ahead(l)===(s>0)),order,{
          edgeAt:(id,share)=>y(order.indexOf(id))+share*h,turn:(u,v)=>[cx+s*(w/2+v),u],
          room:()=>84,step:level=>{const v=54+(level-1)*58;out=Math.max(out,v+52);return v}});
        return {draw,out};
      };
      // Arrows that arch far out move the column over, so none leaves the page.
      let cx=W/2;
      const right=setup(1).out,left=setup(-1).out,side=(W-w)/2;
      if(right>side||left>side){
        W=Math.max(W,left+w+right,w+2*12);
        cx=Math.max(left,12)+w/2;
        cx+=Math.max(0,W-cx-w/2-Math.max(right,12))/2;
      }
      order.forEach((id,i)=>at[id]=box(cx,y(i),w,h));
      for(const l of flat){
        const a=at[l.from],b=at[l.to],name=l.label?tag(l.label,w/2,1):null;
        keep(l,`M${round(cx)} ${round(a.cy+h/2+4)}L${round(cx)} ${round(b.cy-h/2-5)}`,name,{cx:cx+12+(name?.w||0)/2,cy:(a.cy+b.cy)/2});
      }
      for(const s of [1,-1])for(const draw of setup(s).draw)draw();
    }else if(kind==='sides'){
      const groups=new Map();
      for(const t of things)groups.set(t.side||'',[...(groups.get(t.side||'')||[]),t]);
      const span=(W-32)/groups.size,w=Math.min(196,span-28),h=measure(w),gap=joined.length?34:18;
      const most=Math.max(...[...groups.values()].map(g=>g.length));
      H=58+most*h+(most-1)*gap+22;
      [...groups].forEach(([side,list],c)=>{
        const cx=16+span*(c+.5),name=text.fit(side,span-30,{size:14,min:11});
        backdrop.push({x:cx-span/2+5,y:10,w:span-10,h:H-20,name,cx});
        list.forEach((t,i)=>at[t.id]=box(cx,54+h/2+i*(h+gap)+(most-list.length)*(h+gap)/2,w,h));
      });
      for(const l of joined)direct(l,twoWay(l)?18:0);
    }else{
      const hub=kind==='hub',w=hub?150:156,h=measure(w),ring=hub?things.slice(1):things;
      const rx=(W-28-w)/2,many=ring.length,ry=hub?h+(many===3||many>5?92:66):Math.max(h*1.5+[0,0,0,0,0,20,46,66,86][many],h+38),cy=ry+h/2+16;
      H=2*cy;
      if(hub)at[things[0].id]=box(W/2,cy,w,h);
      ring.forEach((t,i)=>{
        const a=2*Math.PI*i/ring.length-Math.PI/2;
        at[t.id]=box(W/2+rx*Math.cos(a),cy+ry*Math.sin(a),w,h);
      });
      // Bow the links of a cycle outward, along the ring.
      for(const l of joined)direct(l,twoWay(l)?20:hub?0:18);
    }
    const result={W,h:H,at,routes,size,small,tall,art,aside,backdrop,issues:[...issues]};
    cache.set(view,result);
    return result;
  }
  const TONES={good:['#def5ea','#147964'],bad:['#ffe5d9','#bd4628'],new:['#edf0ff','#465ae2']};
  const flats=new WeakMap();
  function paint(view,tools){
    if(!view.solid)return paintFlat(view,tools);
    if(!flats.has(view))flats.set(view,{...view,solid:false});
    const {camera}=tools;
    if(!camera?.flat)return paintSolid(view,tools);
    return {...paintFlat(flats.get(view),tools),space:{id:view.id,model:'map',flat:true,yaw:0,pitch:HOME,zoom:1}};
  }
  // The same map, laid on a floor. Seen from Inky's place every name and arrow is
  // exactly where the flat map has it, so nothing that fits there can collide here.
  const HOME=38,TURN=28,lift=Math.sin(HOME*Math.PI/180);
  function paintSolid(view,{plan,state,part,label,rect,compact,camera}){
    const g=layout(view,plan,compact),{W,h:H}=g,b=state.board,wide=640/W,front=b.poses?.[view.id]?.[0]||0;
    const cam={yaw:camera?.yaw??0,pitch:camera?.pitch??HOME+front*(78-HOME),zoom:camera?.zoom??1};
    const ground=([x,y],z=0)=>[x-W/2,(y-H/2)/lift,z];
    // Turning a wide floor needs more room, so it steps back a little.
    const one=solid.lens(cam.yaw,cam.pitch),ends=[[0,0],[W,0],[W,H],[0,H]].map(p=>one.project(ground(p)));
    const span=k=>Math.max(...ends.map(p=>p[k]))-Math.min(...ends.map(p=>p[k]));
    const scale=Math.min(1,W/span(0),H/span(1))*cam.zoom,eye=solid.lens(cam.yaw,cam.pitch,scale,W/2,H/2);
    const spot=(x,y,z)=>eye.project(ground([x,y],z)),words=Math.max(.78,Math.min(1.35,scale));
    const shape=(x,y,w,h,r,z=0)=>[[x+w-r,y+r,-90],[x+w-r,y+h-r,0],[x+r,y+h-r,90],[x+r,y+r,180]].flatMap(([cx,cy,a])=>
      [0,30,60,90].map(d=>{const t=(a+d)*Math.PI/180;return spot(cx+r*Math.cos(t),cy+r*Math.sin(t),z)}));
    const poly=(points,fill,stroke='none',sw=1,more='')=>`<path d="M${points.map(p=>p.map(round).join(' ')).join('L')}Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${more}/>`;
    const text2=(list,[x,y],size,gap,color,weight)=>list.map((s,i)=>label(round(x),round(y+i*gap),s,round(size*10)/10,color,weight)).join('');
    let floor='',wires='',cards='',over='',moving='',pencil='';
    const sketch=(id,markup)=>{
      const p=b.draw[id];
      if(p===undefined||p>=1)return markup;
      const t=strokes.trace(markup,p);
      if(t.tip&&b.pen===id)pencil=strokes.pencil(t.tip,p);
      return t.markup;
    };
    for(const s of g.backdrop){
      floor+=poly(shape(s.x,s.y,s.w,s.h,14),'#f5f4eb','#e6e5dc',1.2);
      if(s.name.lines.length)floor+=text2([s.name.lines[0]],spot(s.cx,33),s.name.size*words,0,faint,700);
    }
    for(const id of view.links){
      const link=plan.nodes[id],r=g.routes[id];
      if(!r||[id,link.from,link.to].some(k=>b.hidden[k]))continue;
      const sends=b.sends.filter(s=>s.target===id),gone=!!b.removed[id],hot=sends.length||b.focus===id;
      const color=gone?'#b0b4c6':hot?blue:'#7c83a0',stroke=`fill="none" stroke="${color}" stroke-width="${hot?3.4:2.6}" stroke-linecap="round" stroke-linejoin="round"`;
      const line=r.line.map(p=>spot(...p)),end=line.at(-1),back=line.findLast(p=>Math.hypot(end[0]-p[0],end[1]-p[1])>5)||line[0];
      const len=Math.hypot(end[0]-back[0],end[1]-back[1])||1,ux=(end[0]-back[0])/len,uy=(end[1]-back[1])/len;
      const head=[-1,1].map(s=>[end[0]-ux*9+s*uy*5.5,end[1]-uy*9-s*ux*5.5].map(round).join(' '));
      const inner=sketch(id,`<path d="M${line.map(p=>p.map(round).join(' ')).join('L')}" ${stroke}${gone?' stroke-dasharray="5 5"':''}/><path d="M${head[0]}L${end.map(round).join(' ')}L${head[1]}" ${stroke}/>`);
      const title=(link.label?link.label+' · ':'')+plan.nodes[link.from].label+' → '+plan.nodes[link.to].label;
      wires+=`<g opacity="${gone?.45:1}">${part(view,id,'link',title,inner,link.label||id)}</g>`;
      let top='',sent='';
      if(r.name&&!(b.draw[id]<1)){
        const [cx,cy]=spot(r.name.cx,r.name.cy),w=r.name.w*words,h=r.name.h*words,size=r.name.size*words;
        top+=rect(round(cx-w/2),round(cy-h/2),round(w),round(h),8,'#fffef6')+
          text2(r.name.lines,[cx,cy-(r.name.lines.length-1)*6.75*words+size*.35],size,13.5*words,gone?faint:ink,650);
      }
      for(const s of sends){
        const at=along(r.line,s.back?1-s.progress:s.progress),[x,y]=spot(...at),up=Math.max(15,spot(...at,13)[1]),tone=s.back?'coral':'blue';
        sent+=`<ellipse cx="${round(x)}" cy="${round(y)}" rx="9" ry="5" fill="#191b40" opacity=".16"/>`+
          solid.draw([{k:'box',p:[0,0,0],s:[14,14,14],c:tone}],solid.lens(cam.yaw+TURN,cam.pitch,words,x,up));
        if(s.text){
          // Beside the packet on a way down, where above it would cover a name.
          const w=text.width(s.text,11.5*words)+16,down=Math.abs(line.at(-1)[1]-line[0][1])>Math.abs(line.at(-1)[0]-line[0][0]);
          const cx=Math.max(w/2+3,Math.min(W-w/2-3,down?x-w/2-15:x)),cy=down?up-4:up>50?up-28:y+20;
          sent+=rect(round(cx-w/2),round(cy-10*words),round(w),round(20*words),10,s.back?coral:blue)+label(round(cx),round(cy+4*words),s.text,round(11.5*words),'#fff',720);
        }
      }
      // What is on its way passes over every name, also those of later links.
      const above=markup=>markup&&`<g opacity="${gone?.45:1}" pointer-events="none">${markup}</g>`;
      over+=above(top);moving+=above(sent);
    }
    const near=id=>eye.depth(ground([g.at[id].cx,g.at[id].cy]));
    for(const id of view.things.filter(id=>!b.hidden[id]).sort((p,q)=>near(p)-near(q))){
      const t=plan.nodes[id],{cx,cy,w,h}=g.at[id],x=cx-w/2,y=cy-h/2;
      const tone=TONES[b.marks[id]],focus=b.focus===id,gone=!!b.removed[id],note=b.notes[id]||'';
      const color=gone?faint:ink,soft=gone?faint:tone?tone[1]:faint,edge=gone?'#b6bacb':focus?blue:tone?.[1]||'#cfd3e6';
      let inner=(focus&&!gone?poly(shape(x-5,y-5,w+10,h+10,17),'none','#465ae230',6):'')+
        poly(shape(x,y,w,h,13,-8),tone?.[1]||'#dcdfee',edge,1,tone?'opacity=".75"':'')+
        poly(shape(x,y,w,h,13),gone?'#fdfcf6':tone?.[0]||'#ffffff',edge,focus?2.6:1.4);
      const room=w-(g.tall?16:g.aside),name=text.fit(t.label,room,{lines:3,size:g.size});
      const fitted=text.fit(note,room,{lines:3,size:g.small,min:g.small}),under=fitted.cut?{lines:[]}:fitted;
      const total=(g.tall?g.art:0)+name.lines.length*17+(under.lines.length?under.lines.length*14+2:0),ty=cy-total/2;
      // Placed once for Inky's view: centered over the name, or beside it.
      const m=model(t.icon,TURN,HOME),[mw,mh]=g.tall?[w-22,g.art-6]:[g.aside-18,h-14],k=Math.min(mw/m.wide,mh/m.tall,1.15);
      const base=[(g.tall?cx:x+g.aside/2+2)-(m.x0+m.wide/2)*k,(g.tall?ty+g.art-5:cy+m.tall*k/2)-(m.y0+m.tall)*k],[sx,sy]=spot(...base);
      // A sign or a screen seen from its edge says nothing. It keeps facing the reader.
      const turn=((cam.yaw+TURN+180)%360+360)%360-180,now=model(t.icon,m.thin?Math.max(-42,Math.min(42,turn)):turn,cam.pitch);
      inner+=`<g transform="translate(${round(sx)} ${round(sy)}) scale(${Math.round(k*scale*1000)/1000})"${gone?' opacity=".35"':''} stroke-linejoin="round">${now.markup}</g>`;
      const top=ty+(g.tall?g.art:0),[tx,at]=spot(g.tall?cx:x+g.aside-6+(w-g.aside)/2,top+8);
      inner+=text2(name.lines,[tx,at+5*words],name.size*words,17*words,color,740)+
        text2(under.lines,[tx,at+(name.lines.length*17+5)*words],g.small*words,14*words,soft,570);
      if(gone)inner+=`<path d="M${spot(x+10,y+10).map(round).join(' ')}L${spot(x+w-10,y+h-10).map(round).join(' ')}" stroke="${coral}" stroke-width="1.8" stroke-dasharray="4 3" fill="none"/>`;
      const title=t.label+(note?' · '+note:'')+(gone?' (removed)':'');
      cards+=`<g opacity="${gone?.62:1}">${part(view,id,'thing',title,sketch(id,inner),note||t.label)}</g>`;
    }
    const body=`<defs><clipPath id="floor-${view.id}"><rect width="${W}" height="${round(H)}"/></clipPath></defs><g data-spatial="${view.id}" clip-path="url(#floor-${view.id})"><rect width="${W}" height="${round(H)}" fill="#fffef6"/>${floor}${wires}${cards}${over}${moving}${pencil}</g>`;
    return {h:H*wide,body:wide===1?body:`<g transform="scale(${wide})">${body}</g>`,issues:g.issues,space:{id:view.id,model:'map',...cam}};
  }
  function paintFlat(view,{plan,state,part,label,rect,compact}){
    const g=layout(view,plan,compact),W=g.W,b=state.board,zoom=640/W;
    let back='',wires='',cards='',over='',moving='',pencil='';
    // A drawing cue is traced on the finished markup of a card or an arrow.
    const sketch=(id,markup)=>{
      const p=b.draw[id];
      if(p===undefined||p>=1)return markup;
      const t=strokes.trace(markup,p);
      if(t.tip&&b.pen===id)pencil=strokes.pencil(t.tip,p);
      return t.markup;
    };
    const lines=(list,x,y,size,gap,color,weight)=>list.map((s,i)=>label(round(x),round(y+i*gap),s,size,color,weight)).join('');
    for(const s of g.backdrop)back+=rect(s.x,s.y,s.w,s.h,14,'#f7f6ef','#e6e5dc',1.2)+
      (s.name.lines.length?label(s.cx,35,s.name.lines[0],s.name.size,faint,700):'');
    for(const id of view.links){
      const link=plan.nodes[id],r=g.routes[id];
      if(!r||[id,link.from,link.to].some(k=>b.hidden[k]))continue;
      const sends=b.sends.filter(s=>s.target===id),gone=!!b.removed[id],hot=sends.length||b.focus===id;
      const color=gone?'#b0b4c6':hot?blue:'#7c83a0',stroke=`fill="none" stroke="${color}" stroke-width="${hot?2.8:2}" stroke-linecap="round" stroke-linejoin="round"`;
      const inner=sketch(id,`<path d="${r.d}" ${stroke}${gone?' stroke-dasharray="5 5"':''}/><path d="${r.head}" ${stroke}/>`);
      const title=(link.label?link.label+' · ':'')+plan.nodes[link.from].label+' → '+plan.nodes[link.to].label;
      wires+=`<g opacity="${gone?.45:1}">${part(view,id,'link',title,inner,link.label||id)}</g>`;
      let top='',sent='';
      if(r.name&&!(b.draw[id]<1)){
        const {cx,cy,w,h,size,lines:words}=r.name;
        top+=rect(round(cx-w/2),round(cy-h/2),round(w),round(h),8,'#fffef6')+
          lines(words,cx,cy-(words.length-1)*6.75+size*.35,size,13.5,gone?faint:ink,650);
      }
      for(const s of sends){
        const [x,y]=along(r.line,s.back?1-s.progress:s.progress).map(round),c=s.back?coral:blue;
        sent+=`<circle cx="${x}" cy="${y}" r="10" fill="${c}28"/><circle cx="${x}" cy="${y}" r="5.5" fill="${c}" stroke="#fff" stroke-width="2"/>`;
        if(s.text){
          const w=text.width(s.text,11.5)+16,cx=Math.max(w/2+3,Math.min(W-w/2-3,x)),cy=y>34?y-19:y+19;
          sent+=rect(round(cx-w/2),round(cy-10),round(w),20,10,c)+label(round(cx),round(cy+4),s.text,11.5,'#fff',720);
        }
      }
      // What is on its way passes over every name, also those of later links.
      const above=markup=>markup&&`<g opacity="${gone?.45:1}" pointer-events="none">${markup}</g>`;
      over+=above(top);moving+=above(sent);
    }
    for(const id of view.things){
      if(b.hidden[id])continue;
      const t=plan.nodes[id],{cx,cy,w,h}=g.at[id],x=cx-w/2,y=cy-h/2;
      const tone=TONES[b.marks[id]],focus=b.focus===id,gone=!!b.removed[id],note=b.notes[id]||'';
      const color=gone?faint:ink,soft=gone?faint:tone?tone[1]:faint,has=known(t.icon);
      let inner=(focus&&!gone?rect(x-5,y-5,w+10,h+10,17,'none','#465ae230',6):'')+
        rect(x,y,w,h,13,gone?'#fdfcf6':tone?.[0]||'#ffffff',gone?'#b6bacb':focus?blue:tone?.[1]||'#cfd3e6',focus?2.6:1.8);
      const room=w-(g.tall?16:has?58:20),name=text.fit(t.label,room,{lines:3,size:g.size});
      // Half a note can say the opposite. Leave it out when it does not fit; the check reports it.
      const fitted=text.fit(note,room,{lines:3,size:g.small,min:g.small}),under=fitted.cut?{lines:[]}:fitted;
      const tx=g.tall||!has?cx:x+48+(w-58)/2;
      const total=(g.tall&&has?36:0)+name.lines.length*17+(under.lines.length?under.lines.length*14+2:0);
      let ty=cy-total/2;
      if(has){
        const [ix,iy]=g.tall?[cx-15,ty]:[x+11,cy-15];
        inner+=rect(ix,iy,30,30,9,tone?'#ffffff90':'#edf0ff')+drawIcon(t.icon,ix+5,iy+5,20,gone?faint:tone?.[1]||blue);
        if(g.tall)ty+=36;
      }
      inner+=lines(name.lines,tx,ty+13,name.size,17,color,740)+
        lines(under.lines,tx,ty+name.lines.length*17+13,g.small,14,soft,570);
      if(gone)inner+=`<path d="M${x+10} ${y+10}L${x+w-10} ${y+h-10}" stroke="${coral}" stroke-width="1.8" stroke-dasharray="4 3" fill="none"/>`;
      const title=t.label+(note?' · '+note:'')+(gone?' (removed)':'');
      cards+=`<g opacity="${gone?.62:1}">${part(view,id,'thing',title,sketch(id,inner),note||t.label)}</g>`;
    }
    const body=back+wires+cards+over+moving+pencil;
    return {h:g.h*zoom,body:zoom===1?body:`<g transform="scale(${zoom})">${body}</g>`,issues:g.issues};
  }
  return {layout,paint,icons:[...new Set([...Object.keys(ICON_PATHS),...objects.names])]};
})();
if(typeof module!=='undefined')module.exports=SketchlingMap;
