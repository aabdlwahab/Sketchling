// Shared by the browser export and the WKWebView. All positions are in media time.
const SketchlingPlayer = (() => {
  'use strict';
  let serial = 0;
  const sessionMix = {};
  const icons = {
    play:'M7 4.5 20 12 7 19.5Z', pause:'M7 5h3v14H7ZM14 5h3v14h-3Z',
    next:'M6 5l9 7-9 7ZM18 5v14', prev:'M18 5l-9 7 9 7ZM6 5v14',
    save:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    sound:'M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4'
  };
  const icon=name=>`<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="${['play','pause'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
  const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');

  // For an author-supplied drawing without recorded speech, expose the same
  // small media interface that the effects player consumes.
  class MotionClock extends EventTarget {
    paused=true; readyState=4; origin=0; position=0; rate=1;
    constructor(seconds){super();this.duration=seconds;}
    get currentTime(){
      return this.paused?this.position:Math.min(this.duration,this.position+(performance.now()-this.origin)*this.rate/1000);
    }
    set currentTime(t){
      this.emit('seeking');this.position=t;this.origin=performance.now();this.emit('seeked');
    }
    get playbackRate(){return this.rate}
    set playbackRate(rate){
      this.position=this.currentTime;this.origin=performance.now();this.rate=rate;this.emit('ratechange');
    }
    emit(type){this.dispatchEvent(new Event(type))}
    async play(){this.origin=performance.now();this.paused=false;this.emit('playing')}
    pause(){this.position=this.currentTime;this.paused=true;this.emit('pause')}
  }
  // Board and Chapters share the same volume and independent mute switch.
  function effectsControls(root,bank,options={},fail){
    root.hidden=false;
    root.innerHTML=`<button id="effects" aria-pressed="true" aria-label="Sound effects" title="Mute sound effects">${icon('sound')} <span>Effects</span></button>
              <input type="range" id="volume" min="0" max="100" aria-label="Sound effects volume">`;
    const $=id=>root.querySelector('#'+id);
    const mix=options.mix||sessionMix;
    let volume=mix.volume??SketchlingEffects.defaultVolume;
    let muted=mix.muted??options.playback?.muted??false;
    const fx=SketchlingEffects.create(bank,{volume,onError:fail});
    function showMix(){
      const percent=muted?0:Math.round(volume*100);
      $('effects').setAttribute('aria-pressed',String(!muted));
      $('effects').title=muted?'Unmute sound effects':'Mute sound effects';
      $('volume').value=percent;
      $('volume').title='Sound effects · '+percent+'%';
      $('volume').setAttribute('aria-valuetext',percent+'%');
      fx.setMuted(muted);
    }
    function changeMix(level){
      muted=level===0;
      if(!muted){
        volume=level;
        fx.setVolume(volume);
      }
      showMix();
      if(!muted)fx.unlock();
      Object.assign(mix,{muted,volume});
      options.onMix?.(mix);
    }
    showMix();
    $('effects').onclick=()=>changeMix(muted?volume:0);
    $('volume').oninput=e=>changeMix(Number(e.target.value)/100);
    return fx;
  }
  function mount(root,example,resources,options={}) {
    const {unit,track,audio,title}=example;
    const plan=SketchlingDrawing.prepare(unit,track);
    const prefix='drawing'+(++serial);
    const {bank,room,art,css,examples}=resources;
    const shadow=root.shadowRoot||root.attachShadow({mode:'open'});
    const $=id=>shadow.getElementById(id);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    shadow.innerHTML=`<style>${css}</style>
      <section>
        <nav aria-label="Drawing examples"></nav>
        <h1 dir="auto"></h1>
        <div id="stage"></div>
        <div id="illustrator" hidden>
          <div id="artPreview" hidden></div>
          <div><span id="brief" dir="auto"></span>
          <button id="illustrate">Draw with Qwen</button>
          <button id="keepArt" hidden>Use in lesson</button>
          <button id="discardArt" hidden>Discard</button></div>
        </div>
        <div id="explore">
          <div id="orbit" hidden role="group" aria-label="3D controls">
            <button id="turnLeft" aria-label="Turn left" title="Turn left">↶</button>
            <button id="turnRight" aria-label="Turn right" title="Turn right">↷</button>
            <button id="zoomOut" aria-label="Zoom out">−</button>
            <button id="zoomIn" aria-label="Zoom in">+</button>
            <button id="front">Front</button>
            <button id="inside"></button>
            <button id="guide">Inky’s view</button>
          </div>
          <label id="sideControl">Side <input id="side" type="range"><output id="length" for="side"></output></label>
          <button id="back">Return to lesson</button>
          <button id="browse" hidden aria-expanded="false" aria-controls="catalog">Asset library</button>
          <button id="save" title="Save the current frame as SVG">${icon('save')} Save SVG</button>
        </div>
        <div id="catalog" hidden></div>
        <div id="info" role="status"></div>
        <footer>
          <div id="speech"><span aria-hidden="true" id="inky"></span><div id="caption" dir="auto"></div></div>
          <div id="controls">
            <button id="play"></button>
            <button id="prev" aria-label="Previous step" title="Previous step">${icon('prev')}</button>
            <button id="next" aria-label="Next step" title="Next step">${icon('next')}</button>
            <input id="seek" type="range" min="0" step="1" aria-label="Lesson position">
            <span id="time"></span>
            <select id="speed" aria-label="Playback speed">
              <option value=".75">0.75×</option><option selected value="1">1×</option>
              <option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option>
            </select>
            <div id="mix" hidden></div>
          </div>
          <p role="alert" hidden id="error"></p>
        </footer>
      </section>`;
    const stage=$('stage'),nav=shadow.querySelector('nav');
    shadow.querySelector('h1').textContent=title;
    nav.hidden=!options.onExample;
    if(options.onExample)for(const [key,sample] of Object.entries(examples)){
      const button=document.createElement('button');
      button.textContent=sample.label;button.dataset.example=key;
      button.setAttribute('aria-pressed',key===options.id);
      button.onclick=()=>{if(key!==options.id)options.onExample(key)};
      nav.append(button);
    }
    // On a narrow window the row scrolls, so bring the open example into view.
    const open=nav.querySelector('[aria-pressed=true]');
    if(open)requestAnimationFrame(()=>{nav.scrollLeft=open.offsetLeft-nav.offsetLeft-(nav.clientWidth-open.offsetWidth)/2});
    const source=unit.source;
    if(!unit.drawing){
      stage.innerHTML='<article dir="auto"><strong></strong><h2></h2><p></p></article>';
      stage.querySelector('strong').textContent=unit.answer;
      if(source){
        const {page,text,quote}=source;
        const index=text.indexOf(quote),mark=document.createElement('mark');
        mark.textContent=quote;
        stage.querySelector('h2').textContent='Source · Page '+page;
        stage.querySelector('p').append(text.slice(0,index),mark,text.slice(index+quote.length));
      } else {
        stage.querySelector('h2').hidden=true;
        stage.querySelector('p').hidden=true;
      }
    }
    const fail=message=>{ $('error').hidden=false;$('error').textContent=message };
    let artwork=options.artwork;
    const picture=Object.values(plan.views).find(v=>v.kind==='picture@1');
    const spatial=Object.values(plan.views).filter(v=>['spatial@1','worked@1'].includes(v.kind)||v.solid);
    let camera;
    $('browse').hidden=!picture&&!Object.values(plan.views).some(v=>v.kind==='assembly@1');
    $('browse').onclick=()=>{
      const list=$('catalog');
      if(!list.hasChildNodes())SketchlingAssets.browse(list);
      list.hidden=!list.hidden;
      $('browse').setAttribute('aria-expanded',String(!list.hidden));
      if(!list.hidden){pause();list.scrollIntoView({block:'nearest'})}
    };
    const missing=picture&&SketchlingAssets.missing(picture);
    if(missing&&!artwork&&options.onIllustrate){
      const brief=SketchlingAssets.description(missing,picture);
      $('illustrator').hidden=false;
      $('brief').textContent=brief;
      const action=$('illustrate'),preview=$('artPreview');
      let candidate;
      function review(result){
        preview.innerHTML=result?SketchlingAssets.preview(result):'';
        candidate=result;
        preview.hidden=$('keepArt').hidden=$('discardArt').hidden=!result;
        action.textContent=result?'Redraw with Qwen':'Draw with Qwen';
      }
      action.title='Send only this object description to your Qwen server';
      action.onclick=async()=>{
        pause();review();
        action.disabled=true;action.textContent='Drawing…';clearFail();
        try{
          const result=await options.onIllustrate(brief);
          if(disposed)return;
          action.disabled=false;review(result);
        }catch(e){
          if(disposed)return;
          action.disabled=false;action.textContent='Retry with Qwen';
          fail(e.message||'Could not draw this object. The lesson is still available.');
        }
      };
      $('discardArt').onclick=()=>review();
      $('keepArt').onclick=()=>{
        if(!candidate)return;
        artwork=candidate;review();
        $('illustrator').hidden=true;
        render(true);
        options.onKeep?.(brief,artwork);
      };
    }
    const clearFail=()=>{ $('error').hidden=true;$('error').textContent='' };
    const toBlobUrl=(data,mime='audio/mpeg')=>{
      if(!data)return null;
      if(typeof data==='string'&&data.startsWith('blob:'))return data;
      if(data instanceof Blob)return URL.createObjectURL(data);
      return URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:mime}));
    };
    if(options.dir)$('caption').dir=options.dir;
    let activePlan=plan,statusOverride='';
    let url=toBlobUrl(audio,example.mime||'audio/mpeg');
    let ownsUrl=!!url&&!(typeof audio==='string'&&audio.startsWith('blob:'));
    let hasAudio=!!url;
    let media=hasAudio?new Audio(url):new MotionClock(activePlan.ms/1000);
    const effects=unit.drawing?.effects||[];
    const playback=options.playback;
    const fx=effects.length?effectsControls($('mix'),bank,options,fail):null;
    fx?.bind(media,activePlan.times,effects);
    if(playback){
      if(playback.speed)$('speed').value=playback.speed;
      media.playbackRate=Number($('speed').value)||1;
    }
    $('controls').hidden=!hasAudio&&!activePlan.events.length&&!(activePlan.isBoard&&activePlan.words.length);
    const side=!activePlan.isBoard?activePlan.nodes.s:null;
    $('sideControl').hidden=!side;
    if(side)Object.assign($('side'),{min:side.range[0],max:side.range[1],step:side.initial/100});
    // Board exploration sliders for derived-formula inputs.
    const boardInputs=activePlan.isBoard?Object.values(activePlan.nodes).filter(n=>n.kind==='input'&&n.explore)
      // The steps of a simulation come first. They move the largest part of the board.
      .sort((a,b)=>!!b.count-!!a.count).slice(0,3):[];
    const boardSliders=new Map();
    for(const inp of boardInputs){
      const lbl=document.createElement('label');lbl.className='board-slider';
      const title=document.createElement('span');title.textContent=inp.label;
      const range=document.createElement('input');range.type='range';
      range.min=inp.range[0];range.max=inp.range[1];range.step=inp.step||((inp.range[1]-inp.range[0])/100);
      range.value=inp.initial;range.setAttribute('aria-label',inp.label);
      const out=document.createElement('output');
      out.textContent=Number(inp.initial.toPrecision(5))+(inp.unit?' '+inp.unit:'');
      lbl.append(title,range,out);
      $('explore').insertBefore(lbl,$('back'));
      boardSliders.set(inp.id,{range,out,node:inp});
    }
    $('save').hidden=!options.download||!unit.drawing;
    $('info').hidden=!unit.drawing;
    let steps=[];
    let words=[];
    let raf=0,ms=0,frame,lastKey,prevWord=-2,prevStep=-1,lastPose,selected='',overrides={},disposed=false,liveVoice=false;

    function rebuildTimeline(){
      $('seek').max=activePlan.ms;
      if(activePlan.isBoard&&activePlan.stepTimes?.length){
        steps=[...new Set([0,...activePlan.stepTimes.map(s=>s.start),activePlan.ms])].sort((a,b)=>a-b);
      } else {
        steps=[0,...new Set(Object.values(activePlan.times).flatMap(t=>[t.start,t.stop]).filter(t=>t>0)),activePlan.ms];
      }
      $('caption').replaceChildren();
      prevWord=-2;prevStep=-1;
      if(activePlan.isBoard&&activePlan.stepTimes?.length>1){
        // Group words per step so only the active step's sentence sits in the footer.
        words=new Array(activePlan.words.length);
        activePlan.stepTimes.forEach((st,si)=>{
          const wrap=document.createElement('span');wrap.className='step-line';wrap.dataset.step=si;
          wrap.dir='auto';
          if(si>0)wrap.hidden=true;
          if(activePlan.stepTimes.length>1){
            const badge=document.createElement('em');badge.className='step-num';
            badge.textContent=(si+1)+'/'+activePlan.stepTimes.length;
            wrap.append(badge,' ');
          }
          for(let i=st.fromWord;i<=st.toWord;i++){
            const [t,word]=activePlan.words[i];
            const b=document.createElement('button');b.textContent=word;
            b.onclick=()=>seek(t);
            wrap.append(b,document.createTextNode(' '));
            words[i]=b;
          }
          $('caption').append(wrap);
        });
      } else {
        words=activePlan.words.map(([t,word],i)=>{
          const b=document.createElement('button');b.textContent=word;
          b.onclick=()=>seek(t);
          $('caption').append(b,document.createTextNode(' '));
          if(i&&!activePlan.events.length && /[.?!]$/.test(activePlan.words[i-1][1]))steps.splice(-1,0,t);
          return b;
        });
      }
      if(!words.length)$('caption').textContent=unit.answer;
      $('speech').hidden=!words.length&&!unit.drawing;
    }
    rebuildTimeline();

    function pose(){
      const next=liveVoice||(ms>=activePlan.ms?'aha':media.paused?'listen':'draw');
      if(next!==lastPose){
        $('inky').innerHTML=art[next];
        $('inky').dataset.pose=lastPose=next;
      }
    }
    function status(){
      const verb=liveVoice?'Live':media.paused?(ms>=activePlan.ms?'Replay':'Play'):'Pause';
      $('play').innerHTML=icon(liveVoice||!media.paused?'pause':'play')+'<span>'+verb+'</span>';
      $('play').setAttribute('aria-label',verb);
      pose();
    }
    function hasOverrides(){return Object.keys(overrides).length>0}
    function render(force=false){
      const state=SketchlingDrawing.stateAt(activePlan,ms,overrides,reduced.matches);
      const compact=stage.clientWidth<480;
      const sendSig=state.board?.sends?.length?state.board.sends.map(s=>s.id+':'+s.progress.toFixed(2)).join(','):'';
      const ovSig=hasOverrides()?JSON.stringify(overrides):'';
      // Only rebuild SVG during motion, a discrete change, resize or exploration.
      const motion=state.board?JSON.stringify([state.board.draw,state.values,state.board.poses,camera]):'';
      const key=[state.cue,state.progress,sendSig,compact,selected,ovSig,motion].join('|');
      if(force||key!==lastKey){
        frame=SketchlingViews.render(activePlan,state,{room,artwork,compact,selected,prefix,camera});
        if(spatial.length){
          const space=frame.space,view=space&&plan.views[space.id];
          $('orbit').hidden=!space;
          stage.classList.toggle('spatial',!!space);
          // A model fills the stage. A map or a worked example may be part of a
          // longer board, so a finger can still scroll past it.
          stage.classList.toggle('passes',!!space&&view.kind!=='spatial@1');
          if(space){
            $('guide').disabled=!camera;
            for(const id of ['turnLeft','turnRight'])$(id).disabled=!!space.flat;
            $('zoomIn').disabled=space.flat||space.zoom>=2;
            $('zoomOut').disabled=space.flat||space.zoom<=.7;
            const inside={fault:'Separate',cube:'Face cut',crank:'Explode'}[view.model];
            $('inside').hidden=!inside;$('inside').textContent=inside||'';
            $('front').textContent=view.solid?'Flat':view.slip==='right'||view.slip==='left'||view.scene?.pitch>28?'Above':'Front';
            $('front').setAttribute('aria-pressed',String(view.solid?!!space.flat:camera?.pose==='front'&&camera.yaw==null));
            $('inside').setAttribute('aria-pressed',String(camera?.pose==='inside'&&camera.yaw==null));
          }
        }
        if(frame.svg){
          const focus=shadow.activeElement?.dataset?.part;
          stage.innerHTML=frame.svg;
          if(focus)stage.querySelector(`[data-part="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
        }
        lastKey=key;
      }else{
        // Preserve the exact playhead for a click on an otherwise unchanged frame.
        frame.state=state;
      }
      if(side){
        $('side').value=state.values.s;
        $('length').textContent=Number(state.values.s.toPrecision(5))+' '+side.unit;
      }
      for(const [id,{range,out,node}] of boardSliders){
        const val=state.values[id];
        if(Number.isFinite(val)){
          range.value=val;
          if(node.count){out.textContent=Math.ceil(val-1e-6)+' / '+node.range[1];continue}
          // While it moves, a number shows no finer steps than its slider has.
          const fine=node.kind==='input'&&state.progress<1?Math.max(0,Math.ceil(-Math.log10(node.step||.01))):null;
          out.textContent=Number(fine===null?val.toPrecision(5):val.toFixed(Math.min(fine,6)))+(node.unit?' '+node.unit:'');
        }
      }
      if(activePlan.isBoard&&activePlan.stepTimes?.length>1){
        const curStep=state.step??0;
        if(curStep!==prevStep){
          $('caption').querySelectorAll('.step-line').forEach((el,si)=>{el.hidden=si!==curStep});
          prevStep=curStep;
        }
      }
      if(prevWord!==state.word){
        if(words[prevWord])words[prevWord].removeAttribute('aria-current');
        if(words[state.word])words[state.word].setAttribute('aria-current','true');
        prevWord=state.word;
      }
      $('seek').value=ms;$('time').textContent=clock(ms)+' / '+clock(activePlan.ms);
      $('seek').setAttribute('aria-valuetext',$('time').textContent);
      $('prev').disabled=ms<=0;$('next').disabled=ms>=activePlan.ms;
      $('back').hidden=!selected&&!hasOverrides();
      $('explore').hidden=!frame.space&&!side&&!boardSliders.size&&$('save').hidden&&$('back').hidden;
      if(unit.drawing){
        const label=frame.parts.get(selected)?.label;
        const info=statusOverride||label||(overrides.s!=null&&activePlan.nodes.A?`Area · ${Number(state.values.A.toPrecision(6))} ${activePlan.nodes.A.unit}`:
          frame.space&&!frame.space.flat?'Drag to rotate · Select a part to ask about it · Play to follow Inky':
          hasOverrides()?'Adjust sliders to explore, or return to the lesson.':
          side?'Drag the side length or select a part to explore.':
          boardSliders.size?'Drag a slider or select any part of the board to explore.':'Select a part of the drawing to inspect it.');
        if($('info').textContent!==info)$('info').textContent=info;
      }
      pose();
    }
    function clear(){
      if(selected||hasOverrides())options.onSelect?.(null);
      selected='';overrides={};camera=undefined;
    }
    // WebKit can fire ended after seeking a paused recording to its last
    // frame, including when restoring a saved position. Only playing advances.
    let advancing=false
    function pause(){
      advancing=false
      cancelAnimationFrame(raf);
      media.pause();status();
    }
    function seek(t){
      if(liveVoice)options.onStopVoice?.();
      pause();clear();
      ms=Math.max(0,Math.min(activePlan.ms,t));
      media.currentTime=ms/1000;render();status();
    }
    function finish(){if(disposed||!advancing)return;pause();ms=activePlan.ms;render();status();options.onEnded?.()}
    function tick(){
      if(disposed||media.paused)return;
      ms=Math.min(activePlan.ms,media.currentTime*1000);
      fx?.advance();
      if(ms>=activePlan.ms&&!hasAudio)return finish();
      render();raf=requestAnimationFrame(tick);
    }
    async function play(){
      if(liveVoice){options.onStopVoice?.();return}
      if(spatial.length){clear();render()}
      if(!hasAudio&&options.onNeedAudio){
        const started=await options.onNeedAudio();
        if(started)return;
      }
      if(ms>=activePlan.ms)seek(0);
      clear();render();
      options.onPlay?.();
      fx?.unlock();
      try{
        advancing=true;
        await media.play();
        if(disposed||media.paused)return;
        cancelAnimationFrame(raf);status();tick();options.onPlaying?.();
      }catch(e){
        if(!disposed&&e.name!=='AbortError')fail('Playback unavailable. Use the timeline to step through the lesson.');
      }
    }
    function select(key){
      const part=SketchlingViews.pick(frame,key);
      if(!part)return;
      pause();
      if(part.subpart.startsWith('sample-'))overrides={s:part.value};
      selected=key;render(true);
      options.onSelect?.(SketchlingViews.pick(frame,key));
    }
    function bindMediaEvents(el){
      el.addEventListener('ended',finish);
      el.addEventListener('pause',status);
    }
    function unbindMediaEvents(el){
      el.removeEventListener('ended',finish);
      el.removeEventListener('pause',status);
    }
    function setAudio(audioData,newTrack,mime='audio/mpeg',autoPlay=false){
      if(disposed)return;
      pause();clearFail();statusOverride='';
      unbindMediaEvents(media);
      if(url){media.removeAttribute('src');media.load();if(ownsUrl)URL.revokeObjectURL(url);url=null;ownsUrl=false;}
      activePlan=SketchlingDrawing.prepare(unit,newTrack);
      url=toBlobUrl(audioData,mime);
      ownsUrl=!!url&&!(typeof audioData==='string'&&audioData.startsWith('blob:'));
      hasAudio=!!url;
      media=hasAudio?new Audio(url):new MotionClock(activePlan.ms/1000);
      media.playbackRate=Number($('speed').value)||1;
      bindMediaEvents(media);
      fx?.bind(media,activePlan.times,effects);
      $('controls').hidden=false;
      rebuildTimeline();
      ms=0;lastKey='';render(true);status();
      if(autoPlay)play();
    }
    // A drag pauses the lesson without moving its clock. Keep capture on the
    // stage because each render replaces the SVG under the pointer.
    function explore(){
      if(liveVoice)options.onStopVoice?.();
      pause();
    }
    if(spatial.length){
      function look(next,id=frame.space.id){
        explore();camera=next&&{...next,id};render();
        if(selected)options.onSelect?.(SketchlingViews.pick(frame,selected));
      }
      // The floor of a map has names standing on it, so it never tips over.
      function rotate(start,x,y){
        const [low,high]=plan.views[start.id].solid?[18,78]:[0,89];
        look({zoom:start.zoom,...camera?.id===start.id&&{pose:camera.pose},yaw:(start.yaw+x)%360,pitch:Math.max(low,Math.min(high,start.pitch+y))},start.id);
      }
      $('turnLeft').onclick=()=>rotate(frame.space,-20,0);
      $('turnRight').onclick=()=>rotate(frame.space,20,0);
      $('zoomOut').onclick=()=>look({...camera,zoom:Math.max(.7,frame.space.zoom-.2)});
      $('zoomIn').onclick=()=>look({...camera,zoom:Math.min(2,frame.space.zoom+.2)});
      $('front').onclick=()=>look(plan.views[frame.space.id].solid?frame.space.flat?undefined:{flat:true}:{pose:'front'});
      $('inside').onclick=()=>look({pose:'inside'});
      $('guide').onclick=()=>look(undefined);
      let drag;
      stage.addEventListener('pointerdown',e=>{
        if(!frame.space||drag||e.button!==0||root.classList.contains('folded'))return;
        const host=e.target.closest('[data-spatial]')?.dataset.spatial;
        if(!host&&activePlan.unit.drawing.views.length>1)return;
        const start=frame.spaces.find(s=>s.id===host)||frame.space;
        if(start.flat)return;
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,start,key:e.target.closest('[data-part]')?.dataset.part};
        stage.setPointerCapture(e.pointerId);
      });
      stage.addEventListener('pointermove',e=>{
        if(!drag||drag.id!==e.pointerId)return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        if(!drag.moved&&Math.hypot(dx,dy)<4)return;
        drag.moved=true;
        rotate(drag.start,-dx*.45,dy*.35);
      });
      for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,e=>{
        if(!drag||drag.id!==e.pointerId)return;
        const d=drag;drag=null;
        if(name==='pointerup'&&!d.moved&&d.key){explore();select(d.key)}
      });
      stage.addEventListener('keydown',e=>{
        const turn={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.key];
        if(!turn||!frame.space||frame.space.flat)return;
        e.preventDefault();rotate(frame.space,...turn);
      });
    }
    stage.addEventListener('click',e=>{
      const target=e.target.closest('[data-part]');
      if(target)select(target.dataset.part);
    });
    stage.addEventListener('keydown',e=>{
      if((e.key==='Enter'||e.key===' ')&&e.target.dataset.part){
        e.preventDefault();select(e.target.dataset.part);
      }
    });
    $('side').oninput=e=>{
      pause();selected='';overrides={s:Number(e.target.value)};render();
      options.onSelect?.({drawingId:unit.drawing.id,entityId:'s',value:overrides.s,unit:side.unit,
        mediaMs:ms,cueId:frame.state.cue,label:'Side · '+$('length').textContent+' · '+$('info').textContent});
    };
    for(const [id,{range,out,node}] of boardSliders){
      range.oninput=e=>{
        explore();selected='';overrides={...overrides,[id]:Number(e.target.value)};render();
        options.onSelect?.({drawingId:unit.drawing.id,entityId:id,value:overrides[id],unit:node.unit||'',
          mediaMs:ms,cueId:frame.state.cue,label:`${node.label} · ${out.textContent}`});
      };
    }
    $('back').onclick=()=>{clear();render()};
    $('seek').oninput=e=>seek(Number(e.target.value));
    $('play').onclick=()=>liveVoice?options.onStopVoice?.():media.paused?play():pause();
    $('prev').onclick=()=>seek(steps.findLast(t=>t<ms)??0);
    $('next').onclick=()=>seek(steps.find(t=>t>ms)??activePlan.ms);
    $('speed').onchange=e=>{media.playbackRate=Number(e.target.value);if(playback)playback.speed=e.target.value};
    $('save').onclick=()=>{
      pause();
      if(options.onSave)return options.onSave(SketchlingViews.snapshot(frame));
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([SketchlingViews.snapshot(frame)],{type:'image/svg+xml'}));
      link.download='Sketchling-'+unit.drawing.id+'.svg';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
    const resize=()=>render(true);
    const observer=new ResizeObserver(()=>{if(!disposed)render()});
    observer.observe(stage);reduced.addEventListener('change',resize);
    bindMediaEvents(media);
    render();status();
    return {
      pause,play,seek,select,setAudio,
      playing:()=>!disposed&&!media.paused,
      hasAudio:()=>hasAudio,
      plan:()=>activePlan,
      setStatus(text){statusOverride=text||'';if(text)$('info').textContent=text;else render(true)},
      enterLiveVoice(){
        pause();liveVoice='listen';clearFail();status();
        fx?.beginSpeech();
        fx?.unlock();
      },
      holdLiveVoice(){if(liveVoice){liveVoice='listen';fx?.silence();pose()}},
      finishLiveVoice(){if(liveVoice){fx?.silence();liveVoice='aha';ms=activePlan.ms;render()}},
      leaveLiveVoice(){fx?.silence();liveVoice=false;statusOverride='';render(true);status()},
      spokenWord(stepIdx,wordIdx){
        if(disposed||!liveVoice)return;
        const hit=activePlan.words.find(w=>w[2]===stepIdx&&w[3]===wordIdx);
        if(hit){liveVoice='draw';ms=hit[0];fx?.spoken(ms);render();}
      },
      clearSelection(){clear();render()},
      state:()=>frame.state,space:()=>frame.space,snapshot:()=>SketchlingViews.snapshot(frame),
      destroy(){
        disposed=true;pause();observer.disconnect();reduced.removeEventListener('change',resize);
        unbindMediaEvents(media);
        fx?.dispose();
        if(url){media.removeAttribute('src');media.load();if(ownsUrl)URL.revokeObjectURL(url)}
        shadow.replaceChildren();
      }
    };
  }
  return {mount,effectsControls};
})();
