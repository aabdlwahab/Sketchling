// A snip from a long document, with a fixed teacher: the picture goes along with
// every question, its words are a page of their own, and the app shows it again.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const until=async fn=>{
 for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,30))}
 throw Error('Timed out: '+fn+' '+$('toast').textContent)
}
const sample=SketchlingExamples.examples.pump,handler=window.webkit.messageHandlers.sketchling,send=handler.postMessage.bind(handler),asked=[]
handler.postMessage=async message=>{
 const {action,data}=message
 if(action==='account')return {signedIn:false}
 if(action==='explain'){asked.push(data);return {answer:'Coral came back.'}}
 if(action==='localSpeak')return {audio:await send({action:'clip',data:{}}),mime:'audio/wav',starts:data.text.split(/\s+/).map((_,i)=>i*.045)}
 if(action!=='teach')return send(message)
 asked.push(data)
 if(data.followUp)return {answer:'By 22 points.',unit:{answer:'By 22 points.',next:[]}}
 const unit=await send({action:'compileDrawing',data:{request:sample.request}})
 return {unit:{...unit,source:{page:2,text:data.pages[1],quote:'34 percent'}},answer:'Coral came back.',boardRequest:sample.request}
}
const original=window.Audio
window.Audio=function(...a){const x=new original(...a);x.muted=true;return x}
await until(()=>!loading)
lang=2;model=QWEN;narrator=2;cloned={voices:['Test'],chosen:'Test'}
const canvas=document.createElement('canvas');canvas.width=300;canvas.height=120
canvas.getContext('2d').fillRect(20,20,200,60)
const image=canvas.toDataURL('image/jpeg')
const filler=n=>Array.from({length:n},(_,i)=>'Harbour note '+i+' says the weather was calm and the boats stayed in.').join('\n')
const before=filler(2600)+'\nThe survey asked how fishers judged the reef.',page=before+'\n'+filler(2600)
const words='Coral cover after the net ban\n12 percent\n34 percent'
const session={id:crypto.randomUUID(),turns:[],name:'Reef report',pages:[page,words],image,
 highlight:{snip:true,text:words,from:'page',app:'Safari',own:1,beside:true,page:0,start:before.length-45,length:45}}
submit('Explain this part',session)
await until(()=>doc?.turns.length===1&&!live)
const [first,drawn]=asked
check(first.image===image&&drawn.image===image,'The teacher did not get the picture')
check(drawn.told==='Coral came back.','The drawing must follow the words')
check(first.excerpts&&first.pages.length===2&&first.pages[1]===words,'The words of the picture were left out')
check(first.pages[0].includes('how fishers judged the reef')&&first.pages[0].length<110000,'The text next to the picture was left out')
check(first.highlight.around.includes('how fishers judged')&&!first.highlight.around.includes('[['),'A place beside the picture is not a passage: '+first.highlight.around.slice(0,80))
const bubble=$('history').querySelector('.bubble')
check(bubble.querySelector('img').src===image&&bubble.textContent==='Explain this part','The question must show the picture')
const link=[...$('history').querySelectorAll('.links .source')].find(b=>b.textContent.includes('Your snip'))
check(link,'The source must be the snip: '+$('history').textContent.slice(0,200))
link.click();check($('panel').textContent.includes('Your snip')&&$('photo').src===image&&$('panel').querySelector('mark').textContent==='34 percent','Source panel')
showSource(0);check($('panel').textContent.includes('Page 1 of 1'),'The snip is not a page of the document');closePanel()
check($('suggestions').textContent.includes('Explain the entire document'),'The whole document can still be explained')
$('question').value='By how much?';$('composer').requestSubmit()
check($('history').textContent.includes('By how much?')&&live,'A question must show while Inky thinks')
await until(()=>doc.turns.length===2&&!live)
check(asked.at(-1).followUp&&asked.at(-1).image===image,'A follow-up lost the picture')
check(!needsPlan(['x'])&&pictureOnly({image})&&!pictureOnly(session),'A picture file has no document around it')
const mark=(extra,pages)=>readState({pages,highlight:{snip:true,...extra}})
check(mark({from:'file',own:12},Array(13).fill('a'))==='✓ Read all 12 pages'&&mark({from:'file',unread:6},Array(300).fill('a'))==='✓ Read 294 of 300 pages'&&mark({from:'selection'},[''])==='Sees only your snip','What was read')
const kept=await send({action:'load',data:{id:session.id}})
check(kept.image===image&&kept.highlight.own===1&&kept.turns.length===2,'Saved lesson lost the snip')
// A question written on the sheet takes the place of the usual one, and is shown.
check(!first.asked&&!bubble.classList.contains('asked'),'Asked something although the reader only pressed Enter')
asked.length=0;submit('Which year was best?',{...session,id:crypto.randomUUID(),turns:[]})
await until(()=>doc.turns.length===1&&!live)
check(asked[0].asked==='Which year was best?'&&asked[1].question==='Which year was best?'&&asked[1].told==='Coral came back.','The question was lost')
check($('history').querySelector('.bubble').classList.contains('asked')&&$('history').querySelector('.bubble').textContent==='Which year was best?','The question must show')
showTurn(0);await new Promise(r=>setTimeout(r,500))
return 'snip ok: picture sent with every question, its words quoted, place found, shown again in the app, own question asked'
