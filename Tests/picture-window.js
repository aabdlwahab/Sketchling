// Picture search with a stand-in for Google and a fixed teacher. Run by Tests/picture.sh.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const until=async fn=>{
 for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,30))}
 throw Error('Timed out: '+fn+' '+$('toast').textContent+$('panel').textContent.slice(0,200))
}
const sample=SketchlingExamples.examples.pump,handler=window.webkit.messageHandlers.sketchling,send=handler.postMessage.bind(handler)
const asked=[],searches=[],opened=[];let unsure=true
handler.postMessage=async message=>{
 const {action,data}=message
 if(action==='account')return {signedIn:false}
 if(action==='pictureSearch')searches.push(Object.keys(data).sort().join())
 if(action==='openReference'){opened.push(data.url);return send(message)}
 if(action==='explain'){asked.push(['explain',data]);return data.picture?{answer:'It is the Antikythera mechanism.',unsure:true}:{answer:'It is an old device.',unsure}}
 if(action!=='teach')return send(message)
 asked.push(['teach',data])
 return {unit:await send({action:'compileDrawing',data:{request:sample.request}}),answer:'x',boardRequest:sample.request}
}
const original=window.Audio
window.Audio=function(...a){const x=new original(...a);x.muted=true;return x}
await until(()=>!loading)
lang=2;model=QWEN;narrator=2;cloned={voices:[],chosen:''}
const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=480
canvas.getContext('2d').fillRect(20,20,200,60)
const image=canvas.toDataURL('image/jpeg')
const snip=()=>({id:crypto.randomUUID(),turns:[],name:'Private notes',pages:[''],image,highlight:{snip:true,text:'',from:'selection',app:'Photos'}})
const card=()=>$('history').querySelector('.askPicture')
// Without a key nothing is offered by itself, and the button leads to the settings.
await until(()=>pictures.free===1000)
check(pictures.ready,'The test key is missing')
await native('pictureRemove');await pictureStatus()
check(!pictures.ready,'Removed key is still there')
let refused='';try{await native('pictureSearch',{image})}catch(e){refused=err(e)}
check(refused.includes('needs a Google key'),'Searched without a key: '+refused)
submit('Explain this part',snip());await until(()=>doc?.turns.length===1&&!live)
check(!card()&&asked.map(a=>a[0]).join()==='explain,teach','Offered a search without a key')
;[...$('history').querySelectorAll('.links button')].find(b=>b.textContent.includes('Look for this picture')).click()
await until(card);check(card().textContent.includes('needs a Google key'),'No way to add a key')
card().querySelector('button').click();await until(()=>$('googleKey'))
const settings=$('googleKey').closest('section')
$('googleKey').value='a-wrong-key-1234567890';$('googleSave').click()
await until(()=>!settings.querySelector('#googleError').hidden)
check(settings.textContent.includes('did not accept the key'),'Wrong key: '+settings.textContent)
$('googleKey').value='a-good-key-12345678901';$('googleSave').click()
await until(()=>pictures.ready);check(settings.textContent.includes('0 of 1,000'),'Checking a key must be free: '+settings.textContent)
closePanel()
// Unsure: words, then the question, and nothing drawn or sent before the answer.
asked.length=searches.length=0
submit('Explain this part',snip());await until(()=>card())
check(!live&&doc.turns.length===1&&asked.length===1&&!searches.length,'Something happened before the answer')
check(card().textContent.includes('isn’t sure')&&card().textContent.includes('Only the picture is sent, to Google')&&!card().textContent.includes('$'),'Card: '+card().textContent)
card().querySelector('button').click()
await until(()=>doc.turns.length===2&&!live)
check(searches.join()==='image,paid','More than the picture went out: '+searches)
const turn=doc.turns[1],pages=turn.picture.pages
check(pages.length===3&&pages[0].title==='The Antikythera mechanism & its gears, 1901'&&pages.at(-1).title==='alert(1)Poster'&&!pages.at(-1).same,'Results: '+JSON.stringify(pages))
check(!JSON.stringify(turn.picture).match(/javascript|192\.168|three|Only the word/),'Unsafe or repeated pages: '+JSON.stringify(pages))
check(asked.slice(1).map(a=>a[0]).join()==='explain,teach'&&asked[1][1].picture.names[0]==='Antikythera mechanism'&&asked[1][1].image===image&&asked[2][1].told.includes('Antikythera'),'The teacher missed the results')
check(turn.answer.includes('Antikythera')&&activeDrawing&&!card(),'The answer after the search')
await until(()=>pictures.used===1)
const row=$('history').querySelector('.foundOn');check(row.textContent.includes('museum.example.org')&&row.querySelectorAll('button').length===2,'Sites: '+row.textContent)
;[...$('history').querySelectorAll('.links button')].find(b=>b.textContent.includes('Found on the web · 3')).click()
check($('foundList').children.length===3&&!$('foundList').querySelector('script,b'),'Page list');closePanel()
check(![...$('history').querySelectorAll('.links button')].some(b=>b.textContent.includes('Look for this picture')),'Offered the same search twice')
for(const url of ['javascript:alert(1)','file:///etc/hosts','http://localhost/x','https://user@example.com/','https://10.0.0.1/']){
 let blocked=false;try{await send({action:'openReference',data:{provider:'Web',url}})}catch{blocked=true}
 check(blocked,'Opened '+url)
}
row.querySelector('button').click();check(opened[0]==='https://museum.example.org/device','Opening a page')
// Later questions still know what was found, without another search.
$('question').value='How old is it?';$('composer').requestSubmit();await until(()=>doc.turns.length===3&&!live)
check(asked.at(-1)[1].picture.pages.length===3&&searches.length===1,'A later question lost the results')
const kept=await send({action:'load',data:{id:doc.id}});check(kept.turns[1].picture.pages.length===3,'Results not saved')
// No: it draws what it sees.
asked.length=0;submit('Explain this part',snip());await until(()=>card())
card().querySelectorAll('button')[1].click();await until(()=>doc.turns.length===2&&!live)
check(searches.length===1&&asked.map(a=>a[0]).join()==='explain,teach'&&activeDrawing,'Just draw it: '+asked.map(a=>a[0]))
// A question of the reader's own is the one that is answered after a search.
asked.length=0;submit('Who made this?',snip());await until(()=>card())
card().querySelector('button').click();await until(()=>doc.turns.length===2&&!live)
check(asked[1][1].asked==='Who made this?'&&asked[1][1].question.startsWith('Who made this? Use what')&&searches.length===2,'The search forgot the question')
// Sure: drawn at once, and the reader can still ask for a search.
unsure=false;submit('Explain this part',snip());await until(()=>doc.turns.length===1&&!live)
check(!card()&&canFindPicture(),'Asked although it was sure')
// The free searches are used up: the price is on the card, and the app holds the line.
pictures={...pictures,used:1000};pictureAsk={doc,unsure:false};talk()
check(card().textContent.includes('$0.0035')&&card().querySelector('button').textContent==='Search anyway','No price: '+card().textContent)
await new Promise(r=>setTimeout(r,300))
return 'picture search ok: asks first, sends only the picture, safe links, '+(await native('pictureStatus')).used+' counted'
