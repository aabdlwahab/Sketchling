// Simulations and 3D maps of computing parts, drawn with the shipped renderer.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const drawing=require('../Drawing/drawing.js'),views=require('../Drawing/views.js'),solid=require('../Drawing/solid.js');
const objects=require('../Drawing/objects.js'),map=require('../Drawing/map.js');
const {inspect}=require('../Drawing/check.js');
const samples=require('./fixtures/simulations.json');
const engine=process.env.SKETCHLING_ENGINE||join(__dirname,'../Sketchling.app/Contents/MacOS/sketchling-engine');
const form=JSON.parse(execFileSync(engine,['board-form','detailed','pictures'])).properties;
// The engine answers one line for each request.
const compile=boards=>execFileSync(engine,['drawing'],{input:boards.map(b=>JSON.stringify({composition:'board@1',answer:'Fine.',...b})+'\n').join(''),maxBuffer:1<<28}).toString().trim().split('\n').map(JSON.parse);
const show=(what,say='Here it is now.')=>({say,do:[{op:'show',what,on:say.split(' ')[0]}]});
const simulation=(method,[values,w,labels]=samples[method])=>({title:method,views:[{kind:'simulation',id:'sim',method,values,with:w,labels}],
  steps:[show('sim'),{say:'Then it runs all the way to the end.',do:[]}]});
const draw=(plan,values={},options={})=>views.render(plan,drawing.stateAt(plan,0,values),options);
const broken=/NaN|Infinity|undefined|\[object/;
const things=names=>names.map((icon,i)=>({id:'t'+i,label:'Part '+'ABCDEFGH'[i],icon}));
const chain=n=>Array.from({length:n-1},(_,i)=>({id:'l'+i,from:'t'+i,to:'t'+(i+1),label:'next'}));
const system=(names,more={})=>({title:'System',layout:'row',things:things(names),links:chain(names.length),steps:[show('map')],...more});

test('every simulation in the form plays from start to end on a desktop and a phone',()=>{
  const methods=form.views.items.anyOf.flatMap(v=>v.properties.method?.enum||[]);
  assert.deepEqual(methods.toSorted(),Object.keys(samples).toSorted());
  const replies=compile(methods.map(m=>simulation(m)));
  methods.forEach((method,i)=>{
    const {ok,unit,error}=replies[i];
    assert.ok(ok,method+': '+error);
    assert.deepEqual(inspect(unit),[],method);
    const plan=drawing.prepare(unit),last=plan.nodes.sim_step.range[1],seen=new Set();
    for(let k=0;k<=8;k++)for(const compact of [false,true]){
      const f=draw(plan,{sim_step:last*k/8},{compact});
      assert.doesNotMatch(f.svg,broken,method);
      assert.deepEqual(f.issues,[],method);
      if(!compact)seen.add(f.svg);
    }
    assert.ok(seen.size>4,method+' hardly moves');
    // Moving the step by hand shows what the lesson shows there.
    const end=drawing.stateAt(plan,plan.ms);
    assert.equal(end.values.sim_step,last,method+' stops early');
    assert.equal(views.render(plan,end).space.now,draw(plan,{sim_step:last}).space.now);
  });
});

test('the current sum is written under the scene and read out',()=>{
  const [{unit}]=compile([simulation('convolution',[[[1,2,0],[0,3,3],[2,1,0]],[[1,0],[0,1]],[]])]),plan=drawing.prepare(unit);
  const f=draw(plan,{sim_step:1});
  assert.equal(f.space.now,'1·1 + 2·0 + 0·0 + 3·1 = 4');
  assert.match(f.svg,/1·1 \+ 2·0/);
  assert.equal(draw(plan,{sim_step:0}).space.now,'');
});

test('a sum with Arabic names still runs from left to right',()=>{
  const [{unit}]=compile([simulation('attention',[[[2,1],[0,3]],[],['الكلب','نبح بصوت']])]);
  const svg=draw(drawing.prepare(unit),{sim_step:1}).svg;
  assert.ok(svg.includes('\u2067الكلب\u2069 → \u2067الكلب\u2069 0.73 · \u2067نبح بصوت\u2069 0.27'));
});

test('a simulation turns by hand and looks straight on when asked',()=>{
  const [{unit}]=compile([{...simulation('hash_table'),steps:[show('sim'),{say:'Look at it from the front now.',do:[{op:'pose',what:'sim',pose:'front',on:'front'}]}]}]);
  const plan=drawing.prepare(unit),home=views.render(plan,drawing.stateAt(plan,0)).space,end=views.render(plan,drawing.stateAt(plan,plan.ms)).space;
  assert.notEqual(home.yaw,0);
  assert.equal(end.yaw,0);
  const turned=draw(plan,{},{camera:{id:'sim',yaw:70,pitch:40,zoom:1.5}}).space;
  assert.deepEqual([turned.yaw,turned.pitch,turned.zoom],[70,40,1.5]);
});

test('a scene that did not come from the engine is refused, and words cannot add markup',()=>{
  const [{unit}]=compile([simulation('attention',[[[2,1],[1,3]],[],['<b>x','"a"']])]);
  assert.doesNotMatch(draw(drawing.prepare(unit),{sim_step:2}).svg,/<b>/);
  const change=fn=>{const copy=structuredClone(unit);fn(copy.drawing.views[0].scene);return ()=>drawing.prepare(copy)};
  assert.throws(change(s=>s.els[0].k='script'),/part/);
  assert.throws(change(s=>s.els[0].c='"onload="'),/part/);
  assert.throws(change(s=>s.els.find(e=>e.a).a[0][2].s=[1,NaN,1]),/change/);
  assert.throws(change(s=>s.last=99),/drive/);
  assert.throws(change(s=>s.els=Array(601).fill(s.els[0])),/scene/);
});

test('the form offers the icons that can be drawn, each with an object of its own',()=>{
  assert.deepEqual(form.things.items.properties.icon.enum.filter(i=>i!=='none').toSorted(),map.icons.toSorted());
  const eye=solid.lens(28,30,60,100,100);
  for(const name of objects.names){
    const svg=solid.draw(objects.build(name),eye);
    assert.ok(svg.length>60,name);
    assert.doesNotMatch(svg,broken,name);
  }
});

test('a map of computing parts stands in 3D and can lie flat again',()=>{
  const [{unit},{unit:town}]=compile([system(['image_input','conv_layer','softmax']),system(['person','shop','bank'])]);
  const plan=drawing.prepare(unit),front=draw(plan);
  assert.equal(front.space.model,'map');
  assert.deepEqual(inspect(unit),[]);
  const turned=draw(plan,{},{camera:{id:'map',yaw:40,pitch:50}});
  assert.notEqual(turned.svg,front.svg);
  const flat=draw(plan,{},{camera:{id:'map',flat:true}});
  assert.equal(flat.space.flat,true);
  assert.equal(draw(drawing.prepare(town)).space,undefined);
  for(const f of [front,turned,flat]){
    assert.doesNotMatch(f.svg,broken);
    for(const name of ['Part A','Part B','Part C'])assert.ok(f.svg.includes(name));
  }
});

test('turning one view leaves the other one where Inky holds it',()=>{
  const board=system(['image_input','conv_layer','softmax'],{views:simulation('convolution').views,steps:[show('map'),show('sim')]});
  const [{unit}]=compile([board]),plan=drawing.prepare(unit),state=drawing.stateAt(plan,plan.ms);
  const at=camera=>Object.fromEntries(views.render(plan,state,{camera}).spaces.map(s=>[s.id,s.yaw]));
  const rest=at();
  assert.deepEqual(at({id:'sim',yaw:77}),{...rest,sim:77});
  assert.deepEqual(at({id:'map',yaw:31}),{...rest,map:31});
});

test('nearer things are drawn over farther ones from every side',()=>{
  const box=(x,y,c)=>({k:'box',p:[x,y,0],s:[1,1,1],c});
  for(const yaw of [0,45,90,135,180,225,270,315]){
    const eye=solid.lens(yaw,25,20,0,0),els=[box(0,0,'sky'),box(1.2,0,'gold'),box(0,1.2,'mint'),box(1.2,1.2,'coral')];
    // A greater depth is nearer to the eye.
    const order=solid.sorted(els,eye).map(e=>eye.depth([e.p[0],e.p[1],.5]));
    for(let i=1;i<order.length;i++)assert.ok(order[i]>order[i-1]-1e-6,yaw+': '+order);
  }
});

test('a remainder is worked out and written like on paper',()=>{
  const board={title:'Slots',numbers:[{id:'key',label:'Key',is:'example',value:15},{id:'slot',label:'Slot',is:'calculated',formula:'key % 7'}],
    views:[{kind:'formula',id:'rule',number:'slot'}],steps:[show('rule'),{say:'Now the key is 23.',do:[{op:'set',what:'key',to:23,on:'23'}]}]};
  const [{ok,unit,error}]=compile([board]);
  assert.ok(ok,error);
  const plan=drawing.prepare(unit);
  assert.equal(drawing.stateAt(plan,0).values.slot,1);
  assert.equal(drawing.stateAt(plan,plan.ms).values.slot,2);
  assert.match(draw(plan).svg.replace(/<[^>]*>/g,''),/Key mod 7/);
});

test('the recorded words of every example follow each other',()=>{
  const {readdirSync}=require('node:fs'),folder=join(__dirname,'../Drawing/examples');
  for(const file of readdirSync(folder).filter(f=>f.endsWith('.json'))){
    const {request,track}=require(join(folder,file)),times=track.words.map(([ms])=>ms);
    assert.ok(times.every((ms,i)=>!i||ms>times[i-1])&&times.at(-1)<track.ms,file);
    if(request.steps)assert.equal(track.words.map(([,w])=>w).join(' '),request.steps.map(s=>s.say).join(' '),file);
  }
});
