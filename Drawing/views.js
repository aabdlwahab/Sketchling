// Trusted SVG renderers. A frame and its pick map always describe one state.
const SketchlingViews = (drawing => {
  'use strict';
  const assets=typeof module==='undefined'?SketchlingAssets:require('./assets.js');
  const assembly=typeof module==='undefined'?SketchlingAssembly:require('./assembly.js');
  const spatial=typeof module==='undefined'?SketchlingSpatial:require('./spatial.js');
  const solid=typeof module==='undefined'?SketchlingSolid:require('./solid.js');
  const map=typeof module==='undefined'?SketchlingMap:require('./map.js');
  const text=typeof module==='undefined'?SketchlingText:require('./text.js');
  const ink='#191b40', blue='#465ae2', coral='#bd4628', green='#147964', faint='#69718b';
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const num=x=>Number(x.toPrecision(6)).toString();
  const lines=(list,x,y,size,gap,color,weight,anchor)=>list.map((t,i)=>label(x,y+i*gap,t,size,color,weight,anchor)).join('');
  const label=(x,y,value,size=17,color=ink,weight=650,anchor='middle')=>`<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${esc(value)}</text>`;
  const rect=(x,y,w,h,r,fill,stroke='none',sw=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const line=(d,color=ink,w=2,dash='')=>`<path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${dash||'none'}"/>`;
  const xy=(x,y,body)=>`<g transform="translate(${x} ${y})">${body}</g>`;
  function square(v,{state,plan,part}) {
    const {values,visible}=state, side=values[v.side], base=values[v.tileSide], m=plan.nodes[v.side].unit;
    const width=202*side/plan.nodes[v.side].range[1];
    const l=(340-width)/2, t=(270-width)/2+10, count=visible[v.id+'.tiles'];
    const size=width/side*base;
    const text=`${num(side)} ${m}`;
    const dim=(name)=>part(v,v.side,name,`${name} · ${text}`,line(`M${l} ${t-12}h${width}m0 -4v8M${l} ${t-16}v8`,blue,1.5)+
      rect(119,t-38,102,22,8,'#fffef6')+label(170,t-21,text,16,blue),side,m);
    let body=part(v,'A','area',`Area · ${num(values.A)} ${m}²`,rect(l,t,width,width,3,'#dfe5ff')+
      rect(l,t,Math.min(size,width),Math.min(size,width),3,'#ffae87'),values.A,m+'²');
    if(count)for(let row=0;row<count;row++)for(let col=0;col<count;col++) {
      const i=row*count+col+1,x=l+size*col,y=t+size*row;
      const title=`Tile ${i} · ${num(base)} × ${num(base)} = ${num(base*base)} ${m}²`;
      body+=part(v,v.tileSide,'tile-'+i,title,rect(x,y,size,size,2,i===1?'#ffae87':(row+col)%2?'#c5ceff':'#dce2ff','#fffef6',2)+
        label(x+size/2,y+size/2+6,i,Math.min(22,size*.5),ink,750),base*base,m+'²');
    }
    body+=`<g pointer-events="none">${rect(l,t,width,width,3,'none',blue,2.5)}</g>`+dim('Width')+
      `<g transform="rotate(-90 170 145)">${dim('Height')}</g>`;
    return body;
  }
  function equation(v,{plan,state,part}) {
    const n=plan.nodes[v.ref],s=n.expr[1],x=state.values[s],a=state.values[v.ref];
    const val=`${num(a)} ${n.unit}`;
    return part(v,s,'factor',`Each factor is one side · ${num(x)} ${plan.nodes[s].unit}`,
      label(153,35,`A = ${num(x)}`,Math.min(25,218/(num(x).length+3)),ink,700,'end'),x,plan.nodes[s].unit)+
      part(v,v.ref,'exponent','The exponent 2 counts the two equal factors.',rect(154,0,24,24,7,'#edefff')+label(166,18,2,17,blue),2,'')+
      part(v,v.ref,'area','Area · '+val,rect(219,4,170,46,13,'#ffdfcf')+label(304,35,val,Math.min(25,236/val.length),coral,760),a,n.unit)+label(199,35,'=',23);
  }
  function plot(v,{plan,state,part}) {
    const node=plan.nodes[v.y], max=plan.nodes[v.x].range[1], top=max*max;
    const px=x=>60+231*x/max,py=y=>222-180*y/top;
    let body='';
    for(let i=0;i<=4;i++){
      const x=max*i/4,y=top*i/4;
      body+=line(`M60 ${py(y)}h231 M${px(x)} 42v180`,'#e3e2db',1.2)+
        label(32,py(y)+5,num(y),Math.min(14,72/num(y).length),faint)+label(px(x),241,num(x),Math.min(14,77/num(x).length),faint);
    }
    const x=state.values[v.x],y=state.values[v.y];
    let path='';
    for(let i=0;i<=80;i++){
      const p=i*max/80;
      path+=(i?'L':'M')+px(p)+' '+py(drawing.calculate(node,{[v.x]:p}));
    }
    body+=line('M60 40V222H295','#8d93a5',1.6)+label(93,24,'Area ('+node.unit+')',15,coral)+
      label(177,265,'Side ('+plan.nodes[v.x].unit+')',15,blue)+line(path,blue,3.5);
    const desc=`At ${num(x)} ${plan.nodes[v.x].unit}, the area is ${num(y)} ${node.unit}.`;
    return body+part(v,v.y,'point',desc,line(`M60 ${py(y)}H${px(x)}V222`,coral,1.7,'4 5')+
      `<circle cx="${px(x)}" cy="${py(y)}" r="14" fill="#ff704733"/><circle cx="${px(x)}" cy="${py(y)}" r="8" stroke="white" stroke-width="2.5" fill="#ea5835"/>`,y,node.unit);
  }
  function table(v,{plan,state,part}) {
    const [s,a]=v.columns,n=plan.nodes[s],output=plan.nodes[a],max=n.range[1];
    const count=Math.min(5,Math.round(max/state.values.base)*2);
    let body=label(47,22,'Side ('+n.unit+')',15,blue)+label(47,49,'Area ('+output.unit+')',15,coral);
    for(let i=1;i<=count;i++){
      const x=i===count?max:max*i/count,y=drawing.calculate(output,{[s]:x}),w=396/count,left=100+w*(i-1);
      const selected=Math.abs(x-state.values[s])<1e-8;
      const size=Math.min(16,(w-10)*1.6/Math.max(num(x).length,num(y).length));
      body+=part(v,s,'sample-'+i,`${num(x)} ${n.unit} gives ${num(y)} ${output.unit}`,
        rect(left+2,1,w-5,58,10,selected?'#e2e7ff':'#f5f4ee',selected?'#9ba7f5':'none')+
        label(left+w/2,22,num(x),size,blue)+label(left+w/2,49,num(y),size,coral),x,n.unit);
    }
    return body;
  }
  function flow(v,{plan,state,part}) {
    const relation=plan.nodes[v.edge], a=state.values[relation.from], b=state.values[relation.to];
    const sent=state.visible.trace===v.edge, ok=state.values[v.edge];
    const id=a.sessionId, status=sent?(ok?'200 · Accepted':'401 · Sign in again'):b.present?'Session active':'Signed out';
    const col=ok?green:coral;
    const browser=rect(26,53,196,164,16,'#fff',ink,2.5)+line('M27 86H221',ink)+
      ['#ff7962','#ffcf50','#50bd97'].map((c,i)=>`<circle cx="${45+i*15}" cy="70" r="4.2" fill="${c}"/>`).join('')+
      rect(45,102,158,96,9,'#edf0ff')+label(124,132,'Cookie',17,blue)+label(124,168,id,Math.min(28,210/id.length),ink,780);
    const server=[0,1,2].map(i=>xy(423,53+56*i,rect(0,0,191,49,10,i===1?(b.present?'#cff5e8':'#ffdfcf'):'#e9eafa',ink,2)+
      (i===1?label(95,31,b.present?'ID  '+id:'No record',Math.min(19,228/(id.length+4)),b.present?green:coral,740):
        line('M22 20H88M22 29H66','#97a1cc',3)+'<circle cx="166" cy="25" r="5" fill="#4bb88d"/>'))).join('');
    const conn=line('M242 136H403M392 126L403 136L392 146',sent?blue:'#838aaa',2.7,sent?'':'5 7')+
      label(321,112,sent?'Lookup':ok?'Same ID':'ID retained',16,ink)+
      rect(209,248,222,44,22,ok?'#def5ea':'#ffe5d9')+label(320,276,status,19,col,720);
    return label(124,32,'Browser',19)+label(518,32,'Server',19)+
      part(v,a.id,'id','The browser still holds cookie '+id+'.',browser,a.sessionId)+
      part(v,b.id,'present',b.present?'The session exists.':'Sign-out removed this record.',server,b.present)+
      part(v,v.edge,'result',status,conn,sent?(ok?200:401):status);
  }
  // Fixed, bundled artwork. No model SVG is ever parsed here.
  function hiding(v,{room,part,state}) {
    const svg=new DOMParser().parseFromString(room,'image/svg+xml').documentElement;
    const q=id=>svg.querySelector('#'+id), show=(id,on)=>q(id).setAttribute('opacity',on?1:0);
    const vis=state.visible,found=vis.outcome;
    let targets='';
    for(const [place,group] of [['sofa','left'],['table','right']]){
      const g=q(group),known=vis[v.id+'.'+place],visible=!found||place===found;
      const n=state.values[place], cat=q(place+'Cat');
      show(group,visible);show(place+'CatUnder',!found);
      cat.setAttribute('opacity',found?Number(visible):known ? .32+.0068*n : .61);
      g.querySelector('.number').textContent=known?n+'%':'?';
      g.querySelector('.dial').setAttribute('opacity',found?0:1);
      g.querySelector('.arc').setAttribute('stroke-dasharray',(known?n:0)+' 100');
      if(visible){
        const label=found?'The cat was found '+(place==='sofa'?'on the sofa.':'under the table.'):
          (place==='sofa'?'Sofa':'Table')+(known?' · '+n+'% chance':' · a possible hiding place');
        const x=place==='sofa'?63:381;
        const mark=part(v,'cat',place,label,rect(x,17,197,255,16,'transparent'),found?place:known?n:null,known&&!found?'%':'');
        targets+=mark;
      }
    }
    for(const id of ['found','halo','snooze'])show(id,!!found);
    if(found==='sofa'){
      q('found').setAttribute('transform','translate(161 61)');
      q('halo').setAttribute('transform','translate(-318 -60)');
      q('snooze').setAttribute('transform','translate(111 151) rotate(-10)');
    }
    show('look',vis.inspect!==undefined);
    const p=vis.inspect||0;
    q('look').setAttribute('transform',`translate(${283+62*p} ${191-32*Math.sin(Math.PI*p)}) scale(.81)`);
    return svg.innerHTML+targets;
  }
  const renderers={'geometry.square@1':square,'equation@1':equation,'table@1':table,'plot@1':plot,
    'process.flow@1':flow,'illustration.hiding@1':hiding};

  // --- board@1 trusted SVG renderers ---
  const fmt=x=>{
    if(!Number.isFinite(x))return '—';
    // Above a thousand, decimals only when they are exact, such as an amount of money.
    const abs=Math.abs(x),cents=abs<1e6&&Math.abs(x*100-Math.round(x*100))<1e-6;
    const d=abs>=1000&&!cents||Math.abs(x-Math.round(x))<1e-9?0:abs>=1?2:4;
    const s=x.toFixed(d).replace(/(\.\d*?[1-9])0+$/,'$1').replace(/\.0+$/,'');
    const [w,f]=s.split('.');
    return w.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(f?'.'+f:'');
  };
  const clip=(s,n)=>{s=String(s||'');return s.length>n?s.slice(0,n-1)+'…':s};
  const TONES={
    good:{bg:'#def5ea',stroke:'#147964',fg:'#147964'},
    bad:{bg:'#ffe5d9',stroke:'#bd4628',fg:'#bd4628'},
    new:{bg:'#edf0ff',stroke:'#465ae2',fg:'#465ae2'},
    plain:{bg:'#ffffff',stroke:'#cfd3e6',fg:ink},
  };
  const toneOf=t=>TONES[t]||TONES.plain;


  function exprText(expr, nodes, prec=0){
    if(typeof expr==='number') return fmt(expr);
    if(typeof expr==='string') return nodes[expr]?.label||expr;
    const [op,a,b]=expr;
    const bin=(sym,p,rp=p)=>{
      const s=exprText(a,nodes,p)+' '+sym+' '+exprText(b,nodes,rp);
      return p<prec?'('+s+')':s;
    };
    switch(op){
      case 'add': return bin('+',1);
      case 'sub': return bin('−',1,2);
      case 'mul': return bin('×',2);
      case 'div': return bin('÷',2,3);
      case 'mod': return bin('mod',2,3);
      case 'pow': {
        const base=exprText(a,nodes,4);
        if(b===2)return base+'²';
        if(b===3)return base+'³';
        const s=base+' ^ '+exprText(b,nodes,3);
        return 3<prec?'('+s+')':s;
      }
      case 'neg': return '−'+exprText(a,nodes,3);
      case 'sqrt': return '√('+exprText(a,nodes,0)+')';
      default: return op+'('+expr.slice(1).map(x=>exprText(x,nodes,0)).join(', ')+')';
    }
  }

  function boardFormula(v,{plan,state,part}){
    const n=plan.nodes[v.ref], val=state.values[v.ref], b=state.board;
    const tone=toneOf(b.marks[v.ref]);
    const uses=e=>e===b.focus||Array.isArray(e)&&e.slice(1).some(uses);
    const isFocus=!!b.focus&&(b.focus===v.ref||b.focus===v.id||uses(n.expr));
    const expr=text.fit(n.label+' = '+exprText(n.expr,plan.nodes),396,{lines:2,size:17,min:11});
    const valStr=fmt(val)+(n.unit?' '+n.unit:'');
    const valSize=Math.min(20,Math.max(13,155*1.5/Math.max(4,valStr.length)));
    const g=(isFocus?rect(14,3,612,58,15,'none','#465ae228',5):'')+
      rect(18,7,604,50,13,'#ffffff',isFocus?blue:'#e3e2db',isFocus?2.4:1.4)+
      lines(expr.lines,34,expr.lines.length>1?28:38,expr.size,18,ink,680,'start')+
      rect(444,13,166,38,10,b.marks[v.ref]?tone.bg:'#ffdfcf',b.marks[v.ref]?tone.stroke:'none',1.5)+
      label(527,38,valStr,valSize,b.marks[v.ref]?tone.fg:coral,780);
    return {w:640,h:64,body:part(v,v.ref,'formula',`${n.label} = ${valStr}`,g,val,n.unit||'')};
  }

  function boardCurve(v,{plan,state,part}){
    const xNode=plan.nodes[v.x], yNode=plan.nodes[v.y];
    const [xLo,xHi]=xNode.range, spanX=Math.max(1e-9,xHi-xLo);
    const pts=[];
    let yMin=Infinity, yMax=-Infinity;
    const base={...state.values};
    for(let i=0;i<=80;i++){
      const xv=xLo+(spanX*i)/80;
      const env={...base,[v.x]:xv};
      for(const id of plan.derivedOrder) env[id]=drawing.evalExpr(plan.nodes[id].expr,env);
      const yv=env[v.y];
      if(Number.isFinite(yv)){
        pts.push([xv,yv]);
        if(yv<yMin)yMin=yv;
        if(yv>yMax)yMax=yv;
      } else pts.push(null);
    }
    if(!Number.isFinite(yMin)){yMin=0;yMax=10;}
    if(yMin>0 && yMin<yMax*0.35) yMin=0;
    if(Math.abs(yMax-yMin)<1e-9){yMin-=1;yMax+=1;}
    else {const pad=(yMax-yMin)*0.1; yMax+=pad; if(yMin<0)yMin-=pad;}
    const px=x=>64+236*(x-xLo)/spanX;
    const py=y=>218-170*(y-yMin)/(yMax-yMin);
    const axis=(x,y,n,color,anchor)=>{
      const f=text.fit(n.label+(n.unit?' ('+n.unit+')':''),236,{size:13,min:9});
      return label(x,y,f.lines[0],f.size,color,700,anchor);
    };
    let body=rect(8,6,304,256,14,'#ffffff','#e5e4dc',1.2);
    for(let i=0;i<=4;i++){
      const gx=xLo+spanX*i/4, gy=yMin+(yMax-yMin)*i/4;
      body+=line(`M64 ${py(gy).toFixed(1)}h236 M${px(gx).toFixed(1)} 48v170`,'#ecebe4',1.1)+
        label(58,py(gy)+4,fmt(gy),10.5,faint,580,'end')+
        label(px(gx),234,fmt(gx),10.5,faint,580);
    }
    let path='', open=false;
    for(const pt of pts){
      if(!pt){open=false;continue;}
      path+=(open?'L':'M')+px(pt[0]).toFixed(1)+' '+py(pt[1]).toFixed(1);
      open=true;
    }
    body+=line('M64 46V218H302','#8d93a5',1.5)+
      axis(64,28,yNode,coral,'start')+
      axis(182,253,xNode,blue,'middle')+
      (path?line(path,blue,3.2):'');
    const cx=state.values[v.x], cy=state.values[v.y];
    if(Number.isFinite(cx)&&Number.isFinite(cy)){
      const sx=px(cx), sy=py(cy);
      const desc=`${xNode.label}: ${fmt(cx)} ${xNode.unit||''} → ${yNode.label}: ${fmt(cy)} ${yNode.unit||''}`.trim();
      const tip=`${fmt(cy)}${yNode.unit?' '+yNode.unit:''}`;
      const tw=Math.max(48,tip.length*7+14), tx=Math.min(296-tw/2,Math.max(66+tw/2,sx));
      body+=part(v,v.y,'point',desc,
        line(`M64 ${sy.toFixed(1)}H${sx.toFixed(1)}V218`,coral,1.5,'4 4')+
        `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="12" fill="#ff704730"/>`+
        `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6.5" stroke="#fff" stroke-width="2.2" fill="#ea5835"/>`+
        rect(tx-tw/2,Math.max(36,sy-30),tw,20,9,'#191b40')+
        label(tx,Math.max(50,sy-16),tip,11,'#fff',720),
        cy,yNode.unit||'');
    }
    return {w:320,h:268,body};
  }

  function boardBars(v,{plan,state,part},wide=false,beside=false){
    const nums=v.numbers.map(id=>plan.nodes[id]), rowH=nums.length>4?32:38;
    // As tall as its bars, unless it stands next to another chart.
    const W=wide?640:320, H=Math.max(beside?268:0,58+nums.length*(rowH+6)), b=state.board;
    const unit=nums[0]?.unit||'';
    // Scale stably across current and initial values (plus any set targets) so bars visibly move.
    const vals=nums.map(n=>state.values[n.id]);
    let maxVal=Math.max(1e-9,...vals.map(Math.abs));
    for(const n of nums){
      if(n.kind==='input'&&n.range) maxVal=Math.max(maxVal,Math.abs(n.initial),Math.abs(n.range[1])*0.6);
    }
    let body=rect(8,6,W-16,H-12,14,'#ffffff','#e5e4dc',1.2)+
      label(24,29,clip('Comparison'+(unit?' ('+unit+')':''),32),13,faint,700,'start');
    const labelW=wide?155:108, valW=wide?100:76, barX=22+labelW, barW=W-barX-valW-22;
    nums.forEach((n,i)=>{
      const val=state.values[n.id], frac=Math.max(0,Math.min(1,Math.abs(val)/maxVal));
      const y=44+i*(rowH+6), mark=b.marks[n.id], isFocus=b.focus===n.id;
      const fill=mark==='good'?green:mark==='bad'?coral:mark==='new'?blue:i%2?coral:blue;
      const bw=Math.max(4,frac*barW);
      const vTxt=fmt(val)+(unit?' '+unit:'');
      const name=text.fit(n.label,labelW-12,{lines:2,size:12.5,min:10}),amount=text.fit(vTxt,valW+6,{lines:2,size:12.5,min:9.5});
      const g=(isFocus?rect(16,y-3,W-32,rowH+4,9,'#edf0ff','none'):'')+
        lines(name.lines,barX-8,y+rowH/2+4.5-(name.lines.length-1)*6.5,name.size,13,ink,680,'end')+
        rect(barX,y+4,barW,rowH-8,7,'#f2f1ea')+
        rect(barX,y+4,bw,rowH-8,7,fill)+
        lines(amount.lines,barX+barW+8,y+rowH/2+4.5-(amount.lines.length-1)*6.5,amount.size,13,fill,750,'start');
      body+=part(v,n.id,'bar',`${n.label} · ${vTxt}`,g,val,unit);
    });
    return {w:W,h:H,body};
  }

  function boardGrid(v,{state,part}){
    const W=640,b=state.board,cols=v.head.length;
    // Give a wordy column more of the width. Then wrap, and let the row grow.
    const need=v.head.map((h,c)=>Math.max(...[h,...v.rows.map(r=>r[c])].map(t=>Math.min(260,text.width(t,12.5)+26)),64));
    const total=need.reduce((x,y)=>x+y,0),widths=need.map(n=>n/total*(W-36));
    const left=widths.map((_,c)=>18+widths.slice(0,c).reduce((x,y)=>x+y,0));
    const cells=(row,most)=>row.map((t,c)=>text.fit(t,widths[c]-20,{lines:most,size:12.5,min:10.5}));
    const tall=row=>Math.max(...row.map(c=>c.lines.length))*15+19;
    const write=(row,y,h,colors,weight)=>row.map((c,i)=>
      lines(c.lines,left[i]+12,y+h/2+4.5-(c.lines.length-1)*7.5,c.size,15,colors,i?weight:700,'start')).join('');
    const head=cells(v.head,3),headH=tall(head),rows=v.rows.map(r=>cells(r,4)),heights=rows.map(tall);
    const H=28+headH+heights.reduce((x,y)=>x+y,0);
    let y=8+headH;
    let body=rect(18,8,W-36,H-16,13,'#ffffff','#e1e0d8',1.3)+rect(18,8,W-36,headH,13,'#f3f4fc')+write(head,8,headH,blue,740);
    v.rows.forEach((row,ri)=>{
      const rowKey=v.id+'.'+(ri+1),h=heights[ri],top=y;y+=h;
      if(b.hidden[rowKey])return;
      const mark=b.marks[rowKey],isFocus=b.focus===rowKey,tone=toneOf(mark);
      const fill=mark?tone.bg:isFocus?'#edf0ff':ri%2?'#faf9f4':'#ffffff';
      const g=rect(19,top,W-38,h,0,fill)+line(`M18 ${top}H${W-18}`,'#ecebe4',1)+
        (isFocus?rect(20,top+1,W-40,h-2,4,'none',blue,2):'')+write(rows[ri],top,h,mark?tone.fg:ink,560);
      body+=part(v,v.id,'row-'+(ri+1),row.join(' · '),g,row.join(' | '));
    });
    return {w:W,h:H,body};
  }

  function boardPassage(v,{state,part}){
    const W=640, b=state.board, hl=b.underlines[v.id];
    const words=v.text.split(/\s+/).filter(Boolean);
    const lines=[]; let cur=[], len=0;
    words.forEach((w,wi)=>{
      if(cur.length && len+1+w.length>70){lines.push(cur);cur=[];len=0;}
      cur.push({w,wi}); len+=(len?1:0)+w.length;
    });
    if(cur.length)lines.push(cur);
    const lineH=24, H=Math.max(84,48+lines.length*lineH+14);
    let inner=rect(18,8,W-36,H-16,13,'#ffffff','#e1e0d8',1.2)+
      rect(18,8,5,H-16,2,blue)+
      label(36,30,'Source · Page '+v.page,12.5,blue,740,'start');
    lines.forEach((lineWords,li)=>{
      const y=54+li*lineH;
      let textRuns='';
      lineWords.forEach(({w,wi},idx)=>{
        const hot=hl && wi>=hl[0] && wi<=hl[1];
        const sp=idx?' ':'';
        textRuns+=hot?`${sp}<tspan fill="${coral}" font-weight="780" text-decoration="underline">${esc(w)}</tspan>`:esc(sp+w);
      });
      inner+=`<text x="36" y="${y}" fill="#353856" font-size="14" font-weight="520" unicode-bidi="plaintext">${textRuns}</text>`;
    });
    return {w:W,h:H,body:part(v,v.id,'passage',`Source page ${v.page}: ${clip(v.text,90)}`,inner,v.text)};
  }

  function renderBoard(plan,state,{artwork,compact=false,selected='',prefix='sk',camera}={}){
    const parts=new Map();
    function part(view,entityId,subpart,title,markup,value,unit='',details) {
      const key=[view.id,entityId,subpart].join('.');
      parts.set(key,{drawingId:plan.unit.drawing.id,viewId:view.id,entityId,subpart,value,unit,...details,
        label:title,sourceRef:plan.unit.source?{page:plan.unit.source.page}:undefined,mediaMs:state.ms,cueId:state.cue});
      return `<g data-part="${esc(key)}" tabindex="0" role="button" aria-label="${esc(title)}" aria-pressed="${key===selected}">${markup}</g>`;
    }
    const b=state.board;
    const allViews=Object.values(plan.views).filter(v=>!b.hidden[v.id]);
    const formulas=allViews.filter(v=>v.kind==='formula@1');
    const maps=allViews.filter(v=>v.kind==='map@1');
    const medium=allViews.filter(v=>v.kind==='curve@1'||v.kind==='bars@1');
    const wideBottom=allViews.filter(v=>v.kind==='grid@1'||v.kind==='passage@1');
    const W=640;
    let y=6, content='';

    const issues=[],spaces=[];
    // One camera was turned by hand. The others keep following Inky.
    const held=v=>!camera?.id||camera.id===v.id?camera:undefined;
    for(const v of allViews.filter(v=>v.kind==='spatial@1'||v.kind==='worked@1')){
      const r=(v.kind==='spatial@1'?spatial:solid).paint(v,{plan,state,part,label,compact,selected,camera:held(v)});
      content+=xy(0,y,r.body);y+=r.h+6;
      spaces.push(r.space);
      issues.push(...r.issues||[]);
    }
    for(const v of allViews.filter(v=>v.kind==='assembly@1')){
      const r=assembly.paint(v,{plan,state,part,label,rect,compact});
      content+=xy(0,y,r.body);y+=r.h+6;
      issues.push(...r.issues);
    }
    for(const v of allViews.filter(v=>v.kind==='picture@1')){
      const r=assets.paint(v,{plan,state,part,artwork,label,rect,compact});
      content+=xy(0,y,r.body);y+=r.h+6;
    }
    for(const v of formulas){
      const r=boardFormula(v,{plan,state,part});
      content+=xy(0,y,r.body); y+=r.h+6;
    }
    for(const v of maps){
      const r=map.paint(v,{plan,state,part,label,rect,compact,camera:held(v)});
      if(r.space)spaces.push(r.space);
      content+=xy(0,y,r.body); y+=r.h+8;
      issues.push(...r.issues);
    }
    if(medium.length){
      if(!compact && medium.length>=2){
        for(let i=0;i<medium.length;i+=2){
          const pair=medium.slice(i,i+2);
          if(pair.length===2){
            const left=pair[0].kind==='curve@1'?boardCurve(pair[0],{plan,state,part}):boardBars(pair[0],{plan,state,part},false,true);
            const right=pair[1].kind==='curve@1'?boardCurve(pair[1],{plan,state,part}):boardBars(pair[1],{plan,state,part},false,true);
            content+=xy(0,y,left.body)+xy(320,y,right.body);
            y+=Math.max(left.h,right.h)+8;
          } else {
            const one=pair[0].kind==='curve@1'?boardCurve(pair[0],{plan,state,part}):boardBars(pair[0],{plan,state,part},true);
            content+=xy((W-one.w)/2,y,one.body);
            y+=one.h+8;
          }
        }
      } else {
        for(const v of medium){
          const one=v.kind==='curve@1'?boardCurve(v,{plan,state,part}):boardBars(v,{plan,state,part},!compact);
          content+=xy((W-one.w)/2,y,one.body);
          y+=one.h+8;
        }
      }
    }
    for(const v of wideBottom){
      const r=v.kind==='grid@1'?boardGrid(v,{plan,state,part}):boardPassage(v,{plan,state,part});
      content+=xy(0,y,r.body); y+=r.h+8;
    }
    if(!content){
      y=140;
      content=label(W/2,76,clip(plan.unit.title||'Board',48),19,faint,680);
    }
    const height=Math.max(120,y+4);
    const ns=prefix.replace(/[^a-zA-Z0-9_-]/g,'')+'-';
    content=content.replace(/(id="|href="#|url\(#)([\w-]+)/g,(_,attr,id)=>attr+ns+id);
    const description=plan.unit.title||Array.from(parts.values(),p=>p.label).join('. ');
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" font-family="Fig, Readex, system-ui, sans-serif" role="group" aria-label="${esc(description)}">${rect(0,0,W,height,0,'#fffef6')}${content}</svg>`;
    return {svg,parts,state,issues,spaces,space:spaces.find(s=>s.id===camera?.id)||spaces[0]};
  }

  function render(plan,state,{room,artwork,compact=false,selected='',prefix='sk',camera}={}) {
    if(!plan.unit.drawing)return {svg:null,parts:new Map(),state};
    if(plan.isBoard)return renderBoard(plan,state,{artwork,compact,selected,prefix,camera});
    const parts=new Map();
    function part(view,entityId,subpart,title,markup,value,unit='') {
      const key=[view.id,entityId,subpart].join('.');
      parts.set(key,{drawingId:plan.unit.drawing.id,viewId:view.id,entityId,subpart,value,unit,
        label:title,sourceRef:plan.unit.drawing.sourceRef,mediaMs:state.ms,cueId:state.cue});
      return `<g data-part="${esc(key)}" tabindex="0" role="button" aria-label="${esc(title)}" aria-pressed="${key===selected}">${markup}</g>`;
    }
    let content='',height=0;
    const views=Object.values(plan.views), main=views.filter(v=>!['table@1','equation@1'].includes(v.kind));
    const wide=main.some(v=>v.kind==='illustration.hiding@1'||v.kind==='process.flow@1');
    const columns=compact?1:Math.max(1,main.length);
    const width=wide?640:Math.max(columns*340,views.some(v=>v.kind==='table@1')?500:450);
    const body=v=>renderers[v.kind](v,{plan,part,state,room});
    for(const view of views.filter(v=>v.kind==='equation@1')){
      content+=xy((width-450)/2,4,body(view));height+=61;
    }
    main.forEach((view,i)=>{
      const row=Math.floor(i/columns),w=wide?640:340;
      content+=xy((width-columns*w)/2+(i%columns)*w,height+row*274,body(view));
    });
    height+=wide?314:Math.ceil(main.length/columns)*274;
    for(const view of views.filter(v=>v.kind==='table@1')){
      content+=xy((width-500)/2,height+5,body(view));height+=70;
    }
    // Prefix local paint references so independent boards can coexist.
    const ns=prefix.replace(/[^a-zA-Z0-9_-]/g,'')+'-';
    content=content.replace(/(id="|href="#|url\(#)([\w-]+)/g,(_,attr,id)=>attr+ns+id);
    const description=Array.from(parts.values(),p=>p.label).join('. ');
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Fig, system-ui, sans-serif" role="group" aria-label="${esc(description)}">${rect(0,0,width,height,0,'#fffef6')}${content}</svg>`;
    return {svg,parts,state};
  }
  function pick(frame,key){
    const part=frame.parts.get(key);
    return part?{...part,mediaMs:frame.state.ms,cueId:frame.state.cue}:null;
  }
  function snapshot(frame){
    if(!frame.svg)return null;
    return frame.svg.replace(/ (?:data-part|aria-pressed|tabindex)="[^"]*"/g,'').replaceAll(' role="button"','');
  }
  return {render,pick,snapshot};
})(typeof module==='undefined'?SketchlingDrawing:require('./drawing.js'));
if(typeof module!=='undefined')module.exports=SketchlingViews;
