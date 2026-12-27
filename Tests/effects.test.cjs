// Run with node --test Sketchling/Tests/effects.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {compile, at, create} = require('../Drawing/effects.js');
const bank = {tap: {base64:'AA=='}, pencil: {base64:'AA==', loopable:true}};
const events = {draw:{start:100,stop:900}, reveal:{start:1000}};
const bindings = [
  {sound:'pencil', event:'draw', when:'during'},
  {sound:'tap', event:'draw', when:'end'},
  {sound:'tap', event:'reveal'}
];

test('anchor effects to the selected recording and skip invalid instructions', () => {
  const {cues,issues} = compile([...bindings,
    {event:'missing',sound:'tap'}, {event:'draw',sound:'https://invalid'},
    {event:'draw',sound:'constructor'}, {event:'reveal',sound:'tap',when:'end'},
    {event:'draw',sound:'tap',gain:5}, {event:'draw',sound:'tap',url:'ignored'},
    bindings[2], {event:'draw',sound:'tap',when:'during'}
  ],events,bank);
  assert.equal(issues.length,8);
  assert.deepEqual(cues.map(x=>[x.start,x.stop]),[[100,900],[900,null],[1000,null]]);
  const shifted = compile(bindings,{...events,draw:{start:50,stop:700}},bank);
  assert.deepEqual(shifted.cues.map(x=>x.start),[50,700,1000]);
  assert.equal(compile(Array(65).fill(bindings[0]),events,bank).cues.length,0);
});

test('an event edge fires once per forward crossing, never in a redraw or backlog', () => {
  const {cues} = compile(bindings,events,bank);
  const ids = (a,b,rate=1) => at(cues,a,b,rate).map(c=>c.id);
  assert.deepEqual(ids(890,900),['draw:end']);
  assert.deepEqual(ids(900,900),[]);
  assert.deepEqual(ids(900,1000),['reveal:start']);
  assert.deepEqual(ids(1000,1000),[]);
  assert.deepEqual(ids(0,1800),[]);
  assert.deepEqual(ids(980,1150,2),['reveal:start']);
  assert.deepEqual(ids(540,540),['draw:during']);
});

test('pause, rate, seek, mute, scene replacement and disposal use the media clock', async t => {
  const voices = [];
  const gains = [];
  class FakeContext {
    state = 'running';
    currentTime = 10;
    createGain() {
      const gain={cancelScheduledValues(){},setTargetAtTime(value){this.value=value},
        setValueAtTime(){},linearRampToValueAtTime(){}};
      gains.push(gain);
      return {connect(){},disconnect(){},gain};
    }
    async decodeAudioData() {return {duration:1};}
    createBufferSource() {
      const node = {connect:g=>g,disconnect(){},playbackRate:{},
        start(time,offset){voices.push({time,offset,node});},stop(time){this.stopped=time;}};
      return node;
    }
    close(){this.state='closed';}
  }
  const original = global.AudioContext;
  global.AudioContext = FakeContext;
  t.after(()=>{if (original) global.AudioContext=original; else delete global.AudioContext;});
  const player = create(bank);
  const media = () => Object.assign(new EventTarget(),{currentTime:0,paused:false,playbackRate:1,readyState:4});
  const a = media();
  const send = (name) => a.dispatchEvent(new Event(name));
  const tick = (ms) => {a.currentTime=ms/1000;player.advance();};
  assert(await player.unlock());
  assert.equal(gains[0].value,.22);
  player.setVolume(.12);
  assert.equal(gains[0].value,.12);
  player.bind(a,events,bindings);
  tick(170);tick(190);
  assert.equal(voices.length,1);
  assert.equal(voices[0].offset,.07);
  assert.equal(voices[0].node.stopped,10.73);
  a.paused=true;send('pause');tick(200);
  assert.equal(voices[0].node.stopped,10.016);
  a.paused=false;send('playing');
  assert.equal(voices[1].offset,.1);
  a.playbackRate=2;send('ratechange');
  assert.equal(voices[2].node.playbackRate.value,2);
  assert.equal(voices[2].node.stopped,10.35);
  send('seeking');tick(1000);send('seeked');tick(1010);
  assert.equal(voices.length,3);
  player.setMuted(true);tick(980);tick(1001);player.setMuted(false);tick(1010);
  assert.equal(voices.length,3);
  tick(990);tick(1002);tick(1010);
  assert.equal(voices.length,4);
  const b = media();
  player.bind(b,events,bindings);
  assert.equal(voices.at(-1).node.stopped,10.016);
  send('pause');b.currentTime=.4;player.advance();
  assert.equal(voices.length,5);
  b.paused=true;b.dispatchEvent(new Event('pause'));
  player.beginSpeech();
  player.spoken(100);
  b.dispatchEvent(new Event('seeked'));
  player.spoken(100);player.spoken(500);
  assert.equal(voices.length,6);
  assert.equal(voices.at(-1).node.loop,true);
  player.spoken(1000);player.spoken(900);
  assert.equal(voices[5].node.stopped,10.016,'A live jump past the stroke ends the pencil loop');
  assert.equal(voices.length,7,'No backlog when live narration skips over a cue');
  player.silence();
  assert.equal(voices.at(-1).node.stopped,10.016);
  player.setMuted(true);
  await player.accent('tap');
  assert.equal(voices.length,7);
  player.setMuted(false);
  const pending=player.accent('tap');
  player.silence();
  await pending;
  assert.equal(voices.length,7,'Stopping while an accent loads must cancel it');
  await player.accent('tap',.55);
  assert.equal(voices.length,8);
  assert.equal(gains.at(-1).value,.55);
  await player.dispose();
  assert.equal(voices.at(-1).node.stopped,10.016);
  assert.equal(await player.unlock(),false);
});
