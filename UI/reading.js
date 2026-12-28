// Bound the source portion of a single model request. The library always
// owns the full, unmodified pages. All spans below refer back to those pages.
const documentReading=(()=>{
 const budget=96*1024,encoder=new TextEncoder(),cache=new WeakMap()
 const cost=text=>encoder.encode(text).length+32 // includes room for a page label
 function batches(items){
  const groups=[]
  let size=0
  for(const item of items){
   if(!groups.length||size+item.size>budget){groups.push([]);size=0}
   groups.at(-1).push(item);size+=item.size
  }
  return groups
 }
 function index(pages){
  if(cache.has(pages))return cache.get(pages)
  const parts=[],buffer=new Uint8Array(8192)
  pages.forEach((page,p)=>{
   for(let start=0;start<page.length;){
    // encodeInto stops before a partial Unicode code point. Prefer a nearby
    // paragraph or word boundary, even in a single unpaginated paste.
    const {read}=encoder.encodeInto(page.slice(start,start+buffer.length),buffer)
    let end=start+read
    if(end<page.length){
     const last=page.slice(start+Math.floor(read*.65),end)
     const split=last.lastIndexOf('\n')+1||last.lastIndexOf(' ')+1
     if(split)end-=last.length-split
    }
    const text=page.slice(start,end)
    parts.push({i:parts.length,p,start,end,text,size:cost(text)})
    start=end
   }
  })
  const groups=batches(parts)
  let result=null
  // A run of blank pages or PDF padding can fill a batch. Keep it in the
  // original, but never send an empty request to the teacher.
  if(groups.length>1){
   for(const part of parts)part.blank=!part.text.trim()
   const readable=groups.filter(group=>group.some(part=>!part.blank))
   if(readable.length)result={parts,groups:readable,count:pages.length,pages}
  }
  cache.set(pages,result)
  return result
 }
 // Retaining blank slots means the model, board quote checker, saved source
 // links and chapter player all use exactly the same original page numbers.
 function original(source,parts){
  const pages=Array(source.count).fill('')
  let previous
  for(const part of parts){
   if(previous?.p===part.p&&previous.end!==part.start)pages[part.p]+='\n[…]\n'
   pages[part.p]+=part.text
   previous=part
  }
  return pages
 }
 async function plan(base,source,active,progress){
  if(!source)return native('teach',{...base,plan:true})
  let groups=source.groups,merging=false
  for(;;){
   const notes=[]
   for(const [i,group] of groups.entries()){
    if(!active())return
    progress((merging?'Combining notes ':'Reading section ')+(i+1)+' of '+groups.length+'…')
    const pages=merging?group.map(n=>n.text):original(source,group)
    const reply=await native('teach',{...base,pages,plan:true,reading:true,indexed:merging,online:false})
    if(!active())return
    if(!reply.notes?.trim()||cost(reply.notes)>budget/2)throw Error('Could not read section '+(i+1)+'.')
    notes.push({text:reply.notes,size:cost(reply.notes),first:group[0].first??group[0].i,last:group.at(-1).last??group.at(-1).i})
   }
   groups=batches(notes)
   if(groups.length===1){
    progress('Planning the lesson across all sections…')
    const outline=await native('teach',{...base,pages:notes.map(n=>n.text),plan:true,indexed:true})
    for(const topic of outline.topics){
     const note=notes[topic.reading-1]
     if(note)topic.span=[note.first,note.last]
     delete topic.reading
    }
    return outline
   }
   merging=true
  }
 }
 // Prefer the planner's section, plus distinctive words in the question
 // and goal. Explicit page references override the current topic.
 function select(source,question,topic,shownPage,mark){
  const query=(question||'').toLowerCase()
  const context=[topic?.question,topic?.goal].filter(Boolean).join(' ').toLowerCase()
  const references=text=>new Set([...text.matchAll(/(?:\bpage|\bp\.|صفحة)\s*(\d+)/giu)].map(m=>Number(m[1])-1))
  const asked=references(query),pages=asked.size?asked:references(context)
  const terms=text=>text.match(/[\p{L}\p{N}]{3,}/gu)||[]
  const primary=new Set(terms(query)),words=new Set([...primary,...terms(context)])
  const frequency=new Map(),span=topic?.span
  const ranked=source.parts.filter(part=>!part.blank).map(part=>{
   const text=part.text.toLowerCase()
   const matches=[]
   for(const word of words)if(text.includes(word)){
    frequency.set(word,(frequency.get(word)||0)+1)
    matches.push(word)
   }
   return {part,matches}
  })
  for(const row of ranked){
   const {part,matches}=row
   row.score=matches.reduce((sum,w)=>sum+(primary.has(w)?5:1)*Math.log(ranked.length/frequency.get(w)),0)
   if(span&&part.i>=span[0]&&part.i<=span[1])row.score+=4
   if(part.p===shownPage-1)row.score+=1
   if(pages.has(part.p))row.score+=1000
   // The passage the reader highlighted is always in, with its neighbors.
   if(mark?.start!=null&&part.p===mark.page&&part.start<mark.start+mark.length&&part.end>mark.start)row.score+=5000
   if(mark?.own===part.p)row.score+=4000
   if(topic?.intro&&(part.i===0||part.i===ranked.length-1))row.score+=500
  }
  ranked.sort((a,b)=>b.score-a.score)
  const selected=new Set()
  let remaining=budget
  function add(part){
   if(part&&!part.blank&&!selected.has(part)&&part.size<=remaining){selected.add(part);remaining-=part.size}
  }
  // Keep context around the strongest match across a page or chunk break.
  const best=ranked[0].part
  add(best);add(source.parts[best.i-1]);add(source.parts[best.i+1])
  for(const {part} of ranked)add(part)
  // The fact check searches the whole document, not only these passages.
  return {pages:original(source,[...selected].sort((a,b)=>a.i-b.i)),excerpts:true,original:source.pages}
 }
 return {index,plan,select}
})()
