const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {join}=require('node:path');
const drawing=require('../Drawing/drawing.js'),views=require('../Drawing/views.js');
const map=require('../Drawing/map.js'),strokes=require('../Drawing/strokes.js'),text=require('../Drawing/text.js');
const assets=require('../Drawing/assets.js'),{inspect}=require('../Drawing/check.js');
const app=join(__dirname,'../Sketchling.app/Contents/MacOS');
const engine=process.env.SKETCHLING_ENGINE||join(app,'sketchling-engine');
function compile(request){
  const p=spawnSync(engine,['drawing'],{input:JSON.stringify({composition:'board@1',title:'Test',answer:'Fine.',...request})+'\n',encoding:'utf8'});
  const result=JSON.parse(p.stdout);
  assert.ok(result.ok,result.error);
  return result.unit;
}
const thing=(id,label=id,extra={})=>({id,label,icon:'box',note:'',side:'',...extra});
const link=(from,to,label='')=>({id:from+'_'+to,from,to,label});
const step=(say,...changes)=>({say,do:changes});
const at=(p,ms,options)=>views.render(p,drawing.stateAt(p,ms),options);
const names=['Web browser','API gateway','Session cache','Accounts database','Email queue','Audit log','Billing','Search index'];

test('the pencil follows real SVG paths, transforms and shape order',()=>{
  const near=(p,q)=>assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<.6,p+' vs '+q);
  const half='<g transform="translate(10 20) scale(2)"><path d="M0 0h10v10" stroke="#123456" fill="none"/></g>';
  near(strokes.trace(half,.5).tip,[30,20]);
  near(strokes.trace(half,.75).tip,[30,30]);
  assert.equal(strokes.trace(half,1).markup,half);
  // Compact arc flags, relative curves and a rotated shape all end where they should.
  near(strokes.path('m2 3a5 5 0 0110 0')[0].at(-1),[12,3]);
  near(strokes.path('M0 0c0 5 5 5 5 0s5-5 5 0')[0].at(-1),[10,0]);
  near(strokes.path('M0 0q5 5 10 0t10 0z')[0].at(-1),[0,0]);
  near(strokes.trace('<g transform="rotate(90 5 5)"><line x1="5" y1="5" x2="10" y2="5"/></g><line x1="0" y1="0" x2="1" y2="0"/>',.82).tip,[5,10]);
  const two='<rect x="0" y="0" width="10" height="10" fill="#e85f43"/><circle cx="5" cy="5" r="3" fill="#fff"/>';
  assert.ok(!strokes.trace(two,.3).markup.includes('<rect'));
  assert.ok(strokes.trace(two,.9).markup.includes('<rect'));
});
test('every catalog drawing can be sketched from the first line to the last',()=>{
  for(const id of assets.ids){
    const {body,viewBox:[x,y,w,h]}=assets.specFor({asset:id,version:1});
    for(const p of [.02,.4,.98]){
      const {markup,tip}=strokes.trace(body,p);
      assert.ok(tip&&tip.every(Number.isFinite),id);
      assert.ok(tip[0]>x-w*.3&&tip[0]<x+w*1.3&&tip[1]>y-h*.3&&tip[1]<y+h*1.3,id+' pencil left the drawing '+tip);
      assert.doesNotMatch(markup,/NaN|undefined/,id);
    }
  }
});
test('arrows and labels stay clear of every card in all layouts and sizes',()=>{
  const chain=n=>Array.from({length:n-1},(_,i)=>[i,i+1]);
  for(const layout of ['row','cycle','stack','hub','sides'])for(let n=2;n<=8;n++){
    const pairs=layout==='hub'?Array.from({length:n-1},(_,i)=>[0,i+1]):chain(n);
    if(layout==='row'&&n>2)pairs.push([0,2]);
    if(layout==='cycle'&&n>2)pairs.push([n-1,0]);
    if(layout==='row'&&n===4)pairs.push([3,0]);
    if(layout==='sides')pairs.splice(0,pairs.length,...Array.from({length:n>>1},(_,i)=>[2*i,2*i+1]));
    const unit=compile({layout,things:names.slice(0,n).map((s,i)=>thing('t'+i,s,{side:layout==='sides'?i%2?'After':'Before':''})),
      links:pairs.map(([a,b],i)=>link('t'+a,'t'+b,i%2?'asks':'sends a reply')),steps:[step('Look here.',{op:'focus',what:'t0',on:'Look'})]});
    const plan=drawing.prepare(unit),g=map.layout(plan.views.map,plan);
    assert.deepEqual(g.issues,[],layout+' '+n);
    const cards=Object.values(g.at);
    for(const [i,a] of cards.entries()){
      assert.ok(a.cx-a.w/2>=0&&a.cx+a.w/2<=640&&a.cy-a.h/2>=0&&a.cy+a.h/2<=g.h,layout+' '+n+' leaves the frame');
      for(const b of cards.slice(0,i))assert.ok(Math.abs(a.cx-b.cx)>=(a.w+b.w)/2||Math.abs(a.cy-b.cy)>=(a.h+b.h)/2,layout+' '+n+' cards overlap');
    }
    assert.equal(Object.keys(g.routes).length,pairs.length);
    // The phone version keeps every card and arrow, inside a narrower frame.
    const small=map.layout(plan.views.map,plan,true);
    assert.equal(Object.keys(small.routes).length,pairs.length);
    for(const a of Object.values(small.at))assert.ok(a.cx-a.w/2>=0&&a.cx+a.w/2<=small.W);
    for(const r of Object.values(g.routes))for(const [x,y] of r.line)assert.ok(x>=0&&x<=640&&y>=0&&y<=g.h,layout+' '+n+' arrow leaves the frame');
  }
});
test('names wrap instead of being cut, and later notes never move a card',()=>{
  const unit=compile({things:[thing('a','Customer relationship database'),thing('b','Authentication service'),thing('c','Mail'),thing('d','Accounts')],
    links:[link('a','b','checks')],steps:[step('Start here.',{op:'focus',what:'a',on:'Start'}),
      step('Now it stores a much longer note.',{op:'note',what:'c',text:'Queued until the server confirms delivery',on:'note'})]});
  const plan=drawing.prepare(unit),box=ms=>/<rect x="[\d.]+" y="[\d.]+" width="130" height="[\d.]+"/g[Symbol.match](at(plan,ms).svg).slice(0,4);
  assert.deepEqual(box(0),box(plan.ms));
  assert.doesNotMatch(at(plan,plan.ms).svg,/…/);
  assert.ok(text.fit('Observability',40,{lines:1}).cut);
});
test('Inky draws cards, arrows and illustrated objects with one pencil',()=>{
  const unit=compile({things:[thing('a','Browser'),thing('b','Server')],links:[link('a','b','asks')],
    steps:[step('Draw the server now.',{op:'draw',what:'b',on:'Draw the server'}),step('Then connect them both.',{op:'draw',what:'a_b',on:'connect them'})]});
  const p=drawing.prepare(unit);
  assert.deepEqual(inspect(unit),[]);
  const [card,arrow]=p.events.map(e=>p.times[e.id]),mid=t=>at(p,(t.start+t.stop)/2);
  assert.equal(at(p,0).parts.has('map.b.thing'),false);
  assert.equal(mid(card).state.board.pen,'b');
  // The mark under the pencil is an outline, sketched at the width it will keep.
  const outlines=svg=>(svg.match(/<path d="M[^"]*" fill="none" stroke="#[\da-f]+" stroke-width="[\d.]+"(?: vector-effect="non-scaling-stroke")? stroke-linecap="round" stroke-linejoin="round"\/>/gi)||[]).length;
  const done=at(p,p.ms).svg;
  assert.equal(outlines(mid(card).svg),1);
  assert.equal(mid(card).parts.has('map.a_b.link'),false);
  const shaft=svg=>/<path d="M(\d+) (\d+)L([\d.]+) \2" fill="none"/.exec(svg).slice(1).map(Number);
  const [from,,half]=shaft(mid(arrow).svg),[start,,end]=shaft(done);
  assert.ok(from===start&&half>start+20&&half<end-20,'arrow is not half drawn: '+[from,half,end]);
  assert.ok(!mid(arrow).svg.includes('>asks<')&&at(p,p.ms).svg.includes('>asks<'));
  assert.equal(at(p,p.ms).state.board.pen,null);
  assert.doesNotMatch(views.render(p,drawing.stateAt(p,(card.start+card.stop)/2,{},true)).svg,/non-scaling-stroke/);
  assert.doesNotMatch(done,/non-scaling-stroke/);
  const room=structuredClone(require('../Drawing/examples/objects.json').request);
  const first=room.steps.flatMap(s=>s.do).find(d=>d.op==='show'&&d.what==='pet');
  first.op='draw';
  const q=drawing.prepare(compile(room)),e=q.events.find(x=>x.op==='draw'),t=q.times[e.id];
  assert.equal(outlines(at(q,(t.start+t.stop)/2).svg),outlines(at(q,t.stop+1).svg)+1);
  assert.ok(at(q,t.stop+1).parts.has('room.pet.object'));
});
test('a map that is built up never shows the end before the middle',()=>{
  const cards=names.slice(0,4).map((s,i)=>thing('t'+i,s)),links=[link('t0','t1'),link('t1','t2'),link('t2','t3')];
  const p=drawing.prepare(compile({things:cards,links,steps:[step('Start at the browser.',{op:'show',what:'t0',on:'browser'}),step('Then the cache.',{op:'show',what:'t2',on:'cache'}),step('Last comes the database.',{op:'focus',what:'t3',on:'database'})]}));
  const seen=i=>cards.map(c=>+at(p,p.stepTimes[i].end-1).parts.has('map.'+c.id+'.thing')).join('');
  // The gateway has no cue at all, so it stays visible. The database waits for its step.
  assert.deepEqual([seen(0),seen(1),seen(2)],['1100','1110','1111']);
  const still=drawing.prepare(compile({things:cards,links,steps:[step('Look at the database.',{op:'focus',what:'t3',on:'database'})]}));
  assert.equal(at(still,0).parts.has('map.t3.thing'),true);
});
test('the check names what a learner could not follow',()=>{
  const says=(request,pattern)=>{
    const notes=inspect(compile(request));
    assert.ok(notes.some(n=>pattern.test(n)),pattern+' not in '+JSON.stringify(notes));
  };
  const two={things:[thing('a','Browser'),thing('b','Server')],links:[]};
  says({...two,steps:[step('Here is the browser.',{op:'show',what:'a',on:'browser'}),step('The server answers.',{op:'focus',what:'b',on:'server'}),step('Here is the server.',{op:'show',what:'b',on:'server'})]},/step 2: "focus" points at b/);
  const rate={id:'rate',label:'Rate',unit:'%',is:'example',value:5};
  says({...two,numbers:[rate],steps:[step('The rate climbs.',{op:'set',what:'rate',to:9,on:'climbs'})]},/changes rate, but nothing on the board moves/);
  const room=structuredClone(require('../Drawing/examples/objects.json').request);
  room.steps=[step('Find the cat here.',{op:'draw',what:'pet',on:'cat'}),step('Take the table away.',{op:'remove',what:'desk',on:'table'}),step('Now the cat again.',{op:'show',what:'pet',on:'cat'})];
  says(room,/step 3: pet is still not visible after "show"/);
  // Showing the scene and drawing its objects in the same sentence is fine.
  const built=structuredClone(room);
  built.steps=[step('In this room the table hides a cat.',{op:'show',what:'room',on:'room'},{op:'draw',what:'desk',on:'table'},{op:'draw',what:'pet',on:'cat'})];
  assert.deepEqual(inspect(compile(built)),[]);
  // Drawing the cat brings the table it lies under.
  const p=drawing.prepare(compile(room));
  assert.ok(at(p,p.times[p.events[0].id].stop).parts.has('room.desk.object'));
  const lever=structuredClone(require('../Drawing/examples/lever.json').request);
  lever.views[0].parts[4].x=260;
  says(lever,/gap between pin and support/);
  says({things:[thing('a'),thing('b'),thing('c')],links:[link('a','b'),{...link('b','a'),id:'back'}],steps:[step('Look.',{op:'focus',what:'a',on:'Look'})]},/c has no arrow to or from it/);
  const quiet={...two,numbers:[rate]};
  says({...quiet,steps:[step('Here is the browser.',{op:'show',what:'a',on:'browser'}),step('Mind the rate.',{op:'focus',what:'rate',on:'rate'})]},/step 2 only points at rate/);
  assert.deepEqual(inspect(compile({...quiet,steps:[step('The browser knows the rate.',{op:'show',what:'a',on:'browser'},{op:'focus',what:'rate',on:'rate'})]})),[]);
  says({things:names.slice(0,8).map((s,i)=>thing('t'+i,s)),links:[[0,7],[1,6],[2,5],[0,5],[0,6],[1,4],[2,7],[3,5],[3,6],[1,7],[2,4],[1,5]].map(([a,b])=>link('t'+a,'t'+b,'a long connection label')),
    steps:[step('Look.',{op:'focus',what:'t0',on:'Look'})]},/covers something else|crosses another card/);
});
test('an arm that comes off its support while it turns is reported',()=>{
  const machine=parts=>{
    const unit=compile({title:'Arm',numbers:[{id:'go',label:'Go',unit:'°',is:'example',value:0}],
      views:[{kind:'assembly',id:'m',drive:'go',parts:parts.map(([id,shape,joint,parent,x,y,w,h,travel])=>({id,label:id,shape,color:'blue',joint,parent,x,y,w,h,travel}))}],
      steps:[step('The arm turns.',{op:'set',what:'go',to:110,on:'turns'})]});
    return unit;
  };
  const motor=['motor','block','fixed','',0,0,30,30,0],arm=(joint,y=-55)=>['arm','bar',joint,'motor',0,y,10,110,110];
  // The engine hinges this arm. The check would also have seen it come off.
  const fixed=machine([motor,arm('rotate')]);
  assert.equal(fixed.drawing.views[0].parts[1].joint,'hingeBottomSwingRight');
  assert.deepEqual(inspect(fixed),[]);
  const loose=structuredClone(fixed);
  loose.drawing.views[0].parts[1].joint='rotate';
  assert.match(inspect(loose).join(),/arm turns around its own middle and comes off motor/);
  // Held at the middle, resting on an edge, or a wheel under a cart.
  assert.deepEqual(inspect(machine([motor,arm('rotate',0)])),[]);
  assert.deepEqual(inspect(machine([['stand','triangle','fixed','',0,0,40,40,0],['arm','bar','rotate','stand',0,-25,160,10,20]])),[]);
  assert.deepEqual(inspect(machine([['cart','block','fixed','',0,0,160,30,0],['wheel','wheel','rotate','cart',-50,25,36,36,360]])),[]);
});
test('money keeps its cents and two gears can share a shaft',()=>{
  const pay=value=>{
    const u=compile({title:'Pay',numbers:[{id:'pay',label:'Pay',unit:'€',is:'example',value},{id:'net',label:'Net',unit:'€',is:'calculated',formula:'pay*0.78*0.93-35'}],
      views:[{kind:'formula',id:'f',number:'net'}],steps:[step('This is the net pay.',{op:'focus',what:'f',on:'net'})]}),p=drawing.prepare(u);
    return at(p,p.ms).svg;
  };
  assert.match(pay(3500),/2,503\.9 €/);
  assert.match(pay(3501),/2,505 €/);
  const g=(id,joint,parent,x,w,travel)=>({id,label:id,shape:'gear',color:'blue',joint,parent,x,y:0,w,h:w,travel});
  const u=compile({title:'Gears',numbers:[{id:'go',label:'Go',unit:'°',is:'example',value:0}],
    views:[{kind:'assembly',id:'m',drive:'go',parts:[g('big','rotate','',0,30,90),g('small','fixed','big',0,12,0),g('out','mesh','small',0,24,0)]}],
    steps:[step('The gears turn.',{op:'set',what:'go',to:90,on:'turn'})]});
  assert.deepEqual(inspect(u),[]);
  const {solve}=require('../Drawing/assembly.js'),end=solve(u.drawing.views[0],1);
  assert.deepEqual(['big','small','out'].map(id=>end.get(id).turn),[90,90,-45]);
});
test('a part that slides off whatever holds it is reported',()=>{
  const tape=(x,w,travel,extra=[])=>inspect(compile({title:'Tape',numbers:[{id:'go',label:'Go',unit:'cm',is:'example',value:0}],
    views:[{kind:'assembly',id:'m',drive:'go',parts:[['case','block','fixed','',0,0,60,60,0],['blade','bar','slideX','case',x,0,w,10,travel],...extra]
      .map(([id,shape,joint,parent,x,y,w,h,travel])=>({id,label:id,shape,color:'blue',joint,parent,x,y,w,h,travel}))}],
    steps:[step('Pull the blade.',{op:'set',what:'go',to:90,on:'Pull'})]})).join();
  assert.match(tape(70,100,110),/blade slides right off case, and then nothing holds it/);
  // Still partly inside, or carried on by a rail.
  assert.equal(tape(30,200,60),'');
  assert.equal(tape(70,100,110,[['rail','block','fixed','case',150,14,300,20,0]]),'');
});
test('half a note is never drawn',()=>{
  const note='Extraordinarily long words, unquestionably incomprehensible here, and then '.repeat(3).trim(),cards=names.slice(0,6).map((s,i)=>thing('t'+i,s));
  const unit=compile({things:cards,links:cards.slice(1).map((c,i)=>link('t'+i,c.id)),steps:[step('Look at the first.',{op:'focus',what:'t0',on:'first'})]});
  unit.drawing.subject.find(n=>n.id==='t0').note=note;
  assert.match(inspect(unit).join(),/the note under t0 is cut off/);
  const plan=drawing.prepare(unit),{svg}=at(plan,plan.ms);
  assert.doesNotMatch(svg.replace(/<title>.*?<\/title>/g,''),/>[^<]*Extraordinarily/);
});
test('all bundled examples pass the check with their recorded timing',()=>{
  const {readdirSync}=require('node:fs'),folder=join(__dirname,'../Drawing/examples');
  for(const file of readdirSync(folder).filter(f=>f.endsWith('.json'))){
    const {request,track}=require(join(folder,file));
    if(request.composition==='board@1')assert.deepEqual(inspect(compile(request),track),[],file);
  }
});
test('the Mac app reaches the same verdict without a window',()=>{
  const verdict=unit=>JSON.parse(spawnSync(join(app,'Sketchling'),['--check-drawing'],{input:JSON.stringify(unit),encoding:'utf8',timeout:20000}).stdout);
  const lever=structuredClone(require('../Drawing/examples/lever.json').request);
  assert.deepEqual(verdict(compile(lever)),[]);
  lever.views[0].parts[4].x=260;
  const bad=compile(lever);
  assert.deepEqual(verdict(bad),inspect(bad));
  assert.ok(verdict(bad).length);
});

test('the desktop app checks one drawing after the other without waiting',async t=>{
  const page=join(__dirname,'../Desktop/app/ui/drawing-check.js');
  if(!require('node:fs').existsSync(page))return t.skip('Desktop/app is not built');
  const look=require('../Desktop/host/check.js'),began=Date.now();
  const unit=compile({things:[thing('a'),thing('b')],links:[link('a','b')],steps:[step('Look here.',{on:'here',op:'send',what:'a_b'})]});
  const all=await Promise.all([unit,{},unit].map(look));
  assert.ok(all[1][0].startsWith('the drawing cannot be opened'));
  assert.deepEqual(all[0],all[2]);
  assert.ok(Date.now()-began<5000,'a check got no answer');
});
