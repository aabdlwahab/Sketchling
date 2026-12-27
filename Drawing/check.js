// Watches a compiled lesson the way a learner would, with the shipped renderer.
// Returns sentences a teacher model can act on. An empty list means it is clear.
const SketchlingCheck=(()=>{
  'use strict';
  const here=typeof module==='undefined';
  const drawing=here?SketchlingDrawing:require('./drawing.js'),views=here?SketchlingViews:require('./views.js');
  function inspect(unit,track=null){
    const found=new Set();
    let plan;
    try{plan=drawing.prepare(unit,track)}catch(e){return ['the drawing cannot be opened: '+e.message]}
    if(!unit.drawing)return [];
    const frame=(ms,compact=false)=>{
      const f=views.render(plan,drawing.stateAt(plan,Math.max(0,Math.min(plan.ms,ms))),{compact});
      if(/ (?:x|y|cx|cy|r|rx|ry|d|width|height|transform|viewBox|font-size)="[^"]*(?:NaN|Infinity|undefined)/.test(f.svg))found.add('a shape has no valid position or size');
      if(!compact)for(const issue of f.issues||[])found.add(issue);
      return f;
    };
    try{
      const last=[frame(plan.ms),frame(plan.ms,true)];
      for(let i=0;i<6;i++)frame(plan.ms*i/6,i%2>0);
      if(!plan.isBoard)return [...found];
      for(const v of Object.values(plan.views))if(v.kind==='map@1'&&v.layout!=='sides'&&v.links.length>1){
        const ends=new Set(v.links.flatMap(id=>[plan.nodes[id].from,plan.nodes[id].to])),lone=v.things.filter(id=>!ends.has(id));
        if(lone.length*2<v.things.length)for(const id of lone)found.add(`${id} has no arrow to or from it. Link it to what it relates to, or leave it out`);
      }
      if(![...found].some(t=>t.includes('cut off')))for(const [,text] of last[0].svg.matchAll(/>([^<>]*…)<\/text>/g))
        if(!JSON.stringify(unit).includes(text))found.add(`"${text}" is cut off on screen; use fewer words there`);
      const height=Number(/viewBox="0 0 \d+ ([\d.]+)"/.exec(last[0].svg)[1]);
      if(height>1020)found.add('the board is too tall to see at once; keep the one or two views that matter most');
      const parts=f=>[...f.parts.values()];
      const uses=(e,id)=>e===id||Array.isArray(e)&&e.slice(1).some(x=>uses(x,id));
      // A number is on screen when a visible view shows it or is driven by it.
      const shows=(f,target)=>{
        const [root,row]=target.split('.');
        if(row)return parts(f).some(p=>p.viewId===root&&(p.subpart==='row-'+row||plan.views[root].kind==='spatial@1'));
        return parts(f).some(p=>p.entityId===root||p.viewId===root||p.drive===root||
          uses(plan.nodes[p.entityId]?.expr,root)||plan.views[p.viewId]?.x===root);
      };
      const number=id=>['input','derived'].includes(plan.nodes[id]?.kind);
      const lone=e=>!plan.events.some(o=>o!==e&&o.at[0]===e.at[0]&&!number(o.target));
      for(const e of plan.events){
        const {start,stop}=plan.times[e.id],step='step '+(e.at[0]+1);
        const before=frame(start-1),after=frame((stop??start)+1);
        const name=e.target;
        if(e.op==='set'){
          if(before.state.values[name]===e.to)found.add(`${step} sets ${name} to ${e.to}, the value it already has`);
          else if(before.svg===after.svg)found.add(`${step} changes ${name}, but nothing on the board moves. Add a view that uses ${name}, or remove the change`);
        }else if(['show','draw','send'].includes(e.op)){
          // An empty scene may be shown first and then drawn part by part.
          if(!shows(after,name)&&!shows(frame(plan.stepTimes[e.at[0]].end-1),name)){
            const later=plan.events.some(o=>o.at[0]>e.at[0]&&['show','draw'].includes(o.op)&&plan.nodes[o.target]?.view===name);
            found.add(`${step}: ${name} is still ${later?`empty after "${e.op}", because everything in it is drawn later. Draw its first object in this step`:`not visible after "${e.op}". What it is attached to was removed`}`);
          }
        }else if(number(name)){
          // The voice may name a number while something else moves.
          if(!shows(after,name)&&lone(e))found.add(`${step} only points at ${name}, a number that no view shows. Point at a visible part instead, or add a formula or bars view with ${name}`);
        }else if(!shows(e.op==='remove'?before:after,name)){
          found.add(`${step}: "${e.op}" points at ${name}, which is not on the board at that moment. Show or draw it in this step or earlier`);
        }
      }
    }catch(e){found.add('the drawing stops with an error: '+e.message)}
    return [...found].slice(0,8);
  }
  return {inspect};
})();
if(typeof module!=='undefined')module.exports=SketchlingCheck;
