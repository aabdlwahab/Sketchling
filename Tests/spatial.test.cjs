const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const drawing=require('../Drawing/drawing.js'),views=require('../Drawing/views.js');
const {inspect}=require('../Drawing/check.js');
const {crossSection,crankPosition}=require('../Drawing/spatial.js');
const engine=process.env.SKETCHLING_ENGINE||join(__dirname,'../Sketchling.app/Contents/MacOS/sketchling-engine');
const example=name=>structuredClone(require('../Drawing/examples/'+name+'.json'));
const compile=r=>JSON.parse(execFileSync(engine,['drawing'],{input:JSON.stringify(r)+'\n'}));
function plan(name){
 const {request,track}=example(name);
 const reply=compile(request);
 assert.ok(reply.ok,reply.error);
 assert.deepEqual(inspect(reply.unit,track),[]);
 return drawing.prepare(reply.unit,track);
}
const frame=(p,t,values={},camera,reduced=false)=>views.render(p,drawing.stateAt(p,t,values,reduced),{camera});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);

test('the center plane meets four or six distinct cube edges, with a regular hexagon at full tilt',()=>{
 for(const t of [0,.24,.5,.51,.65,1]){
  const ps=crossSection(t);
  assert.equal(ps.length,t<=.5?4:6);
  const lengths=ps.map((p,i)=>{
   near(p[2]+t*(p[0]+p[1]),0);
   assert.ok(p.filter(n=>Math.abs(n)===1).length>=2);
   return Math.hypot(...p.map((v,j)=>v-ps[(i+1)%ps.length][j]));
  });
  if(t===1)for(const l of lengths)near(l,Math.SQRT2);
  if(t===.65)assert.equal(lengths.filter(n=>n<1).length,2);
 }
 const p=plan('cube'),end=frame(p,p.ms);
 assert.equal(end.space.sides,6);
 near(end.space.pitch,Math.atan(1/Math.SQRT2)*180/Math.PI);
 const tilted=frame(p,p.ms,{move:65});
 assert.equal(tilted.space.regular,false);
 assert.equal(views.pick(tilted,'scene.scene.section').value,65);
 assert.equal(frame(p,p.ms,{move:50}).space.sides,4);
});

test('separating a fault changes the camera and gap independently of the measured drop',()=>{
 const p=plan('fault'),e=p.events.find(e=>e.op==='pose'),{start,stop}=p.times[e.id];
 const mid=frame(p,(start+stop)/2);
 near(mid.space.open,.5);
 near(mid.space.value,6);
 assert.equal(frame(p,start-1).space.open,0);
 assert.equal(frame(p,start,{},undefined,true).space.open,1);
 const open=frame(p,stop);
 assert.equal(views.pick(open,'scene.scene.fault').drive,'move');
 assert.equal(open.space.value,6);
 assert.equal(frame(p,p.ms).space.open,0);
 assert.equal(frame(p,p.ms).space.value,0);
 const delayed=drawing.prepare(p.unit,{ms:p.ms+800,words:p.words.map(([ms,w])=>[ms+800,w])});
 near(frame(delayed,(start+stop)/2+800).space.open,.5);
 assert.equal(views.snapshot(mid),views.snapshot(frame(p,(start+stop)/2)));
});

test('every slip moves only the right block, and a sideways one is measured on the ground',()=>{
 const slips={fault_right_side_down:'down',fault_right_side_up:'up',fault_slides_right:'right',fault_slides_left:'left'};
 // Where the line across the ground or the red bed sits on either side, seen from the front.
 const heights=svg=>[...svg.matchAll(/data-part="scene\.scene\.(left|right)"/g)].length;
 for(const [model,slip] of Object.entries(slips)){
  const {request}=example('fault');
  Object.assign(request.views[0],{model,labels:['Fence','Fault','Slip']});
  const reply=compile(request);
  assert.ok(reply.ok,reply.error);
  assert.deepEqual(inspect(reply.unit),[]);
  const p=drawing.prepare(reply.unit),at=v=>frame(p,0,{move:v},{pose:'front'});
  assert.equal(at(6).space.slip,slip);
  assert.equal(heights(at(6).svg),2);
  const pick=(f,k)=>f.svg.includes('data-part="scene.scene.'+k+'"');
  const level=slip==='down'||slip==='up';
  assert.equal(pick(at(6),'bed'),level);assert.equal(pick(at(6),'line'),!level);
  // From the front a vertical slip is seen side on, a sideways one from above.
  assert.equal(at(6).space.pitch<10,level);
  assert.notEqual(at(6).svg,at(0).svg);
  // A block that did not move says so.
  assert.equal(views.pick(at(6),'scene.scene.left').label,'Slip · 0 m');
  assert.equal(views.pick(at(6),'scene.scene.right').label,'Slip · 6 m');
  // The scale never changes with the slip, so distances can be compared.
  const width=f=>/scene\.scene\.left"[^]*?matrix\(([-\d.]+)/.exec(f.svg)[1];
  assert.equal(width(at(6)),width(at(0)));
 }
 const unit=structuredClone(plan('fault').unit);
 delete unit.drawing.views[0].slip;
 assert.throws(()=>drawing.prepare(unit),/Invalid 3D slip/);
});

test('pointing at a numbered part highlights its label without selecting it',()=>{
 for(const name of ['fault','cube','crank']){
  const {request}=example(name);
  request.steps=[{say:'First look here, then here, then here.',do:[{op:'show',what:'scene',on:'First'},{op:'focus',what:'scene.2',on:'then here'},
   {op:'set',what:'move',on:'then here',to:name==='fault'?0:90}]}];
  const reply=compile(request);
  assert.ok(reply.ok,reply.error);
  assert.deepEqual(inspect(reply.unit),[]);
  const p=drawing.prepare(reply.unit),svg=frame(p,p.ms).svg;
  assert.equal(svg.split('#ffe279').length,2,name+' highlights one label');
  assert.ok(!svg.includes('aria-pressed="true"'));
  request.steps[0].do[1].what='scene.4';
  assert.equal(compile(request).ok,false);
 }
});

test('an Arabic caption keeps its number and unit together',()=>{
 const {request}=example('fault');
 request.views[0].labels=['الطبقة','الفالق','الإزاحة'];
 const p=drawing.prepare(compile(request).unit),svg=frame(p,0,{move:3}).svg;
 assert.ok(svg.includes('>\u2067الإزاحة · \u20683 m\u2069\u2069</text>'));
 assert.ok(frame(plan('fault'),0,{move:3}).svg.includes('>Drop · 3 m</text>'));
});

test('trees stand upright on a block that slid sideways',()=>{
 const {request}=example('fault');
 request.views[0].model='fault_slides_left';
 const p=drawing.prepare(compile(request).unit),svg=frame(p,0,{move:6}).svg;
 const trunks=[...svg.matchAll(/d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)" fill="none" stroke="#73483b"/g)];
 assert.equal(trunks.length,10);
 for(const [,x,,u] of trunks)assert.ok(Math.abs(x-u)<.05,'a tree leans');
});

test('the piston pin stays on its axis, the rod and crank stay rigid through a revolution',()=>{
 const p=plan('crank');
 for(let angle=0;angle<=360;angle+=5){
  const {pin:[x,z],piston:[u,v]}=crankPosition(angle);
  near(Math.hypot(x,z+.95),.72);
  near(Math.hypot(x-u,z-v),1.92);
  near(u,0);
 }
 const top=frame(p,0),bottom=frame(p,p.ms,{move:180},{pose:'inside'});
 near(top.space.piston[1]-bottom.space.piston[1],1.44);
 near(frame(p,p.ms).space.piston[1],top.space.piston[1]);
 assert.equal(bottom.space.open,1);
 assert.ok(views.pick(bottom,'scene.scene.rod'));
});

test('3D stills are portable and deterministic across camera changes',()=>{
 for(const kind of ['fault','cube','crank']){
  const p=plan(kind);
  const before=views.snapshot(frame(p,p.ms));
  for(const yaw of [-180,-90,-45,0,40,90,180,270]){
   const f=frame(p,7500,{}, {yaw,pitch:Math.abs(yaw)%90,zoom:1.2});
   const svg=views.snapshot(f);
   assert.ok(svg.startsWith('<svg'));
   assert.doesNotMatch(svg,/NaN|Infinity|undefined|data-part=|tabindex=|<script|onload=/);
   for(const [,id] of svg.matchAll(/url\(#([\w-]+)\)/g))assert.ok(svg.includes('id="'+id+'"'));
  }
  assert.equal(before,views.snapshot(frame(p,p.ms)));
 }
});

test('invalid models, camera commands, unbounded drives and markup are rejected or escaped',()=>{
 for(const mutate of [r=>r.views[0].model='remote',r=>r.views[0].drive='absent',
  r=>r.views[0].labels.pop(),r=>r.steps[1].do[0].to=101,r=>r.steps[2].do[0].pose='orbit',
  r=>r.steps[2].do[0].what='move',r=>r.views[0].url='data:bad']){
  const {request}=example('cube');mutate(request);
  assert.equal(compile(request).ok,false,JSON.stringify(request.views));
 }
 const {request}=example('fault');
 request.numbers[0].value=-1;
 assert.equal(compile(request).ok,false);
 for(const change of [d=>d.views[0].model='script',d=>d.views[0].drive='absent',
  d=>d.events[1].to=900,d=>d.events[2].pose='bad',d=>d.views[0].labels[1]=null]){
  const unit=structuredClone(plan('cube').unit);
  change(unit.drawing);assert.throws(()=>drawing.prepare(unit),/Invalid 3D/);
 }
 const safe=structuredClone(plan('cube').unit);
 safe.drawing.views[0].labels[1]='<script>alert(1)</script>'.slice(0,24);
 const snapshot=views.snapshot(frame(drawing.prepare(safe),1000));
 assert.ok(snapshot.includes('&lt;script&gt;')&&!snapshot.includes('<script>'));
});
