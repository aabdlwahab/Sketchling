// Turns trusted SVG geometry into pencil strokes. Nothing here reads a clock:
// the same markup and progress always give the same partial drawing and tip.
const SketchlingStrokes=(()=>{
  'use strict';
  const identity=[1,0,0,1,0,0],round=x=>Math.round(x*100)/100;
  const times=([a,b,c,d,e,f],[g,h,i,j,k,l])=>[a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f];
  const apply=([a,b,c,d,e,f],[x,y])=>[a*x+c*y+e,b*x+d*y+f];
  const numbers=s=>(s.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)||[]).map(Number);
  function matrix(text=''){
    let m=identity;
    for(const [,kind,body] of text.matchAll(/(\w+)\(([^)]*)\)/g)){
      const [a=0,b,c=0,...rest]=numbers(body),r=a*Math.PI/180;
      if(kind==='translate')m=times(m,[1,0,0,1,a,b||0]);
      if(kind==='scale')m=times(m,[a,0,0,b??a,0,0]);
      if(kind==='skewX')m=times(m,[1,0,Math.tan(r),1,0,0]);
      if(kind==='skewY')m=times(m,[1,Math.tan(r),0,1,0,0]);
      if(kind==='matrix')m=times(m,[a,b,c,...rest]);
      if(kind==='rotate')m=times(times(times(m,[1,0,0,1,b||0,c]),
        [Math.cos(r),Math.sin(r),-Math.sin(r),Math.cos(r),0,0]),[1,0,0,1,-(b||0),-c]);
    }
    return m;
  }
  const sample=(n,at)=>Array.from({length:n},(_,i)=>at((i+1)/n));
  function arc([x0,y0],rx,ry,tilt,large,sweep,[x1,y1]){
    rx=Math.abs(rx);ry=Math.abs(ry);
    if(!rx||!ry||(x0===x1&&y0===y1))return [[x1,y1]];
    // Endpoint to center conversion, SVG 1.1 appendix F.6.
    const p=tilt*Math.PI/180,cos=Math.cos(p),sin=Math.sin(p),dx=(x0-x1)/2,dy=(y0-y1)/2;
    const u=cos*dx+sin*dy,v=cos*dy-sin*dx,grow=Math.sqrt(Math.max(1,(u/rx)**2+(v/ry)**2));
    rx*=grow;ry*=grow;
    const k=(large===sweep?-1:1)*Math.sqrt(Math.max(0,((rx*ry)**2-(rx*v)**2-(ry*u)**2)/((rx*v)**2+(ry*u)**2)));
    const cu=k*rx*v/ry,cv=-k*ry*u/rx,cx=cos*cu-sin*cv+(x0+x1)/2,cy=sin*cu+cos*cv+(y0+y1)/2;
    const from=Math.atan2((v-cv)/ry,(u-cu)/rx);
    let span=Math.atan2((-v-cv)/ry,(-u-cu)/rx)-from;
    if(sweep&&span<0)span+=2*Math.PI;
    if(!sweep&&span>0)span-=2*Math.PI;
    return sample(Math.max(3,Math.ceil(Math.abs(span)/.26)),t=>{
      const a=from+span*t,x=rx*Math.cos(a),y=ry*Math.sin(a);
      return [cx+cos*x-sin*y,cy+sin*x+cos*y];
    });
  }
  function path(d){
    const lines=[],tokens=d.match(/[a-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)||[];
    let i=0,op='',at=[0,0],start=at,near=null,line=null;
    const read=()=>Number(tokens[i++]);
    // The two arc flags may be written without separators, as in "a5 5 0 01.4 3".
    const flag=()=>{
      const t=tokens[i];
      if(t.length>1){tokens[i]=t.slice(1);return Number(t[0])}
      i++;return Number(t);
    };
    const point=rel=>{const x=read(),y=read();return rel?[at[0]+x,at[1]+y]:[x,y]};
    const add=points=>{if(!line)lines.push(line=[at]);line.push(...points);at=points.at(-1)};
    while(i<tokens.length){
      if(/[a-z]/i.test(tokens[i]))op=tokens[i++];
      const kind=op.toUpperCase(),rel=op!==kind,from=at;
      if(kind==='Z'){if(line){add([start]);line=null}at=start;near=null;continue}
      if(kind==='M'){at=start=point(rel);line=null;near=null;op=rel?'l':'L';continue}
      if(kind==='L')add([point(rel)]);
      else if(kind==='H'){const x=read();add([[rel?at[0]+x:x,at[1]]])}
      else if(kind==='V'){const y=read();add([[at[0],rel?at[1]+y:y]])}
      else if(kind==='C'||kind==='S'){
        const a=kind==='C'?point(rel):near?.[0]==='C'?[2*at[0]-near[1][0],2*at[1]-near[1][1]]:at;
        const b=point(rel),c=point(rel);
        add(sample(10,t=>[0,1].map(k=>(1-t)**3*from[k]+3*(1-t)**2*t*a[k]+3*(1-t)*t*t*b[k]+t**3*c[k])));
        near=['C',b];continue;
      }else if(kind==='Q'||kind==='T'){
        const a=kind==='Q'?point(rel):near?.[0]==='Q'?[2*at[0]-near[1][0],2*at[1]-near[1][1]]:at,c=point(rel);
        add(sample(10,t=>[0,1].map(k=>(1-t)**2*from[k]+2*(1-t)*t*a[k]+t*t*c[k])));
        near=['Q',a];continue;
      }else if(kind==='A'){
        const rx=read(),ry=read(),tilt=read(),large=flag(),sweep=flag();
        add(arc(from,rx,ry,tilt,!!large,!!sweep,point(rel)));
      }else break;
      near=null;
    }
    return lines;
  }
  function outline(tag,a){
    const n=k=>Number(a[k])||0;
    if(tag==='path')return path(a.d||'');
    if(tag==='line')return [[[n('x1'),n('y1')],[n('x2'),n('y2')]]];
    if(tag==='polyline'||tag==='polygon'){
      const v=numbers(a.points||''),points=v.flatMap((x,i)=>i%2?[]:[[x,v[i+1]]]);
      if(tag==='polygon'&&points.length)points.push(points[0]);
      return [points];
    }
    if(tag==='circle'||tag==='ellipse'){
      const rx=n(tag==='circle'?'r':'rx'),ry=n(tag==='circle'?'r':'ry');
      return [Array.from({length:33},(_,i)=>[n('cx')+rx*Math.sin(i*Math.PI/16),n('cy')-ry*Math.cos(i*Math.PI/16)])];
    }
    const x=n('x'),y=n('y'),w=n('width'),h=n('height');
    const r=Math.min(w/2,h/2,a.rx===undefined?n('ry'):n('rx'));
    return path(`M${x+r} ${y}h${w-2*r}a${r} ${r} 0 0 1 ${r} ${r}v${h-2*r}a${r} ${r} 0 0 1 ${-r} ${r}h${2*r-w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2*r-h}a${r} ${r} 0 0 1 ${r} ${-r}`);
  }
  // Pale fills would leave an invisible pencil line on the paper.
  function pencilColor(color){
    const hex=/^#([\da-f]{3,8})$/i.exec(color)?.[1];
    if(!hex)return /^(none|white|transparent)$/.test(color)?null:'#27294d';
    const wide=hex.length>=6,[r,g,b]=[0,1,2].map(i=>parseInt(wide?hex.slice(2*i,2*i+2):hex[i]+hex[i],16));
    return .3*r+.59*g+.11*b>205?null:'#'+(wide?hex.slice(0,6):hex.slice(0,3));
  }
  const cache=new Map();
  function parse(markup){
    if(cache.has(markup))return cache.get(markup);
    const marks=[],open=[];
    const paint=(attrs,key)=>attrs[key]??open.findLast(g=>g.attrs[key]!==undefined)?.attrs[key];
    for(const m of markup.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>([^<]*)/g)){
      const [,close,tag,text,empty,inner]=m;
      if(!tag)continue;
      if(close){if(open.at(-1)?.tag===tag)open.pop();continue}
      const attrs=Object.fromEntries([...text.matchAll(/([\w:-]+)="([^"]*)"/g)].map(a=>[a[1],a[2]]));
      const m2=times(open.at(-1)?.matrix||identity,matrix(attrs.transform));
      if(tag==='g'){if(!empty)open.push({tag,attrs,matrix:m2,start:`<g${text}>`});continue}
      if(tag==='text'){
        // Letters appear when the pencil reaches them.
        const end=markup.indexOf('</text>',m.index);
        const spot=apply(m2,[Number(attrs.x)||0,Number(attrs.y)||0]);
        marks.push({markup:markup.slice(m.index,end<0?undefined:end+7),lines:[],length:0,tip:spot});
        if(!empty)open.push({tag,attrs,matrix:m2,start:''});
      }else if(['path','line','polyline','polygon','circle','ellipse','rect'].includes(tag)){
        const lines=outline(tag,attrs).filter(l=>l.length>1).map(l=>l.map(p=>apply(m2,p)));
        const seen=paint(attrs,'opacity')!=='0'&&(paint(attrs,'stroke')??'none')+(paint(attrs,'fill')??'')!=='nonenone';
        const length=seen?lines.reduce((sum,l)=>sum+l.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-l[i][0],p[1]-l[i][1]),0),0):0;
        // A line is sketched at its own width. A filled shape gets a pencil outline.
        const own=pencilColor(paint(attrs,'stroke')??'none');
        marks.push({markup:`<${tag}${text}/>`,lines,length,
          width:own?(Number(paint(attrs,'stroke-width'))||1)*Math.sqrt(Math.abs(m2[0]*m2[3]-m2[1]*m2[2])):0,
          color:own||pencilColor(paint(attrs,'fill')??'#000')||'#8a8ca3'});
      }else continue;
      marks.at(-1).open=open.filter(g=>g.tag==='g').map(g=>g.start).join('');
      marks.at(-1).close='</g>'.repeat(open.filter(g=>g.tag==='g').length);
    }
    const result={marks,length:marks.reduce((sum,m)=>sum+m.length,0)};
    if(cache.size>=60)cache.delete(cache.keys().next().value);
    cache.set(markup,result);
    return result;
  }
  // Finished marks keep their color. The one under the pencil is still an outline.
  function trace(markup,progress){
    const {marks,length}=parse(markup);
    if(progress>=1||!length)return {markup,tip:null};
    let left=Math.max(0,progress)*length,done='',tip=null;
    for(const mark of marks){
      if(left>=mark.length){
        left-=mark.length;done+=mark.open+mark.markup+mark.close;
        tip=mark.lines.at(-1)?.at(-1)||mark.tip||tip;
        continue;
      }
      let d='';
      for(const line of mark.lines){
        tip=line[0];d+='M'+tip.map(round).join(' ');
        for(let i=1;i<line.length;i++){
          const [a,b]=[line[i-1],line[i]],step=Math.hypot(b[0]-a[0],b[1]-a[1]),t=Math.min(1,left/(step||1));
          tip=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
          d+='L'+tip.map(round).join(' ');left-=step;
          if(left<=0)break;
        }
        if(left<=0)break;
      }
      done+=`<path d="${d}" fill="none" stroke="${mark.color}" ${mark.width?`stroke-width="${Math.round(mark.width*100)/100}"`:'stroke-width="2.2" vector-effect="non-scaling-stroke"'} stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    }
    return {markup:done,tip};
  }
  // Inky holds the pencil. Shrink near the top edge so the whole character fits.
  function pencil([x,y],progress=0){
    if(typeof SketchlingPen==='undefined')return '';
    // Pivot about the graphite tip, keeping it on the stroke even when seeking.
    const lean=5*Math.sin(progress*4*Math.PI);
    const scale=Math.min(.21,Math.max(.045,(y-2)/231));
    return `<g pointer-events="none" transform="translate(${round(x)} ${round(y)}) rotate(${round(lean)}) scale(${round(scale*100)/100}) translate(-236 -221)">${SketchlingPen}</g>`;
  }
  return {trace,pencil,path};
})();
if(typeof module!=='undefined')module.exports=SketchlingStrokes;
