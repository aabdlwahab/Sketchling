// A long explanation is a sequence of ordinary, independently playable turns.
// Only the first owns the plan. Keeping the source and recordings in the usual
// library format lets a partial lesson be reopened and continued after a restart.
function wholeDocument(text){
 const q=text.normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f]/g,'').trim()
 if(!q)return true
 // “Does this hold throughout the paper?” is still a focused question.
 if(/\b(?:summari[sz]e|summary|briefly|one sentence)\b|لخص|باختصار/.test(q))return false
 return /\b(?:explain|teach|cover|walk (?:me )?through|go (?:over|through)|break down|take me through)\s+(?:it\s+|me\s+)?(?:(?:the|this|that|my)\s+)?(?:(?:entire|whole|full|complete|all of (?:the |this )?)\s*)?(?:paper|document|article|report|study|book|text|file|everything|it all)\b(?!\s*(?:'s|’s))/.test(q)
   || /^(?:please )?(?:give me (?:a |the )?|the )?(?:full|complete|entire|whole) (?:lesson|explanation|walkthrough|paper|document)(?: please)?[.!?]*$/.test(q)
   || /(?:اشرح|فهمني|اشرحلي|شعبن).{0,25}(?:كله|كلها|بالكامل|كامل|البحث|الورقة|المقال|المستند)|(?:explique|explica|erkläre|spiega|expliquez).{0,25}(?:tout|entier|complet|todo|todo el|ganze|gesamte|tutto|inteiro)|(?:全文|整篇|整个|文書全体|पूरे दस्तावेज़)/u.test(q)
}
function needsPlan(pages){
 if(pages.reduce((n,p)=>n+p.length,0)>=3600)return true
 const source=pages.join('\n').trim()
 // Short passages keep the fast single-turn path. Dense, structured material
 // can have several independent goals even when it is only a page long.
 return source.length>=3600 || (source.length>=1500&&
   (/[^\x00-\xff]{80}/u.test(source)||(source.match(/^\s*(?:#{1,4}\s+|\d+(?:\.\d+)*[.)]?\s+)[^\n]{3,80}$/gm)||[]).length>=3))
}
function courseFor(turn){
 return turn?.courseId ? doc?.turns.find(t=>t.course?.id===turn.courseId)?.course : null
}
function courseParts(course){
 return doc.turns.filter(t=>t.courseId===course.id)
}
function coursePosition(turn){
 const course=courseFor(turn)
 return course ? doc.turns.indexOf(courseParts(course)[course.cursor]||turn) : doc.turns.indexOf(turn)
}
function selectTopic(course,index,play=true){
 const turn=courseParts(course)[index]
 if(!turn)return
 showTurn(doc.turns.indexOf(turn),play)
 native('save',doc).catch(e=>notice(err(e)))
}
let waitingAfter=null
function topicEnded(turn){
 if(!turn?.courseId||turn!==doc?.turns[shown])return
 const course=courseFor(turn),next=turn.part+1
 if(next>=course.topics.length)return
 if(courseParts(course)[next])selectTopic(course,next)
 else if(live?.course===course){
  waitingAfter=turn
  activeDrawing?.setStatus('The next topic will play when it is ready.')
  talk()
 }
}
function topicControls(turn){
 const bar=$('topics'),course=courseFor(turn)
 bar.hidden=!course
 if(!course)return
 course.cursor=turn.part
 const ready=courseParts(course).length
 const picker=$('topicPicker')
 picker.replaceChildren(...course.topics.map(({question},i)=>{
  const o=document.createElement('option')
  o.textContent=(i+1)+' / '+course.topics.length+'   '+(course.topics[i].intro?'The big idea · ':'')+question
  o.disabled=i>=ready
  return o
 }))
 picker.selectedIndex=turn.part
 picker.onchange=()=>selectTopic(course,picker.selectedIndex)
 $('topicPrevious').disabled=turn.part===0
 $('topicPrevious').onclick=()=>selectTopic(course,turn.part-1)
 $('topicNext').disabled=turn.part+1>=ready
 $('topicNext').onclick=()=>selectTopic(course,turn.part+1)
}
function outlineFor(course){
 const el=document.createElement('div'),parts=courseParts(course)
 el.className='outline'
 const head=document.createElement('strong')
 head.textContent=course.title;head.dir='auto';el.append(head)
 const label=document.createElement('small')
 label.textContent=levels[course.depth]+' · '+parts.length+' of '+course.topics.length+' topics ready'
 if(parts.length===course.topics.length&&parts.every(t=>t.unit?.script?.length)){
  const ms=parts.reduce((sum,t)=>sum+(t.boardTrack?.ms||t.unit.script.reduce((n,s)=>n+s.say.trim().split(/\s+/).length*400,0)),0)
  if(ms>60000)label.textContent+=' · About '+Math.round(ms/60000)+' min'
 }
 el.append(label)
 const list=document.createElement('div')
 list.className='topicList'
 course.topics.forEach(({question},i)=>{
  const b=document.createElement('button')
  b.disabled=!parts[i]
  b.innerHTML='<span>'+(i+1)+'</span><bdi>'+safe(question)+'</bdi>'
  if(parts[i]&&parts[i]===doc.turns[shown])b.setAttribute('aria-current','step')
  b.onclick=()=>selectTopic(course,i)
  list.append(b)
 })
 el.append(list)
 const selected=list.querySelector('[aria-current]')
 if(selected)requestAnimationFrame(()=>{
  if(list.isConnected)list.scrollTop=(selected.previousElementSibling||selected).offsetTop-list.firstChild.offsetTop
 })
 if(!live&&parts.length<course.topics.length){
  const resume=document.createElement('button')
  resume.className='source on';resume.textContent='Continue from topic '+(parts.length+1)
  resume.onclick=()=>buildCourse(doc,course.question,course)
  el.append(resume)
 }
 return el
}

// Generate each topic in a fresh request. No growing model transcript or
// cross-topic ids, and one failed section never invalidates earlier ones.
async function buildCourse(session,question,existing=null){
 if(loading)return
 if(!model||(model!==QWEN&&!account.signedIn))return profile()
 const course=existing||{id:crypto.randomUUID(),question,depth,language:lang,mode:teachingMode,cursor:0}
 if(model===QWEN&&!english(course.language))return notice('Choose a model that supports the original lesson language.')
 const base={model,mode:course.mode,depth:levels[course.depth],language:languages[course.language][1],
    name:session.name,question:question||'Teach this document.',followUp:false}
 const job=++request
 const active=()=>request===job&&doc===session
 loading=true;doc=session;endCall();SketchlingLesson.stopLessonVoice();pauseLesson()
 const before=shown
 const done=()=>{
  const waited=!!waitingAfter
  loading=false;live=null;waitingAfter=null
  if(courseParts(course).length){
   if(waited)activeDrawing?.setStatus('')
   talk()
  }else if(doc.turns.length)showTurn(before>=0?before:lastLesson())
  else home()
  menus()
 }
 live={course,status:'Reading the document and planning the lesson…',abort:()=>{
  if(!active())return
  request++;cancelLookup();native('stop',{job:'lookup'}).catch(()=>{});native('stop',{job:'teach'}).catch(()=>{})
  done()
 }}
 $('home').hidden=true;work.hidden=false;menus()
 if(!existing){
  replaceCanvas();shown=-1
  chart.innerHTML='<div class="oldlesson">'+art('listening')+'<p>Inky is planning the lesson…</p></div>'
  $('source').innerHTML=ic('pdf')+'<span class="short" dir="auto">'+safe(session.name)+'</span>'
 }
 talk()
 if(narrator===2&&reader(course.language))native('localWarm').catch(()=>{})
 try{
  const source=documentReading.index(session.pages)
  if(!source)base.pages=session.pages
  if(!existing){
   const plan=await documentReading.plan({...base,online:lookupMode!=='off'},source,active,status=>{
    live.status=status
    const heading=chart.querySelector('.oldlesson p')
    if(heading)heading.textContent=status
    talk()
   })
   if(!active())return
   course.title=plan.title;course.topics=plan.topics
   const heading=chart.querySelector('.oldlesson p')
   if(heading)heading.textContent=course.title+' · '+course.topics.length+' topics' 
  }
  const outline=course.topics.map(t=>t.question)
  for(let i=courseParts(course).length;i<outline.length;i++){
   live.status='Preparing topic '+(i+1)+' of '+outline.length+'…'
   talk()
   const previous=courseParts(course).at(-1)
   const section={index:i,outline,goal:course.topics[i].goal,intro:!!course.topics[i].intro,previous:previous?.answer||''}
   const input=source?{...base,...documentReading.select(source,question,course.topics[i])}:base
   const background=await backgroundFor(input,active,course.topics[i])
   if(!active())return
   const reply=await native('teach',{...input,section,...(background?{background}:{})})
   if(!active())return
   if(!reply.unit?.drawing&&!reply.lesson?.scenes?.length)throw Error('Topic '+(i+1)+' has no playable explanation.')
   const turn={courseId:course.id,part:i,question:i?'':question,lang:course.language,audio:[],answer:reply.answer||reply.lesson?.summary||''}
   if(!i)turn.course=course
   if(background)turn.background=background
   if(reply.unit){turn.unit=reply.unit;turn.boardRequest=reply.boardRequest}
   else{turn.lesson=reply.lesson;turn.sketch=base.model===QWEN}
   session.turns.push(turn)
   Object.assign(session,{date:Date.now(),model:base.model,lang:course.language,depth:course.depth})
   if(!i){
    if(!question&&!session.name.replace(/[\s\uFFFC]/g,''))session.name=course.title
    draft=null;$('paste').value='';if($('question').value.trim()===question)$('question').value=''
   }
   if(!i||waitingAfter===previous||existing){
    showTurn(session.turns.length-1,true)
    existing=null
   }else{talk();prepareNextRecording()}
   await native('save',session)
   if(!active())return
  }
  done()
 }catch(e){
  if(!active())return
  const partial=courseParts(course).length>0
  done()
  if(partial)notice(err(e)+' Use Continue to retry this topic.',10000)
  else errorPanel(err(e))
 }
}
