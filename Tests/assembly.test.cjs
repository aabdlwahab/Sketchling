const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {join}=require('node:path');
const drawing=require('../Drawing/drawing.js'),views=require('../Drawing/views.js');
const {solve,inspect}=require('../Drawing/assembly.js'),fx=require('../Drawing/effects.js');
const assets=require('../Drawing/assets.js');
const engine=process.env.SKETCHLING_ENGINE||join(__dirname,'../Sketchling.app/Contents/MacOS/sketchling-engine');
function compile(request,track){
  const p=spawnSync(engine,['drawing'],{input:JSON.stringify(request)+'\n',encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);
  const result=JSON.parse(p.stdout);
  assert.ok(result.ok,result.error);
  return drawing.prepare(result.unit,track);
}
function lesson(key){
  const {request,track}=require('../Drawing/examples/'+key+'.json');
  return compile(request,track);
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
const frame=(p,t,overrides,reduced)=>views.render(p,drawing.stateAt(p,t,overrides,reduced));
test('the pump piston, rod and handle keep their offsets while the barrel stays still',()=>{
  const p=lesson('pump'),a=frame(p,0),b=frame(p,0,{travel:100});
  const pick=(f,id)=>views.pick(f,'machine.'+id+'.part');
  for(const part of ['piston','rod','handle','barrel','base']){
    const shift=pick(b,part).center[1]-pick(a,part).center[1];
    assert.equal(shift,['barrel','base'].includes(part)?0:54);
    assert.equal(pick(b,part).entityId,part);
  }
  assert.equal(pick(frame(p,3210),'rod').value,50);
  assert.equal(pick(frame(p,3210,{},true),'piston').value,100);
  assert.equal(frame(p,p.ms).state.values.travel,0);
  assert.equal(frame(p,0).svg,a.svg);
});
test('pitch centers, turn ratio and mesh phase work beyond a single pair',()=>{
  const req=structuredClone(require('../Drawing/examples/gears.json').request);
  const parts=req.views[0].parts;
  parts.push({...parts[1],id:'third',parent:'follower',w:17,label:'Third'});
  const p=compile(req);
  for(const t of [0,.17,.5,.95,1]){
    const [a,b,c]=solve(p.views.machine,t).values();
    near(b.x-a.x,a.radius+b.radius);near(c.x-b.x,b.radius+c.radius);
    near(a.turn,360*t);near(b.turn,-720*t);near(c.turn,a.turn*24/17);
    near((c.angle-180)*17+b.angle*12,180);
  }
  assert.deepEqual(p.nodes.travel.range,[0,360]);
});
test('pulley conserves the two rope runs and the wheel follows the rim displacement',()=>{
  const p=lesson('pulley');
  const [start,load,pull]=solve(p.views.machine,0).values();
  for(let i=0;i<=100;i++){
    const [wheel,left,right]=solve(p.views.machine,i/100).values();
    near(wheel.y,start.y);near(left.y,load.y-i);near(right.y,pull.y+i);
    near(left.rope+right.rope,load.rope+pull.rope);
    near(wheel.angle*Math.PI/180*wheel.radius,i);
  }
});
test('a lever uses the same graph and preserves the ratio of arm lengths',()=>{
  const p=lesson('lever');
  for(let i=0;i<=16;i++){
    const s=solve(p.views.machine,i/16),a=s.get('short'),b=s.get('long'),pin=s.get('pin');
    near(a.x-pin.x,-(b.x-pin.x)/2);
    near(a.y-pin.y,-(b.y-pin.y)/2);
    near(Math.hypot(b.x-pin.x,b.y-pin.y),128);
  }
});
test('drawing follows speech and pencil sound through seek and retiming',()=>{
  const p=lesson('gears'),event=p.events.find(e=>e.op==='draw'),timing=p.times[event.id];
  const at=(timing.start+timing.stop)/2,half=frame(p,at);
  assert.equal(frame(p,timing.start-1).parts.has('machine.follower.part'),false);
  near(half.state.board.draw.follower,.5);
  assert.match(half.svg,/vector-effect="non-scaling-stroke"/);
  assert.doesNotMatch(frame(p,at,{},true).svg,/non-scaling-stroke/);
  const {cues,issues}=fx.compile(p.unit.drawing.effects,p.times,{pencil:{loopable:true},dial:{},tap:{},pop:{}});
  assert.deepEqual(cues.map(c=>c.sound),['pop','pencil','dial','tap','dial']);
  assert.deepEqual(issues,[]);assert.ok(cues.some(c=>c.start===timing.start&&c.stop===timing.stop));
  const track=structuredClone(require('../Drawing/examples/gears.json').track);
  track.ms+=800;track.words.forEach(w=>w[0]+=800);
  const later=drawing.prepare(p.unit,track);
  assert.equal(frame(later,at+800).svg,half.svg);
  assert.equal(frame(p,at).svg,half.svg);
});
test('fill, flow, trace, split, scale and slideX share the same bounded drive',()=>{
  for(const [joint,shape,travel] of [['fill','tank',0],['flow','pipe',90],['trace','line',0],['split','block',60],['scale','disc',2],['slideX','bar',45]]){
    const req=structuredClone(require('../Drawing/examples/lever.json').request);
    const parts=req.views[0].parts;
    parts[1].joint='fixed';parts[1].travel=0;
    Object.assign(parts[3],{joint,shape,travel,w:45,h:20});
    const p=compile(req);
    const at=n=>views.snapshot(frame(p,p.ms,{travel:n}));
    assert.notEqual(at(0),at(13),joint);assert.notEqual(at(13),at(26),joint);
    assert.doesNotMatch(at(13),/NaN|Infinity|data-part|<script|tabindex/);
  }
});
test('a swing keeps its hinge still and swings the other end the named way',()=>{
  const goes={Up:[1,-1],Down:[1,1],Left:[0,-1],Right:[0,1]};
  for(const end of ['left','right','top','bottom'])for(const way of ['left','right'].includes(end)?['Up','Down']:['Left','Right']){
    const level=['left','right'].includes(end),first=['left','top'].includes(end),[w,h]=level?[100,10]:[10,100];
    const view={parts:[{id:'arm',label:'Arm',shape:'bar',color:'blue',joint:'hinge'+{left:'Right',right:'Left',top:'Bottom',bottom:'Top'}[end]+'Swing'+way,parent:'',x:7,y:-3,w,h,travel:40}]};
    const tip=(t,k)=>{
      const s=solve(view,t).get('arm'),a=s.angle*Math.PI/180,[x,y]=level?[50,0]:[0,50];
      return [s.x+k*(x*Math.cos(a)-y*Math.sin(a)),s.y+k*(x*Math.sin(a)+y*Math.cos(a))];
    };
    const k=first?-1:1,[axis,sign]=goes[way];
    for(const t of [.3,1])for(const i of [0,1])near(tip(t,-k)[i],tip(0,-k)[i]);
    assert.ok((tip(1,k)[axis]-tip(0,k)[axis])*sign>60,end+way);
  }
});
test('automatic layout catches unrelated collisions and disconnected parts',()=>{
  const v=structuredClone(lesson('lever').views.machine);
  assert.deepEqual(inspect(v).issues,[]);
  v.parts.at(-1).parent='';
  assert.ok(inspect(v).issues.some(t=>t.includes('overlap')));
  v.parts.at(-1).parent='support';v.parts.at(-1).x=300;
  assert.ok(inspect(v).issues.some(t=>t.includes('gap')));
  // The motor already carries the arm. A second turn of its own doubles the swing.
  const part=(id,shape,joint,parent,y,w,h,travel)=>({id,label:id,shape,color:'blue',joint,parent,x:0,y,w,h,travel});
  const wiper=joint=>inspect({parts:[part('shaft','disc','rotate','',0,16,16,110),part('arm','bar',joint,'shaft',-60,10,120,joint==='fixed'?0:110)]}).issues;
  assert.deepEqual(wiper('fixed'),[]);
  assert.match(wiper('rotate')[0],/turns 220/);
});
test('water looks like water, upright pipes pour down, and moving gears count in whole degrees',()=>{
  const {request}=structuredClone(require('../Drawing/examples/tank.json')),tank=request.views.find(v=>v.kind==='assembly').parts.find(p=>p.shape==='tank');
  tank.color='steel';
  const p=compile(request);
  assert.ok(frame(p,p.ms).svg.includes('#58a6ec'));
  const gears=lesson('gears');
  for(let i=1;i<20;i++)for(const [,n] of frame(gears,gears.ms*i/20).svg.matchAll(/>(-?[\d.]+)°</g))assert.match(n,/^-?\d+(\.\d)?$/);
});
test('tampered saved parts cannot add markup, invalid geometry or cycles',()=>{
  const p=lesson('pulley');
  for(const patch of [{parent:'pull'},{shape:'path'},{color:'url(#x)'},{w:Infinity},{joint:'left'},{h:-8},{y:1},{label:[]}]){
    const u=structuredClone(p.unit);
    Object.assign(u.drawing.views[0].parts[2],patch);
    assert.throws(()=>drawing.prepare(u),/assembly/);
  }
});
test('all catalog entries have geometry and exported illustrations carry the attribution',()=>{
  assert.ok(assets.ids.length>=200);
  for(const id of assets.ids)assert.ok(assets.specFor({asset:id,version:1}).body.trim(),id);
  const req=structuredClone(require('../Drawing/examples/objects.json').request);
  req.views[0].items[3].asset='microscope';
  const p=compile(req),svg=views.snapshot(frame(p,p.ms));
  assert.match(svg,/Twemoji graphics/);assert.match(svg,/creativecommons.org\/licenses\/by\/4.0/);
  assert.doesNotMatch(svg,/<image|<script|href="http/);
});
