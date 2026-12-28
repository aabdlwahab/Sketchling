const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {join}=require('node:path');
const drawing=require('../Drawing/drawing.js');
const views=require('../Drawing/views.js');
const effects=require('../Drawing/effects.js');
const engine=process.env.SKETCHLING_ENGINE||join(__dirname,'../Sketchling.app/Contents/MacOS/sketchling-engine');

function compile(request){
  const run=spawnSync(engine,['drawing'],{input:JSON.stringify(request)+'\n',encoding:'utf8'});
  if(run.error)throw run.error;
  assert.equal(run.status,0,run.stderr);
  const reply=JSON.parse(run.stdout);
  assert.ok(reply.ok,reply.error);
  return reply.unit;
}
function sample(name){
  const item=require('../Drawing/examples/'+name+'.json');
  return drawing.prepare(compile(item.request),item.track);
}

test('area, equation, plot, table and tiles share one reversible playhead',()=>{
  const p=sample('area');
  assert.deepEqual(p.times.grow,{start:5986,stop:6824});
  const frames=[0,5985,5986,6405,6824,7801,7802,p.ms].map(ms=>drawing.stateAt(p,ms));
  assert.deepEqual(frames.map(x=>[x.values.s,x.values.A,x.visible['board.tiles']]),[
    [2,4,0],[2,4,0],[2,4,0],[3,9,0],[4,16,0],[4,16,0],[4,16,2],[4,16,2]]);
  for(const i of [7,2,3,0,6,5,1,4,2]){
    const x=drawing.stateAt(p,frames[i].ms);
    assert.deepEqual(x,frames[i]);
    assert.ok(Object.isFrozen(x.values));
  }
  const frame=views.render(p,frames[3]);
  for (const id of ['board.A.area','formula.A.area','curve.A.point']){
    const part=views.pick(frame,id);
    assert.equal(part.value,9);
    assert.equal(part.unit,'m²');
    assert.equal(part.mediaMs,6405);
    assert.equal(part.cueId,'grow');
  }
  assert.equal(views.pick(frame,'values.s.sample-3').value,3);
  assert.equal(views.pick(frame,'board.base.tile-1'),null);
  const final=views.render(p,frames[7]);
  assert.equal(views.pick(final,'board.base.tile-4').value,4);
  assert.match(views.snapshot(final),/16 m²/);
  assert.doesNotMatch(views.snapshot(final),/data-part|tabindex|role="button"|<script|NaN/);
  assert.equal(drawing.stateAt(p,6405,{},true).values.A,16);
});

test('exploration never writes through to the lesson or manufactures fractional tiles',()=>{
  const p=sample('area');
  const before=drawing.stateAt(p,8100);
  assert.equal(drawing.stateAt(p,8100,{s:3}).values.A,9);
  assert.equal(drawing.stateAt(p,8100,{s:3}).visible['board.tiles'],0);
  assert.deepEqual(drawing.stateAt(p,8100),before);
  for(const change of [{s:0},{s:Infinity},{s:5},{base:5},{A:7}])
    assert.throws(()=>drawing.stateAt(p,8000,change),/Invalid exploration/);
});

test('a still needs neither marks nor a player',()=>{
  for(const view of ['square','equation','plot','table']){
    const unit=compile({composition:'square-copies@1',side:{unit:'ft',value:2.25},scale:4,show:[view],cues:[]});
    const p=drawing.prepare(unit);
    assert.equal(p.events.length,0);
    const svg=views.snapshot(views.render(p,drawing.stateAt(p,0)));
    assert.ok(svg.includes('ft')&&!svg.includes('NaN'));
  }
});

test('sign-out is instantaneous, preserves the cookie and invalidates the lookup',()=>{
  const p=sample('session');
  const initial=drawing.stateAt(p,4713),after=drawing.stateAt(p,4714);
  assert.equal(initial.values.lookup,true);
  assert.deepEqual(initial.values.cookie,after.values.cookie);
  assert.equal(after.values.record.present,false);
  assert.equal(after.values.lookup,false);
  assert.equal(after.visible.trace,undefined);
  const sent=views.render(p,drawing.stateAt(p,6899));
  assert.equal(views.pick(sent,'route.lookup.result').value,401);
  assert.equal(views.pick(sent,'route.cookie.id').value,'S42');
  assert.equal(drawing.stateAt(p,4713).values.record.present,true);
});

test('percentages, search and actual observation are separate cues',()=>{
  const p=sample('hiding');
  assert.equal(drawing.stateAt(p,3222).visible['room.sofa'],undefined);
  assert.equal(drawing.stateAt(p,3223).visible['room.sofa'],true);
  assert.equal(drawing.stateAt(p,6056).visible['room.table'],true);
  assert.ok(drawing.stateAt(p,11044).visible.inspect<1);
  assert.equal(drawing.stateAt(p,11045).visible.outcome,'table');
  const altered=compile({composition:'hiding-places@1',sofaPercent:75,observed:'table'});
  const state=drawing.stateAt(drawing.prepare(altered),10000);
  assert.equal(state.values.table,25);
  assert.equal(state.visible.outcome,'table');
});

test('a source answer retains exact evidence and no SVG',()=>{
  const p=sample('answer'),frame=views.render(p,drawing.stateAt(p,0));
  assert.equal(views.snapshot(frame),null);
  assert.equal(frame.parts.size,0);
  assert.ok(p.unit.source.text.includes(p.unit.source.quote));
});

test('retiming shifts sound and movement together, ambiguous marks are rejected',()=>{
  const p=sample('area'),track=structuredClone(require('../Drawing/examples/area.json').track);
  track.ms+=750;
  track.words=track.words.map(([t,w])=>[t+750,w]);
  const shifted=drawing.prepare(p.unit,track);
  const {cues,issues}=effects.compile(p.unit.drawing.effects,shifted.times,{tap:{},pencil:{loopable:true}});
  assert.deepEqual(issues,[]);
  assert.deepEqual(cues.map(x=>[x.start,x.stop]),[[6736,7574],[8552,null]]);
  assert.equal(drawing.stateAt(shifted,7155).values.A,9);
  track.bindings.grow[1]='four';
  assert.throws(()=>drawing.prepare(p.unit,track),/ambiguous/);
  track.bindings.grow[1]='missing';
  assert.throws(()=>drawing.prepare(p.unit,track),/Missing/);
});

test('unsupported saved views, operations and references fail preflight',()=>{
  for(const change of [
    d=>d.views[2].kind='untrusted',d=>d.events[1].target='board.other',
    d=>d.views[1].ref='unknown',d=>d.views[2].x='A',
    d=>d.subject[2].expr[0]='eval',d=>d.events[0].to=30000
  ]){
    const unit=structuredClone(sample('area').unit);change(unit.drawing);
    assert.throws(()=>drawing.prepare(unit));
  }
});

test('the command rejects an oversized line and still handles the next request',()=>{
  const line=JSON.stringify(require('../Drawing/examples/answer.json').request);
  const run=spawnSync(engine,['drawing'],{input:'x'.repeat(90000)+'\n'+line+'\n',encoding:'utf8'});
  const replies=run.stdout.trim().split('\n').map(JSON.parse);
  assert.match(replies[0].error,/64 KiB/);
  assert.equal(replies[1].ok,true);
});

function compileBoard(context,board,lenient=false){
  const run=spawnSync(engine,['board'],{
    input:JSON.stringify(context)+'\n'+JSON.stringify({board,lenient})+'\n',
    encoding:'utf8'
  });
  if(run.error)throw run.error;
  assert.equal(run.status,0,run.stderr);
  const reply=JSON.parse(run.stdout.trim());
  assert.equal(reply.ok,true,JSON.stringify(reply.problems));
  return reply.unit;
}

test('board@1 math lesson compiles, interpolates, explores, aligns with speech and binds effects',()=>{
  const doc='Start with 1000 EGP at 20% annual compound interest for 3 years to reach 1728 EGP.';
  const unit=compileBoard({pages:[doc],depth:'quick'},{
    title:'Compound interest',
    answer:'1000 EGP at 20% for 3 years grows to 1728 EGP.',
    numbers:[
      {id:'deposit',label:'Deposit',is:'document',value:1000,unit:'EGP'},
      {id:'rate',label:'Rate',is:'document',value:20,unit:'%'},
      {id:'years',label:'Years',is:'document',value:1,unit:'yr'},
      {id:'balance',label:'Balance',is:'calculated',formula:'deposit * (1 + rate / 100) ^ years',unit:'EGP'}
    ],
    things:[],links:[],
    views:[
      {id:'eq',kind:'formula',number:'balance'},
      {id:'growth',kind:'plot',x:'years',y:'balance'},
      {id:'bars',kind:'bars',numbers:['deposit','balance']}
    ],
    steps:[
      {say:'We start with 1000 EGP and grow it over 3 years.',do:[
        {on:'start',op:'show',what:'eq'},
        {on:'1000',op:'show',what:'bars'},
        {on:'3',op:'set',what:'years',to:3}
      ]},
      {say:'The curve shows how compound growth accelerates to 1728 EGP.',do:[
        {on:'curve',op:'show',what:'growth'},
        {on:'1728',op:'focus',what:'balance'}
      ]}
    ],
    next:['What if the rate is 10%?']
  });
  assert.equal(unit.drawing.composition,'board@1');
  // Synthetic timeline works without recorded audio
  const silent=drawing.prepare(unit);
  assert.equal(silent.isBoard,true);
  assert.equal(silent.stepTimes.length,2);
  const startState=drawing.stateAt(silent,0);
  assert.equal(startState.values.years,1);
  assert.equal(Math.round(startState.values.balance),1200);
  const endState=drawing.stateAt(silent,silent.ms);
  assert.equal(endState.values.years,3);
  assert.equal(Math.round(endState.values.balance),1728);
  assert.equal(endState.board.focus,'balance');
  // Reversible seek
  assert.deepEqual(drawing.stateAt(silent,0),startState);
  // Multi-input exploration never mutates lesson state
  const explored=drawing.stateAt(silent,silent.ms,{deposit:2000,years:2});
  assert.equal(Math.round(explored.values.balance),2880);
  assert.equal(Math.round(drawing.stateAt(silent,silent.ms).values.balance),1728);
  // Render SVG with all 3 views and check selectable parts + clean snapshot
  const frame=views.render(silent,endState);
  assert.ok(frame.svg&&frame.svg.startsWith('<svg '));
  assert.ok(frame.parts.size>=4);
  const snap=views.snapshot(frame);
  assert.match(snap,/1,?728/);
  assert.doesNotMatch(snap,/data-part|tabindex|role="button"|<script|NaN/);
  // Word-timed recording retimes cues and binds SketchlingEffects cleanly
  const allWords=unit.script.flatMap(s=>s.say.trim().split(/\s+/));
  const track={ms:allWords.length*400+500,words:allWords.map((w,i)=>[i*400+100,w])};
  const timed=drawing.prepare(unit,track);
  const {cues,issues}=effects.compile(unit.drawing.effects,timed.times,{dial:{},pop:{}});
  assert.deepEqual(issues,[]);
  assert.deepEqual(cues.map(c=>c.sound),['dial','pop']);
});

test('board@1 process lesson renders map, traveling packet, remove, table, and source quote',()=>{
  const doc='When a user signs in, the server creates a session record and sends a cookie to the browser. Signing out deletes the session record so the server returns 401.';
  const unit=compileBoard({pages:[doc],depth:'quick'},{
    title:'Session sign-out',
    answer:'Signing out deletes the server session record, so the cookie gets 401.',
    numbers:[],
    layout:'row',
    things:[
      {id:'browser',label:'Browser',icon:'browser'},
      {id:'server',label:'Server',icon:'server'},
      {id:'store',label:'Session store',icon:'database'}
    ],
    links:[
      {id:'req',from:'browser',to:'server',label:'cookie'},
      {id:'lookup',from:'server',to:'store',label:'lookup'}
    ],
    views:[
      {id:'tbl',kind:'table',head:['Step','Result'],rows:[['Sign in','Cookie issued'],['Sign out','401']]},
      {id:'src',kind:'quote',page:1,quote:'Signing out deletes the session record so the server returns 401.'}
    ],
    steps:[
      {say:'First the browser sends the cookie to the server.',do:[
        {on:'browser',op:'show',what:'browser'},
        {on:'server',op:'show',what:'server'},
        {on:'server',op:'show',what:'store'},
        {on:'sends',op:'send',what:'req',text:'cookie'}
      ]},
      {say:'Signing out deletes the session store record and returns 401.',do:[
        {on:'deletes',op:'remove',what:'store'},
        {on:'returns',op:'send',what:'req',text:'401',back:true},
        {on:'401',op:'show',what:'tbl'},
        {on:'401',op:'mark',what:'tbl.2',as:'bad'},
        {on:'401',op:'show',what:'src'},
        {on:'401',op:'underline',what:'src',text:'deletes the session record'}
      ]}
    ],
    next:['Does the cookie vanish from the browser?']
  });
  const plan=drawing.prepare(unit);
  const sendEvent=plan.events.find(e=>e.op==='send');
  assert.ok(sendEvent);
  const midMs=(plan.times[sendEvent.id].start+plan.times[sendEvent.id].stop)/2;
  const midState=drawing.stateAt(plan,midMs);
  assert.equal(midState.board.sends.length,1);
  assert.ok(midState.board.sends[0].progress>0&&midState.board.sends[0].progress<1);
  const midFrame=views.render(plan,midState);
  assert.match(views.snapshot(midFrame),/cookie/);
  // The message is above the names of all links, also of those drawn later.
  for(const camera of [undefined,{id:'map',flat:true}]){
    const drawn=views.snapshot(views.render(plan,midState,{camera}));
    assert.ok(drawn.includes('>lookup<')&&drawn.lastIndexOf('>cookie<')>drawn.lastIndexOf('>lookup<'));
  }
  const endState=drawing.stateAt(plan,plan.ms);
  assert.equal(endState.board.removed.store,true);
  assert.equal(endState.board.marks['tbl.2'],'bad');
  assert.deepEqual(endState.board.underlines.src,[2,5]);
  const endFrame=views.render(plan,endState);
  const snap=views.snapshot(endFrame);
  assert.match(snap,/401/);
  assert.doesNotMatch(snap,/data-part|<script|NaN/);
  assert.ok(views.pick(endFrame,'map.server.thing'));
});

test('board@1 words-only follow-up compiles without a drawing',()=>{
  const unit=compileBoard({pages:['The cookie stays in the browser until it expires.'],depth:'follow-up'},{
    title:'Cookie stays in browser',
    answer:'Yes — the cookie stays in the browser, but the server rejects it.',
    numbers:[],things:[],links:[],views:[],steps:[],next:['How long does it last?']
  });
  assert.equal(unit.drawing,undefined);
  assert.deepEqual(unit.next,['How long does it last?']);
  const plan=drawing.prepare(unit);
  const frame=views.render(plan,drawing.stateAt(plan,0));
  assert.equal(views.snapshot(frame),null);
  assert.equal(frame.parts.size,0);
});


test('picture reveals keep the furniture fixed and preserve which cat was selected',()=>{
  const p=sample('objects');
  const at=ms=>views.render(p,drawing.stateAt(p,ms));
  const before=at(7706),after=at(7707);
  assert.equal(views.pick(before,'room.pet.object'),null);
  const pet=views.pick(after,'room.pet.object');
  assert.equal(pet.entityId,'pet');
  assert.equal(pet.assetId,'cat.curled');
  assert.equal(pet.assetVersion,1);
  assert.equal(pet.anchor,'desk.under');
  assert.equal(pet.mediaMs,7707);
  assert.equal(at(9369).state.board.focus,'pet');
  const desk=f=>f.svg.match(/<use href="#sk-asset-table"[^>]+>/)[0];
  assert.equal(desk(at(0)),desk(after));
  assert.equal(at(7706).svg,before.svg);
  assert.doesNotMatch(views.snapshot(after),/data-part|tabindex|<script|NaN/);
});

test('instances share one symbol and follow their parent through removal and replay',()=>{
  const r=structuredClone(require('../Drawing/examples/objects.json').request);
  r.views[0].items[1].asset='cat.curled';
  r.steps.push({say:'Remove the table.',do:[{op:'remove',what:'desk',on:'Remove'}]},
    {say:'Return the table.',do:[{op:'show',what:'desk',on:'Return'}]});
  const p=drawing.prepare(compile(r));
  const at=i=>views.render(p,drawing.stateAt(p,p.stepTimes[i].start));
  assert.ok(at(0).parts.has('room.desk.object'));
  assert.equal(at(4).parts.size,2);
  const end=at(5);
  assert.equal(end.parts.size,5);
  assert.equal(end.svg.match(/<symbol id="sk-asset-cat-curled"/g).length,1);
  assert.equal(end.svg.match(/<use href="#sk-asset-cat-curled"/g).length,2);
  assert.ok(end.parts.has('room.reading.object')&&end.parts.has('room.pet.object'));
  assert.equal(at(4).parts.size,2);
});

test('a nested load stays within the clearance under its table',()=>{
  const r=structuredClone(require('../Drawing/examples/objects.json').request);
  const items=r.views[0].items;
  items[4].asset='crate';
  items.push({id:'load',asset:'plant',at:'pet.top',label:'Load'});
  const p=drawing.prepare(compile(r));
  const boxes=require('../Drawing/assets.js').layout(p.views.room);
  const [table,crate,plant]=[boxes[2],boxes[4],boxes[5]];
  const scale=table.width/90;
  assert.ok(plant.y>=table.y+table.height-32*scale-1e-6);
  assert.ok(Math.abs(crate.y+crate.height-table.y-table.height)<1e-6);
  assert.ok(Math.abs(plant.y+plant.height-crate.y-10*crate.height/92)<1e-6);
});

test('jointed motion follows the recording, exploration and reduced motion',()=>{
  const legacy=require('./fixtures/legacy-pump.json');
  const p=drawing.prepare(compile(legacy.request),legacy.track);
  assert.deepEqual(p.nodes.travel.range,[0,100]);
  const at=(ms,overrides,reduced)=>views.render(p,drawing.stateAt(p,ms,overrides,reduced));
  const mid=at(3210);
  assert.match(mid.svg,/translate\(0 27\)/);
  assert.match(at(3210,{},true).svg,/translate\(0 54\)/);
  assert.match(at(0,{travel:100}).svg,/translate\(0 54\)/);
  assert.match(at(p.ms).svg,/translate\(0 0\)/);
  assert.equal(at(3210).svg,mid.svg);
  const part=views.pick(mid,'machine.tool.object');
  assert.equal(part.value,50);
  assert.equal(part.unit,'%');
  assert.equal(part.drive,'travel');
  assert.equal(part.assetId,'pump');
  assert.throws(()=>at(0,{travel:101}),/Invalid exploration/);
});

test('saved pictures cannot inject new assets, attributes, slots or drivers',()=>{
  for(const patch of [{asset:'<script>'},{asset:'unknown'},{version:2},{at:'desk.top'},
    {at:'desk.fake'},{at:'desk.under.more'},{id:'fern'},{drive:'desk'}]){
    const unit=structuredClone(sample('objects').unit);
    Object.assign(unit.drawing.views[0].items[4],patch);
    assert.throws(()=>drawing.prepare(unit),/picture/i);
  }
});

test('arrows that skip cards stay on the page of a narrow column',()=>{
  const map=require('../Drawing/map.js');
  const names=['moon','earth','near','far'];
  const nodes=Object.fromEntries(names.map(id=>[id,{id,label:id[0].toUpperCase()+id.slice(1)+' side',icon:'drop'}]));
  const link=(id,from,to,label)=>nodes[id]={id,from,to,label};
  link('a','moon','earth','medium pull');link('b','moon','near','strong pull');link('c','moon','far','weak pull');link('d','far','moon','goes back');
  for(const [links,compact] of [[['a','b','c'],true],[['a','b','c','d'],true],[['a','b','c','d'],false],[['a'],true]]){
    const g=map.layout({things:names,links,layout:'stack'},{nodes,events:[]},compact);
    for(const id of links){
      const {line,name}=g.routes[id];
      for(const [x] of line)assert.ok(x>=0&&x<=g.W,`${id} leaves the page at ${x} of ${g.W}`);
      assert.ok(name.cx-name.w/2>=0&&name.cx+name.w/2<=g.W,`the label of ${id} leaves the page`);
    }
    for(const {cx,w} of Object.values(g.at))assert.ok(cx-w/2>=0&&cx+w/2<=g.W);
    if(links.length===1)assert.equal(g.at.moon.cx,g.W/2);
  }
});
