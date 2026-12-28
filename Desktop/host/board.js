// The shared part of a Board lesson. The teachers only differ in how a message
// is sent; the facts and the picture are checked the same way.
const {Problem,str,extractJSON}=require('./problem.js')
const Engine=require('./engine.js'),look=require('./check.js')
const confirm=require('./facts.js')
const {boardContext}=require('./prompts.js'),{isOpening,openingNote,hasMotion}=require('./plan.js')
const message=(title,problems)=>title+'\n'+problems.map(p=>'- '+p).join('\n')+'\nFix every listed problem and return the complete corrected JSON object.'

// `ask` gets null for the first message, or a list of things to fix. Its form is
// null for a whole board. `checker` answers the questions of the fact check.
module.exports=async function author(input,level,giveUp,checker,ask){
  const engine=Engine.board(boardContext(input,level))
  // Why each earlier try was sent back, for the teacher comparison.
  const sentBack=[],keep=process.env.SKETCHLING_KEEP_REPLIES!==undefined
  const note=(about,problems,reply)=>sentBack.push({about,problems,...(keep?{reply}:{})})
  let problems=[],fix=null
  // A board with correct facts whose drawing could be clearer. It is kept,
  // so asking for a better drawing can never lose the lesson.
  let best=null
  for(let attempt=0;attempt<3;attempt++){
    let reply
    try{reply=await ask(fix,attempt,null)}catch(e){if(!best)throw e;break}
    const request=extractJSON(reply)
    if(request){
      const checked=engine.check(request,attempt===2)
      if(checked.ok&&checked.unit){
        const unit=checked.unit,notes=await look(unit),again=!!best
        const opening=isOpening(input)&&openingNote(unit)
        if(opening)notes.unshift(opening)
        // Never show a lesson that the window could not open.
        if(notes.some(n=>n.startsWith('the drawing cannot be opened'))){
          if(again)break
          problems=notes
          note('drawing',notes,reply)
          fix=message('This board could not be opened on screen:',notes)
          continue
        }
        const animated=isOpening(input)&&hasMotion(unit)
        if(!best||notes.length<best.notes.length||notes.length===best.notes.length&&animated&&!best.animated)
          best={notes,animated,board:{answer:str(unit.answer),unit,boardRequest:{...request,composition:'board@1'},repairs:attempt,sentBack:[...sentBack],drawingNotes:notes}}
        // One round for the picture is enough. Waiting longer costs more than it adds.
        // In the small panel the reader is waiting next to the text, so take the first.
        if(!notes.length||again||attempt===2||input.small===true)break
        note('drawing',notes,reply)
        fix=message('The facts are correct. Watching the lesson on screen showed these drawing problems:',notes)
        continue
      }
      problems=checked.problems||['The board could not be verified.']
    }else problems=['The reply was not complete JSON. Return only the board JSON object.']
    if(best)break
    note('facts',problems,reply)
    fix=message('The board checker found these problems:',problems)
  }
  // Also counts a second look that did not turn out better.
  if(best)return confirm({...best.board,sentBack},input,checker,ask,request=>{
    for(const lenient of [false,true]){
      const checked=engine.check(request,lenient)
      if(checked.ok&&checked.unit)return checked.unit
    }
    return null
  })
  if(keep)process.stderr.write(JSON.stringify(sentBack)+'\n')
  throw new Problem(`Inky couldn't build a verified board for this document${problems[0]?` (${problems[0]})`:''}. Try again, or ${giveUp}.`)
}
