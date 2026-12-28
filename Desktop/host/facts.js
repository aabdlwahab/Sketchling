// What a finished board says, read again next to the original document. The
// engine decides what to ask and what follows from the answers, see
// Engine/src/board/facts.rs. Sources/Board.swift does the same in the first app.
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {isDeepStrictEqual}=require('node:util')
const {str,isObject,extractJSON}=require('./problem.js')
const Engine=require('./engine.js'),look=require('./check.js')
const {isOpening,openingNote,asked}=require('./plan.js'),{isSnip}=require('./highlight.js'),lookup=require('./lookup.js'),pictures=require('./pictures.js')

// What a board is compared with, or null when there is nothing to read. `gentle`
// says that only a contradiction counts, because the teacher knew more than
// these words.
function evidence(input){
  let pages=input.original||input.pages||[]
  const selected=input.highlight?.from==='selection'
  if(isSnip(input)){
    // Words the computer read in a picture can be wrong. They prove nothing against it.
    if(selected)return null
    pages=pages.map((page,i)=>i===input.highlight.own?'':page)
    if(!pages.some(page=>page.trim()))return null
  }
  return {pages,gentle:isOpening(input)||selected||!!str(input.image)}
}

// The teacher words what is wrong or missing again, and only better words are
// kept. What is still wrong after two rounds comes off the board. The lesson is
// never lost: without an answer in time it plays as it is, unchecked.
// A checker answers questions, `together` at a time: answer(rules,questions)
// gives one text for each, or null where there was no answer.
module.exports=async function confirm(board,input,checker,ask,compile){
  const source=evidence(input)
  if(process.env.SKETCHLING_FACTS==='off'||!source)return board
  // Next to the small panel the reader waits for the drawing.
  const log=[...board.sentBack||[]],began=Date.now(),limit=input.small===true?30000:90000,late=()=>Date.now()-began>limit
  let best=board,result={}
  const list=key=>result[key]||[]
  // The new board, or null when it would lose the drawing or make it less clear.
  // Clear drawings matter less than wrong statements, but more than open ones.
  const checked=async request=>{
    const unit=compile(request)
    if(!unit||!unit.drawing&&best.unit.drawing)return null
    const notes=[...await look(unit),...(isOpening(input)?[openingNote(unit)].filter(Boolean):[])]
    if(notes.some(n=>n.startsWith('the drawing cannot be opened'))||!list('wrong').length&&notes.length>(best.drawingNotes||[]).length)return null
    return {unit,boardRequest:request,answer:str(unit.answer),drawingNotes:notes}
  }
  // One new sentence that does not fit the board must not cost the others.
  const fitting=async next=>{
    const all=await checked(next)
    if(all)return all
    let board=best.boardRequest,found=null
    if(board.steps?.length!==next.steps?.length)return null
    const use=async one=>{
      if(isDeepStrictEqual(one,board))return
      const works=await checked(one)
      if(works)[found,board]=[works,one]
    }
    for(const i of board.steps.keys())await use({...board,steps:board.steps.with(i,next.steps[i])})
    for(const key of ['answer','views'])await use({...board,[key]:next[key]})
    return found
  }
  try{
    const rules=readFileSync(join(__dirname,'../app/ui/fact-check.md'),'utf8')
    const facts=Engine.facts({pages:source.pages,question:asked(input),goal:str(input.section?.goal),background:lookup.excerpts(input)+'\n'+pictures.words(input),gentle:source.gentle,together:checker.together})
    // The engine asks until it has a result.
    const settle=async message=>{
      let reply=facts.submit(message)
      while(reply.questions)reply=facts.submit({answers:late()?[]:await checker.answer(rules,reply.questions)})
      return reply.result||{}
    }
    result=await settle({unit:board.unit,board:board.boardRequest})
    for(let round=0;round<3;round++){
      const wrong=list('wrong')
      if(!wrong.length&&(round||!list('open').length))break
      let next
      if(round<2){
        const fix=result.fix
        if(!fix||late())continue
        log.push({about:'document',problems:[...wrong,...list('open')].map(c=>`${c.text} | ${c.part} | ${c.quote??'not found'}`)})
        const changes=extractJSON(await ask(fix.text,round+1,fix.form).catch(()=>'')||'')
        if(!isObject(changes))continue
        next=await settle({changes})
        if(!next.kept)continue
      }else next=await settle({drop:true})
      const better=next.board&&await fitting(next.board)
      if(!better)continue
      best={...best,...better}
      result=await settle({unit:better.unit,board:better.boardRequest})
    }
  }catch(e){console.error('Sketchling fact check:',e.message)}
  const facts={claims:result.claims??0,missed:result.missed??1,open:list('open').map(c=>str(c.part)),wrong:list('wrong').map(({part,quote,page})=>({part,quote,page}))}
  return {...best,unit:{...best.unit,facts},sentBack:log,checkSeconds:Math.round((Date.now()-began)/1000)}
}
