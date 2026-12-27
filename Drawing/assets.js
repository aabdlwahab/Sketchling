// Local SVG symbols and host-owned placement. Generated assets must first pass
// the same strict geometry-only parser on creation AND on document reopen.
const SketchlingAssets = (() => {
  'use strict';
  const strokes=typeof module==='undefined'?SketchlingStrokes:require('./strokes.js');
  function localCatalog() {
    if(typeof module==='undefined')return SketchlingCatalog;
    const data=structuredClone(require('./assets/catalog.json'));
    for(const [id,a] of Object.entries(data)){
      a.body=require('node:fs').readFileSync(__dirname+'/assets/'+id+'.svg','utf8')
        .replace(/^[\s\S]*?<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'');
    }
    return data;
  }
  const catalog=localCatalog();
  const notice=typeof module==='undefined'?SketchlingAssetNotice:require('node:fs').readFileSync(__dirname+'/assets/NOTICE.txt','utf8');
  const customSpec={version:1,viewBox:[0,0,240,200],contact:[120,200],anchors:{}};
  function specFor(item){
    const spec=item.asset==='custom'?customSpec:
      typeof item.asset==='string'&&Object.hasOwn(catalog,item.asset)?catalog[item.asset]:undefined;
    return spec?.version===item.version?spec:undefined;
  }
  const fail=()=>{throw Error('The illustration did not pass the SVG checks.')};
  const safeArt=new WeakMap();
  const numeric=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  const allowedTags=new Set('g path rect circle ellipse line polygon polyline'.split(' '));
  const dimensions=new Set('x y x1 y1 x2 y2 cx cy r rx ry width height stroke-width stroke-miterlimit'.split(' '));
  function attribute(name,value){
    const v=value.trim();
    if(dimensions.has(name))return numeric.test(v)&&Math.abs(+v)<=5000;
    if(['opacity','fill-opacity','stroke-opacity'].includes(name))return numeric.test(v)&&+v>=0&&+v<=1;
    if(name==='fill'||name==='stroke')return /^(?:none|white|black|#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8})$/i.test(v);
    if(name==='stroke-linecap')return /^(round|butt|square)$/.test(v);
    if(name==='stroke-linejoin')return /^(round|bevel|miter)$/.test(v);
    if(name==='fill-rule')return /^(nonzero|evenodd)$/.test(v);
    if(name==='transform')return v.length<240&&/^(?:(?:translate|rotate|scale|matrix|skew[XY])\([\d.,+\- \t]+\)\s*)+$/.test(v)
      &&(v.match(/[+-]?(?:\d+\.?\d*|\.\d+)/g)||[]).every(n=>Math.abs(+n)<=5000);
    if(name==='d'||name==='points'||name==='stroke-dasharray'){
      if(v.length>16000||!(name==='d'?/^[Mm][MmLlHhVvCcSsQqTtAaZzEe0-9.,+\s-]+$/:/^[0-9.,+\sEe-]+$/).test(v))return false;
      return (v.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/ig)||[]).every(n=>Math.abs(+n)<=5000);
    }
    return false;
  }
  function sanitize(raw){
    if(typeof raw!=='string'||raw.length>64000||/<[!?](?!\-\-)|&/.test(raw))fail();
    const svg=new DOMParser().parseFromString(raw,'image/svg+xml').documentElement;
    if(svg.nodeName!=='svg'||svg.querySelector('parsererror')||
        svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number).join(' ')!=='0 0 240 200')fail();
    let count=0,shapes=0;
    function copy(node,depth){
      if(depth>12||++count>400||node.attributes.length>22)fail();
      const tag=depth?node.nodeName:'g';
      if(!allowedTags.has(tag))fail();
      if(tag!=='g')shapes++;
      let attrs='';
      for(const {name,value} of node.attributes){
        if(!depth&&['xmlns','viewBox','width','height'].includes(name))continue;
        if(!attribute(name,value))fail();
        attrs+=` ${name}="${value.trim()}"`;
      }
      let body='';
      for(const child of node.childNodes){
        if(child.nodeType===1)body+=copy(child,depth+1);
        else if(child.nodeType!==8&&(child.nodeType!==3||child.textContent.trim()))fail();
      }
      return !depth&&!attrs?body:`<${tag}${attrs}>${body}</${tag}>`;
    }
    const body=copy(svg,0);
    if(shapes<3)fail();
    // Only the reconstructed geometry enters the page. Verify non-empty,
    // reasonably sized bounds before it is eligible for the document cache.
    const test=document.createElementNS('http://www.w3.org/2000/svg','svg');
    test.style.cssText='position:fixed;visibility:hidden;pointer-events:none;left:-2000px';
    test.innerHTML=body;
    document.body.append(test);
    let fitted;
    try{
      const {x,y,width,height}=test.getBBox();
      if(![x,y,width,height].every(Number.isFinite)||width<12||height<12||Math.max(width,height)<75||
         x< -5||y< -5||x+width>245||y+height>205)fail();
      // Illustrator margins vary. Fit the visible geometry to the contact point,
      // leaving two units for the bottom stroke. Cache only the original geometry.
      const scale=Math.min(230/width,192/height);
      fitted=`<g transform="translate(120 198) scale(${scale}) translate(${-x-width/2} ${-y-height})">${body}</g>`;
    }finally{test.remove()}
    const token=Object.freeze({svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200">${body}</svg>`});
    safeArt.set(token,fitted);
    return token;
  }
  function preview(token){
    if(!safeArt.has(token))fail();
    return token.svg;
  }
  function instances(view){
    return view.items?.length?view.items:[{id:view.id,at:'floor',label:view.idea,asset:'custom',version:1}];
  }
  function missing(view){return instances(view).find(i=>i.asset==='custom')}
  function description(item,view){return item.id===view.id?view.idea:item.label}
  function browse(root){
    const grid=document.createElement('div'),details=document.createElement('div');
    const filter=document.createElement('div'),query=document.createElement('input'),group=document.createElement('select'),count=document.createElement('span');
    filter.className='library-filter';query.type='search';query.placeholder='Search objects';query.dir='auto';
    query.setAttribute('aria-label',query.placeholder);group.setAttribute('aria-label','Asset category');
    group.append(new Option('All categories',''));
    for(const category of new Set(Object.values(catalog).map(a=>a.category)))group.append(new Option(category,category));
    count.setAttribute('role','status');
    filter.append(query,group,count);
    const credits=document.createElement('details'),title=document.createElement('summary'),license=document.createElement('div');
    title.textContent='Art credits and licenses';license.textContent=notice;
    credits.append(title,license);
    const code=document.createElement('textarea');
    grid.className='tiles';code.readOnly=true;code.rows=2;
    code.setAttribute('aria-label','Board item JSON');
    code.onclick=()=>code.select();
    root.append(filter,grid,details,code,credits);
    for(const [id,a] of Object.entries(catalog)){
      const button=document.createElement('button');
      button.dataset.category=a.category;
      button.dataset.search=[id,id.replaceAll('.',' '),...a.aliases].join(' ').toLowerCase();
      button.innerHTML=`<svg aria-hidden="true" viewBox="${a.viewBox.join(' ')}" stroke-linecap="round" stroke-linejoin="round">${a.body}</svg>`;
      button.append(id);
      button.onclick=()=>{
        for(const el of grid.children)el.setAttribute('aria-pressed',el===button);
        const slots=Object.keys(a.anchors);
        details.textContent=[id+' · v'+a.version,a.source,
          slots.length?'Attach at '+slots.map(s=>'item.'+s).join(' or '):'',
          a.joints?'Set drive to an input ID for motion':''].filter(Boolean).join(' · ');
        const label=id.startsWith('cat.')?a.pose+' cat':id.replaceAll('.',' ');
        code.value=JSON.stringify({id:'item',asset:id,label,at:'floor',drive:''});
      };
      grid.append(button);
    }
    function refresh(){
      const terms=query.value.trim().toLowerCase().split(/\s+/);
      let first=null,total=0;
      for(const button of grid.children){
        button.hidden=!!(group.value&&button.dataset.category!==group.value)||!terms.every(term=>button.dataset.search.includes(term));
        if(!button.hidden){total++;first??=button}
      }
      count.textContent=total+' '+(total===1?'object':'objects');
      code.hidden=!first;grid.hidden=!first;grid.scrollTop=0;
      if(first)first.click();
      else {details.textContent='No matches. Try another name or category.';code.value=''}
    }
    query.oninput=group.onchange=refresh;
    refresh();
  }
  function layout(view,base=198) {
    // Build from the leaves up so an entire stack fits its parent's free space.
    // All local boxes are relative to the bottom contact of their root object.
    const groups=new Map(),roots=[];
    for(const item of instances(view)){
      const spec=specFor(item);
      const [x,y,w,h]=spec.viewBox;
      const group={spec,boxes:[{item,spec,left:x-spec.contact[0],top:y-spec.contact[1],w,h}]};
      groups.set(item.id,group);
      if(item.at==='floor')roots.push(group);
    }
    function bounds(boxes){
      return {left:Math.min(...boxes.map(b=>b.left)),right:Math.max(...boxes.map(b=>b.left+b.w)),
        top:Math.min(...boxes.map(b=>b.top))};
    }
    function place(boxes,cx,cy,scale){
      for(const b of boxes){
        b.left=cx+b.left*scale;b.top=cy+b.top*scale;b.w*=scale;b.h*=scale;
      }
    }
    for(const {boxes} of [...groups.values()].reverse()){
      const {item}=boxes[0];
      if(item.at==='floor')continue;
      const [parent,slot]=item.at.split('.');
      const host=groups.get(parent),[ax,ay,aw,ah]=host.spec.anchors[slot];
      const {left,right,top}=bounds(boxes);
      const scale=Math.min(aw/(2*Math.max(-left,right)),ah/-top);
      place(boxes,ax-host.spec.contact[0],ay-host.spec.contact[1],scale);
      host.boxes.push(...boxes);
    }
    // Reserve hidden objects too. A reveal must never move its neighbors.
    const lane=600/roots.length;
    roots.forEach(({boxes},index)=>{
      const {left,right,top}=bounds(boxes);
      const scale=Math.min((lane-28)/(right-left),(base-22)/-top);
      place(boxes,20+lane*(index+.5)-(right+left)*scale/2,base,scale);
    });
    return [...groups.values()].map(({boxes:[b]})=>({
      item:b.item,spec:b.spec,x:b.left,y:b.top,width:b.w,height:b.h
    }));
  }
  function paint(view,{plan,state,part,artwork,label,rect,compact}){
    const base=compact&&instances(view).length===1?310:198;
    const b=state.board, boxes=layout(view,base), symbols=new Map(),hidden=new Set();
    let content=rect(6,4,628,base+48,18,'#fff7e7')+
      `<path d="M20 ${base}H620" stroke="#e0cda6" stroke-width="2"/>`;
    let pencil='';
    for(const {item,spec,x,y,width,height} of boxes){
      const {id,asset,drive}=item;
      if(b.hidden[id]||b.removed[id]||(item.at!=='floor'&&hidden.has(item.at.split('.')[0]))){
        hidden.add(id);continue;
      }
      const custom=asset==='custom';
      let body=custom?safeArt.get(artwork):spec.body;
      if(!body)body='<rect x="28" y="18" width="184" height="176" rx="24" fill="#fffdf5" stroke="#9594af" stroke-dasharray="8 8" stroke-width="4"/><path d="M92 80C92 42 150 42 150 80C150 109 120 97 120 127M120 151v1" stroke="#655ea2" fill="none" stroke-width="10" stroke-linecap="round"/>';
      if(spec.joints){
        const range=plan.nodes[drive]?.range;
        const p=range?Math.min(1,Math.max(0,(state.values[drive]-range[0])/(range[1]-range[0]||1))):0;
        for(const [joint,{min,max,axis}] of Object.entries(spec.joints)){
          const offset=min+p*(max-min);
          body=body.replace(`data-joint="${joint}"`,`transform="translate(${axis==='x'?offset:0} ${axis==='y'?offset:0})"`);
        }
      }
      const drawn=b.draw[id]<1?strokes.trace(body,b.draw[id]):null;
      if(drawn){
        body=drawn.markup;
        // The tip is in artwork units. Move it to where this instance stands.
        if(drawn.tip&&b.pen===id)pencil=strokes.pencil([x+(drawn.tip[0]-spec.viewBox[0])*width/spec.viewBox[2],
          y+(drawn.tip[1]-spec.viewBox[1])*height/spec.viewBox[3]],b.draw[id]);
      }
      const key='asset-'+asset.replaceAll('.','-')+(spec.joints||drawn?'-'+id:'');
      symbols.set(key,`<symbol id="${key}" viewBox="${spec.viewBox.join(' ')}" stroke-linecap="round" stroke-linejoin="round">${body}</symbol>`);
      const focus=b.focus===id||b.focus===view.id;
      const color=({good:'#19785e',bad:'#c4462c',new:'#465ae2'})[b.marks[id]]||'#465ae2';
      let inner='';
      if(item.at==='floor')inner+=`<ellipse cx="${x+width/2}" cy="${base}" rx="${width*.51}" ry="6" fill="#e5c583" opacity=".46"/>`;
      if(focus||b.marks[id])inner+=rect(x-5,y-5,width+10,height+10,10,'#fff3a04d',color,2.6);
      inner+=`<use href="#${key}" x="${x}" y="${y}" width="${width}" height="${height}"/>`;
      if(item.at==='floor'){
        const name=[...item.label].length>25?[...item.label].slice(0,24).join('')+'…':item.label;
        inner+=label(x+width/2,base+34,name,Math.min(compact?22:17,270/[...name].length),focus?color:'#191b40',730);
      }
      const title=item.label+(drive?' · '+Number(state.values[drive].toPrecision(5))+' '+(plan.nodes[drive].unit||''):'');
      content+=part(view,id,'object',title,inner,drive?state.values[drive]:asset,drive?plan.nodes[drive].unit:'',
        {assetId:asset,assetVersion:item.version,anchor:item.at,drive:drive||undefined});
    }
    const credit=boxes.some(b=>b.spec.code)?`<metadata>${notice.replaceAll('&','&amp;').replaceAll('<','&lt;')}</metadata>`:'';
    return {h:base+56,body:`${credit}<defs>${[...symbols.values()].join('')}</defs>${content}${pencil}`};
  }
  return {sanitize,preview,specFor,instances,missing,description,layout,paint,browse,ids:Object.keys(catalog)};
})();
if(typeof module!=='undefined')module.exports=SketchlingAssets;
