// Drives the offline page in headless Chrome, at desktop and phone width.
// node Tests/library-page.mjs [folder for screenshots]
import {spawn} from 'node:child_process';
import {join} from 'node:path';
const shots=process.argv[2];
import {mkdtempSync,rmSync} from 'node:fs';
import assert from 'node:assert/strict';
const tmp=mkdtempSync('/tmp/sketchling-profile-');
const bin='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const child=spawn(bin,['--headless','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--disable-extensions','--mute-audio','--remote-debugging-pipe','--user-data-dir='+tmp,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buf='',seq=0,sid;
const pending=new Map();
child.stdio[4].setEncoding('utf8');
child.stdio[4].on('data',piece=>{
 buf+=piece;
 while(buf.includes('\0')){
   const [j,next]=[buf.slice(0,buf.indexOf('\0')),buf.slice(buf.indexOf('\0')+1)];
   buf=next;const msg=JSON.parse(j);
   if(msg.id){const [resolve,reject]=pending.get(msg.id);pending.delete(msg.id);if(msg.error)reject(msg.error);else resolve(msg.result)}
   if(msg.method==='Runtime.exceptionThrown')console.warn(msg.params.exceptionDetails.exception?.description);
 }
});
const call=(method,params={})=>new Promise((resolve,reject)=>{
 const id=++seq;pending.set(id,[resolve,reject]);
 child.stdio[3].write(JSON.stringify({id,method,params,sessionId:sid})+'\0');
});
const evaluate=async expression=>{
 const res=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
 if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description);
 return res.result.value
};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const timeout=setTimeout(()=>{child.kill();process.exitCode=1},45000);
try {
 const {targetInfos}=await call('Target.getTargets');
 const targetId=targetInfos.find(t=>t.type==='page').targetId;
 sid=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId;
 await call('Runtime.enable');await call('Page.enable');
 const {writeFileSync}=await import('node:fs');
 const setSize=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const snap=async name=>{await wait(125);if(!shots)return;const {data}=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});writeFileSync(join(shots,name+'.png'),Buffer.from(data,'base64'))};
 await setSize(1120,920);
 await call('Page.navigate',{url:new URL('../docs/Sketchling-Drawing-Library.html',import.meta.url).href});
 await wait(450);
 console.log(await evaluate("document.body.innerText.slice(0,160)"));
 await evaluate("window.r=document.querySelector('#player').shadowRoot;window.byId=id=>r.getElementById(id);player.seek(8000);true");
 await snap('area');
 const motion=value=>call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value}]});
 const test=async expression=>{let ok=await evaluate(expression);assert.equal(ok,true,expression); console.log('PASS',expression.slice(0,85))};
 await motion('no-preference');
 await test("byId('volume').value==='22' && byId('inky').dataset.pose==='listen'");
 await test("getComputedStyle(r.querySelector('#inky .inky-head')).animationName==='inky-tilt'");
 await motion('reduce');
 await test("!r.querySelector('#inky').getAnimations({subtree:true}).length");
 await motion('no-preference');
 await test("player.state().values.A===16 && player.state().visible['board.tiles']===2");
 await test("byId('side').value='3';byId('side').dispatchEvent(new Event('input'));player.state().values.A===9");
 await test("byId('back').click();player.state().values.A===16");
 await test("player.seek(0);byId('play').click();true");
 await wait(500);
 await test("byId('inky').dataset.pose==='draw' && getComputedStyle(r.querySelector('#inky .inky-pencil')).animationName==='inky-write'");
 await test("player.pause();player.state().ms>100 && !!r.querySelector('[aria-current=true]')");
 await test("openExample('session');player.seek(4713);player.state().values.record.present");
 await test("player.seek(4714);!player.state().values.record.present && player.state().values.cookie.present");
 await test("player.seek(7000);player.snapshot().includes('401')");
 await snap('session');
 await test("openExample('hiding');player.seek(7000);player.snapshot().includes('75%')");
 await snap('hiding');
 await test("player.seek(11100);player.state().visible.outcome==='table'");
 await test("new DOMParser().parseFromString(player.snapshot(),'image/svg+xml').querySelector('parsererror')===null");
 await snap('found');
 await test("openExample('answer');!player.snapshot() && !!r.querySelector('mark')");
 await snap('answer');
 await test("openExample('objects');player.seek(10500);r.querySelectorAll('[data-part]').length===5");
 await snap('objects');
 await test("byId('browse').click();r.querySelectorAll('.tiles button').length>=200");
 await test("r.querySelectorAll('.tiles button')[2].click();JSON.parse(r.querySelector('#catalog textarea').value).asset==='table'");
 await snap('catalog');
 for(const [id,ms] of [['gears',2000],['gears',4000],['gears',8000],['pulley',6400],['lever',8300],['pump',5000],['tank',4300],['tank',8600],['tank',14000],['network',9500],['convolution',9000],['attention',12000],['route',14000],['cache',1500],['cache',4200],['cache',7400],['cache',11000],['cache',14200]]){
   await test("openExample('"+id+"');player.seek("+ms+");player.snapshot().includes('<svg') && !player.snapshot().includes('NaN')");
   console.log(id,await evaluate("JSON.stringify([player.state().values,player.state().board.draw,player.state().board.pen])"));
   await snap(id+ms);
 }
 await snap('pump');
 for(const w of [760,540,480,375]){
   await setSize(w,810);
   await test("byId('controls').scrollWidth<=byId('controls').clientWidth && byId('mix').getBoundingClientRect().right<=innerWidth");
   await test("byId('effects').getBoundingClientRect().right<=byId('volume').getBoundingClientRect().left");
 }
 await test('document.documentElement.scrollWidth===375');
 await test("Math.abs(byId('play').getBoundingClientRect().top-byId('mix').getBoundingClientRect().top)<4");
 await snap('mobile-pump');await test("openExample('gears');player.seek(8000);true"); await snap('mobile-gears');
 await test("openExample('objects');player.seek(10500);byId('browse').click();document.documentElement.scrollWidth===375");
 await snap('mobile-catalog');
 await test("openExample('cache');player.seek(14200);document.documentElement.scrollWidth===375");
 await snap('mobile-cache');
 await test("openExample('area');player.seek(8000);true");
 await snap('mobile');
 await test("r.querySelector('[data-example=objects]').click();true");
 await wait(120);
 await test("location.hash==='#objects' && player.plan().views.room.kind==='picture@1'");
 await call('Page.reload');
 await wait(350);
 await test("player.plan().views.room.kind==='picture@1'");
 await test('document.documentElement.scrollWidth===375');
}finally{clearTimeout(timeout);child.kill();await wait(200);rmSync(tmp,{recursive:true,force:true})}
