// Looks for the reader's picture on the web, to say what it is and where it is
// from. Every search is asked for first, because the picture goes to Google.
let pictureAsk=null,pictures={ready:false,used:0,free:1000}
const pictureStatus=()=>native('pictureStatus').then(s=>{pictures=s}).catch(()=>{})
const foundPicture=session=>session.turns.findLast(t=>t.picture)?.picture
const canFindPicture=()=>!!doc?.image&&!!doc.turns.length&&!live&&!foundPicture(doc)
function offerPicture(){
 pictureAsk={doc,unsure:false}
 pictureStatus().then(()=>{if(pictureAsk?.doc===doc)talk()})
}
// The question before a search, as the last thing in the conversation.
function askPicture(){
 if(live||!pictureAsk||pictureAsk.doc!==doc)return
 const {unsure}=pictureAsk,paid=pictures.used>=pictures.free,box=document.createElement('div')
 box.className='askLookup askPicture'
 box.innerHTML='<strong></strong><small></small><button class="primary"></button><button></button>'
 const [title,note,yes,no]=box.children
 const close=()=>{pictureAsk=null;talk()}
 if(!pictures.ready){
  title.textContent='Picture search needs a Google key'
  note.textContent='You make it once, in your own Google account. The first '+pictures.free.toLocaleString()+' searches a month are free.'
  yes.textContent='Add a key';no.textContent='Not now'
  yes.onclick=async()=>{pictureAsk=null;if(folded)await unfold();else talk();lookupSettings();$('googleKey')?.focus()}
  no.onclick=close
 }else{
  title.textContent=unsure?'Inky isn’t sure what this is. Look for it on the web?':'Look for this picture on the web?'
  note.textContent='Only the picture is sent, to Google. '+(paid?'Your '+pictures.free.toLocaleString()+' free searches this month are used up. This one costs about $0.0035.':'')
  yes.textContent=paid?'Search anyway':'Search'
  no.textContent=unsure?'Just draw it':'Not now'
  yes.onclick=()=>submit('Look for this picture on the web',doc,{picture:{paid}})
  no.onclick=()=>{if(!unsure)return close();pictureAsk=null;submit(doc.turns[0].question===plainSnip?'Draw what you see':'Draw your answer',doc,{visual:true})}
 }
 hist.append(box)
}
const openSite=page=>native('openReference',{provider:'Web',url:page.url}).catch(e=>notice(err(e)))
// Where the picture was found. The addresses are Google's, never the teacher's.
function addFound(el,found){
 if(!found)return
 const row=document.createElement('div');row.className='foundOn'
 if(!found.pages?.length){
  // A box that cuts into the picture, or takes in what is around it, hides it from Google.
  row.textContent=(found.status==='empty'?'Google found nothing like this picture.':'Google found similar pictures, but no page with this one.')+(doc?.highlight?.snip?' A box right along the picture’s edges finds more.':'')
  el.append(row);return
 }
 row.append(found.pages[0].same?'This picture is on ':'A part of it is on ')
 // The best page of each site.
 const sites=found.pages.filter((p,i,all)=>all.findIndex(q=>q.site===p.site)===i)
 for(const page of sites.slice(0,3)){
  const b=document.createElement('button');b.className='source';b.textContent=page.site+' ↗';b.title=page.title
  b.onclick=()=>openSite(page);row.append(b)
 }
 el.append(row)
 const all=document.createElement('button');all.className='source'
 all.innerHTML=ic('globe')+' Found on the web · '+found.pages.length
 all.onclick=()=>{
  panel('Found on the web','<p class="sub">Google found these pages with your picture. They are separate from your document.</p><div id="foundList"></div>')
  for(const page of found.pages){
   const item=document.createElement('article')
   item.innerHTML='<small>'+safe(page.site)+(page.same?' · same picture':' · part of the picture')+'</small><strong dir="auto">'+safe(page.title)+'</strong><button>Open page ↗</button>'
   item.querySelector('button').onclick=()=>openSite(page)
   $('foundList').append(item)
  }
 }
 el.querySelector('.links').append(all)
}
// The key and this month's count, in the panel for online references.
function pictureSettings(){
 const box=document.createElement('section');box.className='keySettings'
 const draw=()=>{
  box.innerHTML='<strong>Picture search</strong><p class="sub">'+(pictures.ready?'Uses your Google Cloud Vision key, which is kept encrypted on this computer. '+pictures.used.toLocaleString()+' of '+pictures.free.toLocaleString()+' free searches used this month on this computer.':'Finds web pages that show the same picture. Paste a Google Cloud Vision API key. It is kept encrypted on this computer. The first '+pictures.free.toLocaleString()+' searches a month are free.')+' Inky asks before every search.</p><input class="field" id="googleKey" type="password" autocomplete="off" spellcheck="false" aria-label="Google API key" placeholder="'+(pictures.ready?'Key saved · paste a new one to replace it':'API key')+'"><p class="warn" id="googleError" hidden></p><button class="primary" id="googleSave">Save key</button>'+(pictures.ready?' <button id="googleRemove" class="remove">Remove key</button>':'')
  const get=id=>box.querySelector('#'+id)
  get('googleSave').onclick=async()=>{
   const button=get('googleSave');button.disabled=true;button.textContent='Checking…';get('googleError').hidden=true
   try{pictures=await native('pictureSave',{key:get('googleKey').value});draw();notice('Picture search is ready.')}
   catch(e){button.disabled=false;button.textContent='Save key';get('googleError').textContent=err(e);get('googleError').hidden=false}
  }
  if(pictures.ready)get('googleRemove').onclick=async()=>{pictures=await native('pictureRemove');draw();notice('The Google key was removed from this computer.')}
 }
 draw();pictureStatus().then(()=>{if(!box.querySelector('#googleKey').value)draw()})
 return box
}
