// Run the shipped teachers on the same small, invented documents. Each case has a
// factual test, so a pretty but wrong drawing fails. Only runs with --live.
//   node Tests/evaluate-boards.cjs --live [codex|qwen] [case…]
//   SKETCHLING_EVAL_DIR=folder keeps every lesson. SKETCHLING_EVAL_RUNS=3 repeats.
//   SKETCHLING_EVAL_APP=/path/Sketchling.app tests another copy of the app.
//   node Tests/evaluation-report.cjs folder report.html draws the comparison.
const {execFile}=require('node:child_process');
const {join}=require('node:path');
const {mkdirSync,writeFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const drawing=require('../Drawing/drawing.js'),views=require('../Drawing/views.js');
const assembly=require('../Drawing/assembly.js'),{inspect}=require('../Drawing/check.js');
const app=join(process.env.SKETCHLING_EVAL_APP||join(__dirname,'../Sketchling.app'),'Contents/MacOS/Sketchling');
// One end of an arm stays on its hinge while the other swings. Ends are left and
// right for a level arm, top and bottom for an upright one.
function swings(machine,angle,{upright,fixed,up}={}){
  const ends=(p,t)=>{
    const s=assembly.solve(machine,t).get(p.id),a=s.angle*Math.PI/180,[x,y]=p.w>p.h?[p.w/2,0]:[0,p.h/2];
    return [-1,1].map(k=>[s.x+k*(x*Math.cos(a)-y*Math.sin(a)),s.y+k*(x*Math.sin(a)+y*Math.cos(a))]);
  };
  const turn=p=>Math.abs(assembly.solve(machine,1).get(p.id).turn-assembly.solve(machine,0).get(p.id).turn);
  const arm=machine.parts.find(p=>['bar','line','block'].includes(p.shape)&&Math.abs(turn(p)-angle)<1);
  assert.ok(arm,`no arm turns ${angle} degrees`);
  if(upright!==undefined)assert.equal(arm.h>arm.w,upright,'the arm starts in the wrong position');
  const [a,b]=[ends(arm,0),ends(arm,1)],moved=[0,1].map(i=>Math.hypot(a[i][0]-b[i][0],a[i][1]-b[i][1]));
  const stay=fixed??(moved[0]<moved[1]?0:1),rise=a[1-stay][1]-b[1-stay][1],long=Math.max(arm.w,arm.h);
  assert.ok(moved[stay]<long*.12,'the hinged end moves');
  assert.ok(moved[1-stay]>long*.5,'the free end hardly moves');
  if(up!==undefined)assert.ok((up?rise:-rise)>long*.5,`the free end does not go ${up?'up':'down'}`);
}
const cases=[
  ['gears','A winch has a 16 tooth input gear in direct contact with a 32 tooth output gear. Turning the input clockwise through 360 degrees turns the output 180 degrees counterclockwise.',
    'Show the two moving gears in an assembly. Animate the whole input turn and explain why the output turns less.',
    ({machine})=>{
      const gears=machine.parts.filter(p=>p.shape==='gear');
      assert.equal(gears.length,2);
      const [a,b]=gears.map(g=>assembly.solve(machine,1).get(g.id));
      assert.deepEqual([a.part.w,b.part.w,b.part.joint],[16,32,'mesh']);
      assert.equal(a.turn,360);assert.equal(b.turn,-180);
    }],
  ['pulley','In a theater, one rope passes over a fixed pulley. Lowering the right weight by 15 cm raises the left weight by 15 cm. The rope stays taut.',
    'Use a moving pulley assembly to show why pulling down on the right raises the left.',
    ({machine})=>{
      const start=assembly.solve(machine,0),end=assembly.solve(machine,1);
      const change=side=>{const p=machine.parts.find(p=>p.joint===side);return end.get(p.id).y-start.get(p.id).y};
      assert.ok(change('left')<0&&Math.abs(change('right')+change('left'))<1e-6);
    }],
  ['rotor','A rotating horizontal bar has a red marker fixed at its right tip. A motor turns the bar clockwise by 90 degrees around the center. The marker travels along a quarter circle.',
    'Build a rotating bar assembly. Attach a small disc at the right end and show the quarter turn.',
    ({machine})=>{
      const arm=machine.parts.find(p=>p.shape==='bar'&&p.joint==='rotate');
      const dot=machine.parts.find(p=>p.shape==='disc'&&p.parent===arm?.id&&p.x>0);
      assert.ok(arm&&dot&&Math.abs(arm.w/2-dot.x)<=dot.w/2,'marker off tip');
      const a=assembly.solve(machine,0).get(dot.id),b=assembly.solve(machine,1).get(dot.id);
      assert.ok(Math.abs(a.x-arm.x-(b.y-arm.y))<1e-5&&Math.abs(b.x-arm.x)<1e-5,'wrong rotation');
    }],
  ['objects','The microscope is on top of a lab table. A single crate is stored underneath that table.',
    'Draw the scene with the illustrated objects. Explain where the equipment is stored.',
    ({picture})=>{
      const find=id=>picture.items.find(p=>p.asset===id);
      assert.equal(find('microscope').at,find('table').id+'.top');
      assert.equal(find('crate').at,find('table').id+'.under');
    }],
  ['process','When a customer pays by card at Nile Books, the terminal sends the payment to the shop\'s bank. That bank asks the card network, and the network asks the customer\'s bank. If the customer\'s bank declines, the answer travels back the same way and the terminal shows "Try another card".',
    'Walk me through what happens when the customer\'s bank declines.',
    ({map,unit})=>{
      assert.ok(map?.things.length>=4,'missing actors');
      assert.ok(unit.drawing.events.some(e=>e.op==='send'||e.op==='draw'&&map.links.includes(e.target)),'nothing travels');
      assert.match(says(unit),/declin/i);assert.match(says(unit)+JSON.stringify(unit.drawing),/another card/i);
    }],
  ['decay','A battery loses 20% of its remaining charge every hour. It starts with 80 watt-hours.',
    'How much charge is left after 3 hours, and why does it lose less each hour?',
    ({plan})=>{
      const reached=plan.events.map(e=>drawing.stateAt(plan,plan.times[e.id].stop??plan.times[e.id].start).values);
      assert.ok([...reached,drawing.stateAt(plan,plan.ms).values].some(v=>Object.values(v).some(x=>Math.abs(x-40.96)<.05)),'never reaches 40.96');
      assert.ok(Object.values(plan.views).some(v=>['curve@1','bars@1','formula@1'].includes(v.kind)),'no chart');
    }],
  ['source','Returns. Items returned within 30 days of delivery get a full refund. Opened software cannot be returned. Gift cards never expire.',
    'I opened the software box yesterday. Can I still return it? Just answer the question.',
    ({unit})=>{
      const text=says(unit)+' '+unit.answer;
      assert.match(text,/\b(no|not|cannot|can.t)\b/i);
      assert.match(JSON.stringify(unit),/Opened software cannot be returned/);
    }],
  ['tank','An irrigation tank is filled by one pipe. In 40 minutes the water rises from empty to full. A floating ball sits on the water and rises with it.',
    'Show the tank filling and what the ball does.',
    ({machine})=>{
      const tank=machine.parts.find(p=>p.shape==='tank'&&p.joint==='fill'),ball=machine.parts.find(p=>p.shape==='disc');
      assert.ok(tank&&ball,'missing tank or ball');
      for(const t of [0,.5,1]){
        const s=assembly.solve(machine,t),a=s.get(tank.id),b=s.get(ball.id),surface=a.y+tank.h/2-tank.h*t;
        assert.ok(Math.abs(b.y-surface)<=ball.w/2+tank.h*.12,'the ball leaves the water at '+t);
      }
    }],
  ['wiper','A windscreen wiper is a straight arm fixed to a motor shaft at its lower end. The motor swings the arm 110 degrees across the glass and back. The tip travels much farther than the middle of the arm.',
    'Show how the wiper sweeps and why the tip travels farther.',
    ({machine})=>swings(machine,110)],
  ['bridge','A drawbridge has one straight deck. Its left end is hinged to the river bank and stays where it is. A motor lifts the right end until the deck has turned 60 degrees, so that boats can pass.',
    'Show how the bridge opens.',({machine})=>swings(machine,60,{upright:false,fixed:0,up:true})],
  ['signal','A railway signal has one straight arm. Its right end is hinged to a post and stays where it is. When a train may pass, the left end drops until the arm has turned 45 degrees.',
    'Show what the signal arm does when a train may pass.',({machine})=>swings(machine,45,{upright:false,fixed:1,up:false})],
  ['lid','A pedal bin has a flat lid. The right edge of the lid is hinged to the bin. Pressing the pedal lifts the left edge until the lid has turned 70 degrees.',
    'Show what the lid does when I press the pedal.',({machine})=>swings(machine,70,{upright:false,fixed:1,up:true})],
  ['arabic','A web page keeps a copy of the weather report in memory for 10 minutes. While the copy is fresh, the page shows it at once. When it is older than 10 minutes, the page asks the weather server again and replaces the copy.',
    'اشرحلي بيحصل إيه لما النسخة تبقى قديمة؟',
    ({map,unit})=>{
      const letters=says(unit).replace(/[^\p{L}]/gu,'');
      assert.ok((letters.match(/\p{Script=Arabic}/gu)||[]).length>letters.length*.6,'not in Arabic');
      assert.ok(map?.things.length>=2,'missing map');
    }]
];
// Qwen teaches in English only for now.
const languages={arabic:'Egyptian Arabic (Cairo, العامية المصرية)'};
const says=unit=>(unit.script||[]).map(s=>s.say).join(' ');
function check(unit,accept){
  const plan=drawing.prepare(unit),all=Object.values(plan.views),of=kind=>all.find(v=>v.kind===kind);
  accept({unit,plan,machine:of('assembly@1'),picture:of('picture@1'),map:of('map@1')});
}
if(!process.argv.includes('--live')){
  console.log('Use node Tests/evaluate-boards.cjs --live [codex|qwen] [case] to test the configured teachers.');
  process.exit(0);
}
const selected=process.argv.slice(3);
const teachers=['codex','qwen'].filter(t=>selected.includes(t));
const out=process.env.SKETCHLING_EVAL_DIR;
if(out)mkdirSync(out,{recursive:true});
const only=cases.filter(([key])=>selected.includes(key)),runs=Number(process.env.SKETCHLING_EVAL_RUNS)||1;
// A few at a time. More would measure the server's queue instead of the teacher.
const lanes=Number(process.env.SKETCHLING_EVAL_LANES)||4;
async function lesson(teacher,run,[name,doc,question,accept]){
  const before=Date.now(),score={teacher,name,run,ms:0,compiled:false,pass:false};
  const env={...process.env,SKETCHLING_DOC:doc,SKETCHLING_QUESTION:question,SKETCHLING_LANG:languages[name]||'US English',SKETCHLING_DEPTH:'Quick'};
  const text=await new Promise(resolve=>execFile(app,['--verify-board-'+teacher],{encoding:'utf8',timeout:195000,maxBuffer:1<<24,env},
    (error,stdout,stderr)=>resolve(error?{error:stdout||stderr||error.message}:{stdout})));
  score.ms=Date.now()-before;
  let unit;
  try{
    if(text.error)throw Error(text.error);
    const reply=JSON.parse(text.stdout.trim().split('\n').at(-1));
    unit=reply.unit;
    const steps=unit.script||[],count=t=>t.trim().split(/\s+/).length;
    unit.unchecked&&(score.unchecked=unit.unchecked);
    Object.assign(score,{compiled:true,repairs:reply.repairs,sentBack:reply.sentBack||[],steps:steps.length,
      // Clarity: what the drawing check still sees, and how much is said at once.
      notes:inspect(unit),wordsPerStep:steps.length?Math.round(count(says(unit))/steps.length):0,
      views:(unit.drawing?.views||[]).map(v=>v.kind.replace('@1',''))});
    check(unit,accept);score.pass=true;
  }catch(e){score.error=e.message.trim().slice(0,220);process.exitCode=1}
  if(out)writeFileSync(join(out,[teacher,name,run].join('-')+'.json'),JSON.stringify({...score,doc,question,unit},null,2));
  console.log(JSON.stringify(score));
  return score;
}
(async()=>{
  for(const teacher of teachers.length?teachers:['qwen','codex']){
    const queue=Array.from({length:runs},(_,run)=>(only.length?only:cases)
      .filter(([name])=>teacher!=='qwen'||!languages[name]).map(c=>[teacher,run+1,c])).flat(),scores=[];
    await Promise.all(Array.from({length:lanes},async()=>{while(queue.length)scores.push(await lesson(...queue.shift()))}));
    const times=scores.map(s=>s.ms).sort((a,b)=>a-b);
    console.log(`${teacher}: ${scores.filter(s=>s.pass).length}/${scores.length} correct, `+
      `${scores.filter(s=>s.pass&&!s.repairs).length} at the first try, ${scores.filter(s=>s.pass&&!s.notes.length).length} with a clean drawing, `+
      `median ${(times[times.length>>1]/1000).toFixed(1)}s`);
  }
})();
