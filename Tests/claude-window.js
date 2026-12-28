// Claude as the teacher, with a stand-in for Claude Code. Run by Tests/claude.sh.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const until=async fn=>{
 for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,30))}
 throw Error('Timed out: '+fn+' '+$('toast').textContent+$('panel').textContent.slice(0,200))
}
const handler=window.webkit.messageHandlers.sketchling,send=handler.postMessage.bind(handler),taught=[]
handler.postMessage=async message=>{
 if(message.action==='account')return {signedIn:false}
 if(message.action==='teach')taught.push(message.data)
 return send(message)
}
// No voice requests, even if the Mac is also signed in to Codex.
listenTo=()=>{};speakBoard=()=>{}
await until(()=>!loading&&claude.installed)
narrator=2;cloned={voices:[],chosen:''}
const [OPUS,SONNET,HAIKU]=CLAUDE
const words='The server keeps a session record. The browser keeps a cookie with only the session id. Signing out deletes the record on the server.'
const ask=(question,more={})=>send({action:'teach',data:{model:OPUS,language:'US English',depth:'Quick',mode:'board',pages:[words],question,...more}})
const fails=async promise=>{try{await promise}catch(e){return err(e)}throw Error('This should have failed')}

// The app never picks Claude by itself, also not when the ChatGPT sign-in is lost.
for(const before of ['','gpt-6-luna']){model=before;await connect();check(model===''&&!ready()&&models.join()===[...CLAUDE,QWEN].join(),'Picked by itself: '+model)}
model=QWEN;$('dialect').click();[...$('menu').querySelectorAll('button')][0].click()
check(model===QWEN&&$('toast').textContent.includes('Pick a ChatGPT or Claude model'),'Language: '+model+$('toast').textContent)
model='';await connect();[...$('connect').querySelectorAll('button')].find(b=>b.textContent==='Use Claude').click()
await until(()=>ready()&&(!window.sketchlingHost||!signin.shown()))
check(model===OPUS&&ready()&&$('connect').textContent.startsWith('Explain sends your document to Claude.'),'Start page: '+$('connect').textContent)
await connect();check(model===OPUS,'Forgot the choice')

// A whole lesson through the app, in a language Qwen does not teach.
lang=0;teachingMode='board'
submit('Why does an old cookie stop working?',{id:crypto.randomUUID(),turns:[],name:'Sessions',pages:[words]})
await until(()=>doc?.turns.length===1&&!live)
check(activeDrawing&&doc.turns[0].unit.title==='Why an old cookie stops working'&&doc.model===OPUS&&taught[0].language.includes('Egyptian'),'Board lesson: '+$('toast').textContent)
// Words first for a snip, with the picture, then the drawing.
const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300
const snip={image:canvas.toDataURL('image/jpeg'),highlight:{snip:true,text:'',from:'selection'}}
const said=await send({action:'explain',data:{model:HAIKU,language:'US English',depth:'Quick',pages:[words],...snip}})
check(said.answer==='Signing out deletes the record, so the cookie opens nothing.'&&said.unsure===true,'Words: '+JSON.stringify(said))
check((await ask('Draw it',{model:HAIKU,small:true,told:said.answer,...snip})).unit,'Small drawing')

// Trouble on the way.
const fixed=await ask('TRY fix');check(fixed.unit&&fixed.sentBack.length===1,'Not corrected: '+JSON.stringify(fixed.sentBack))
const facts=await ask('TRY facts')
check(facts.unit.script[2].say==='Signing out deleted the record, and the cookie stayed.'&&!facts.unit.facts.missed&&!facts.unit.facts.wrong.length&&facts.unit.facts.claims>3,'Fact check: '+JSON.stringify([facts.unit.facts,facts.sentBack,facts.unit.script]))
check((await ask('TRY again')).unit,'A form that was not filled in')
const limit=await fails(ask('TRY limit'));check(/limit is used up until .*\d/.test(limit),'Limit: '+limit)
check((await fails(ask('TRY error')))==='Claude: API Error: something broke','Error')
check((await fails(ask('TRY stop'))).includes('stopped before it answered'),'Stopped')
const waiting=fails(ask('TRY wait'));await new Promise(r=>setTimeout(r,700));await native('stop',{job:'teach'})
check((await waiting)==='Cancelled.','Cancelling')
const plan=await ask('Teach this document.',{plan:true})
check(plan.topics.length===2&&plan.topics[0].intro,'Outline: '+JSON.stringify(plan))

// Chapters: a rejected one is corrected, and every accepted one shows at once.
teachingMode='chapters';lang=2;const shownAt=[]
const receive=window.nativeEvent;window.nativeEvent=e=>{if(e.lesson)shownAt.push(e.lesson.scenes.length);return receive(e)}
submit('Why?',{id:crypto.randomUUID(),turns:[],name:'Sessions',pages:[words]})
await until(()=>doc?.turns.length===1&&!live)
check(shownAt.join()==='3,6'&&doc.turns[0].lesson.scenes.length===6&&doc.turns[0].answer.startsWith('The record is gone'),'Chapters: '+shownAt+' '+$('toast').textContent+JSON.stringify(doc.turns[0]).slice(0,200))
stopEleven();pauseLesson()

// Quick lessons must finish after just one chapter, including in Arabic.
for(const [teacher,language] of [[HAIKU,0],[SONNET,2]]){
 model=teacher;lang=language;depth=0;shownAt.length=0
 await submit('Teach this document.',{id:crypto.randomUUID(),turns:[],name:'Sessions',pages:[words]})
 const turn=doc?.turns[0]
 check(shownAt.join()==='3'&&turn?.lesson?.chapters.length===1&&!turn.lesson.pending&&!turn.lesson.interrupted&&turn.answer,teacher+' Quick: '+shownAt+' '+$('panel').textContent)
 stopEleven();pauseLesson()
}

$('model').click();check($('menu').textContent.includes('Claude Sonnet 5.6')&&!$('menu').textContent.includes('Add Claude'),'Menu: '+$('menu').textContent);hideMenu()
profile();await until(()=>$('panel').textContent.includes('reader@'));check($('panel').textContent.includes('reader@example.org · Pro plan'),'Settings: '+$('panel').textContent)
await new Promise(r=>setTimeout(r,300))
return 'claude ok: board, chapters, snip, outline, limit, cancel'
