// Claude, through the Claude Code program the reader installed and signed in
// to. Sketchling runs it as it is, without tools, and never sees the sign-in.
const {mkdirSync,mkdtempSync,rmSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir,userInfo}=require('node:os')
const {execFile}=require('node:child_process')
const {Problem,str,isObject}=require('./problem.js'),{find,Conversation}=require('./program.js')
const Engine=require('./engine.js'),author=require('./board.js'),prompts=require('./prompts.js'),highlight=require('./highlight.js')
const {LessonPlan,isOpening,chapterNote}=require('./plan.js')
// The names in lesson.js, and what Claude Code calls these models.
const models={'Claude Opus 5.6':'claude-opus-5-6','Claude Sonnet 5.6':'claude-sonnet-5-6','Claude Haiku 5.5':'claude-haiku-5-5'}
const program=()=>find('claude',{chosen:process.env.SKETCHLING_CLAUDE,npm:'@anthropic-ai/claude-code'})
// Always the same empty folder, so Claude Code has nothing of the reader's around it.
function folder(){
  let user='';try{user=String(userInfo().uid)}catch{}
  const path=join(tmpdir(),'Sketchling-Claude'+(process.platform==='linux'?'-'+user:''))
  mkdirSync(path,{recursive:true,mode:0o700})
  return path
}
// Claude Code keeps every account in a folder of its own. Without one it is the
// account that the reader's own Claude Code uses.
const settings=(found,home)=>({...process.env,...found.env,...(home?{CLAUDE_CONFIG_DIR:home}:{})})
// Whether Claude Code is there and who is signed in. It answers without the network.
function status(home){
  const found=program()
  if(!found)return Promise.resolve({installed:false,ready:false})
  return new Promise(done=>{
    const child=execFile(found.command,[...found.args,'auth','status'],{cwd:folder(),env:settings(found,home),timeout:10000,windowsHide:true},(error,out)=>{
      if(error&&typeof error.code==='string')return done({installed:false,ready:false})
      let said={};try{said=JSON.parse(out)}catch{}
      done({installed:true,ready:said.loggedIn===true,email:str(said.email),plan:said.authMethod==='claude.ai'?str(said.subscriptionType):''})
    })
    child.stdin?.end()
  })
}
function until(date){
  if(date<=new Date())return ''
  const today=date.toDateString()===new Date().toDateString()
  return ' until '+date.toLocaleString(undefined,{...(today?{}:{month:'short',day:'numeric'}),hour:'numeric',minute:'2-digit'})
}

class Claude{
  constructor({read,home}){this.read=read;this.home=home;this.helpers=new Set()}
  static handles(input){return Object.hasOwn(models,str(input.model))}
  static status(home){return status(home)}
  static program(){return program()}
  cancel(reason){this.stopped??=reason||'Cancelled.';this.talk?.cancel(reason);for(const h of this.helpers)h.cancel(reason)}
  finish(){this.talk?.finish();for(const h of this.helpers)h.finish();if(this.papers)rmSync(this.papers,{recursive:true,force:true,maxRetries:3})}
  start(input,instructions,form,seconds=900){
    const found=program()
    if(!found)throw new Problem('Install Claude Code and sign in to it, then try again.')
    if(this.stopped)throw new Problem(this.stopped)
    let told=['--system-prompt',instructions]
    // Windows allows 32,767 characters for a whole command, less than the instructions and the form need.
    if(process.platform==='win32'){
      this.papers=mkdtempSync(join(tmpdir(),'sketchling-'))
      told=['--system-prompt-file',join(this.papers,'teacher.md')]
      writeFileSync(told[1],instructions)
    }
    this.talk=new Conversation(found,['-p','--input-format','stream-json','--output-format','stream-json','--verbose','--model',models[input.model],'--effort','low',
      '--tools','','--strict-mcp-config','--safe-mode','--disable-slash-commands','--no-session-persistence',...told,...(form?['--json-schema',form]:[])],
      {cwd:folder(),env:{...settings(found,this.home),CLAUDE_CODE_MAX_RETRIES:'3'},seconds, // The reader is waiting.
        late:'Claude did not respond in time. Please try again.',silent:'Claude Code stopped before it answered. Open it once in a terminal to check that it works.'})
  }
  // Sends one message and waits for the answer: the filled form, or else the words.
  async say(text,input={}){
    const start='data:image/jpeg;base64,',content=[{type:'text',text}]
    if(str(input.image).startsWith(start))content.unshift({type:'image',source:{type:'base64',media_type:'image/jpeg',data:input.image.slice(start.length)}})
    this.talk.write(JSON.stringify({type:'user',message:{role:'user',content}}))
    for(;;){
      let message;const line=await this.talk.line()
      try{message=JSON.parse(line)}catch{continue}
      const limit=message.rate_limit_info
      // When the plan's limit opens again, once Claude Code said it is reached.
      if(limit)this.opens=limit.status==='rejected'?new Date((limit.resetsAt||0)*1000):null
      if(message.type!=='result')continue
      const words=str(message.result)
      // It tried several times to fill in the form. The lesson checks ask once more.
      if(message.subtype==='error_max_structured_output_retries')return {words:'',form:null}
      if(message.is_error===true){
        if(this.opens)throw new Problem(`Your Claude plan's limit is used up${until(this.opens)}. Pick another model, or wait.`)
        throw new Problem(words?'Claude: '+words.slice(0,300):'Claude could not answer. Try again.')
      }
      return {words:words.trim(),form:isObject(message.structured_output)?message.structured_output:null}
    }
  }
  // One question with a form of its own. A conversation keeps the form it was
  // started with, so this takes a new one.
  async once(model,instructions,{text,form}){
    if(this.stopped)throw new Problem(this.stopped)
    const helper=new Claude({read:this.read,home:this.home})
    this.helpers.add(helper)
    try{
      helper.start({model},instructions,form,75)
      const reply=await helper.say(text)
      return reply.form?JSON.stringify(reply.form):reply.words
    }finally{this.helpers.delete(helper);helper.finish()}
  }
  static check(input){if(!input.language||!input.depth)throw new Problem('Choose the model and teaching language first.')}

  // A few sentences about the highlighted words. The drawing comes after.
  async explain(input){
    Claude.check(input)
    this.start(input,highlight.instructions(input))
    const {words}=await this.say(highlight.prompt(input,input.language),input)
    if(!words)throw new Problem('Claude returned nothing. Try again.')
    return highlight.reply(words)
  }
  // One Board lesson turn, or the plan of a long lesson.
  async teachBoard(input){
    Claude.check(input)
    const written=async(text,input)=>{const reply=await this.say(text,input);return reply.form?JSON.stringify(reply.form):reply.words}
    const plan=LessonPlan.from(input)
    if(plan){
      this.start(input,plan.instructions,plan.schema)
      return plan.read(await written(plan.prompt,input))
    }
    const level=prompts.level(input,'deep')
    const instructions=this.read('board-teacher.md')
    this.start(input,instructions,highlight.form(Engine.boardForm(level),input))
    // All questions of a round in one go, because they count toward the reader's plan.
    const answer=async(rules,questions)=>{
      const replies=[]
      for(const q of questions)replies.push(await this.once(input.model,rules,q).catch(()=>null))
      return replies
    }
    const first=prompts.board(input,input.language,level)
    let lesson=''
    return author(input,level,'pick another model',{together:1,answer},async(fix,_,form)=>{
      if(fix&&form)return this.once(input.model,instructions,{text:`${first}\nYour lesson:\n${lesson}\n\n${fix}`,form})
      return lesson=fix?await written(fix):await written(first,input)
    })
  }
  // One Chapters lesson turn. Every reply is one chapter for show_steps or the
  // closing words. The engine checks a chapter, and the page gets it at once.
  async teach(input,progress){
    Claude.check(input)
    const level=prompts.level(input,'quick'),engine=Engine.lesson(level),[tool]=Engine.tools()
    this.start(input,this.read('teacher.md')+`

How you call show_steps here: put its arguments in the field chapter of your reply, one chapter in each reply. The next message brings its result. ${tool.description||''}
When all planned chapters are accepted, or when a follow-up needs no drawing, reply with the field answer alone: the short written answer.`,
      JSON.stringify({type:'object',additionalProperties:false,properties:{chapter:tool.inputSchema,answer:{type:'string',description:'The closing words.'}}}))
    // A first lesson or a quick action must be drawn; a simple follow-up may be text only.
    let missing=input.followUp!==true||input.visual===true?'Send chapter 1 with the outline.':null
    let introChecks=isOpening(input)?2:0,failures=0,lesson,answer=''
    let reply=await this.say(prompts.chapters(input,input.language,level),input)
    for(;;){
      let next
      const chapter=reply.form?.chapter
      if(isObject(chapter)){
        const note=introChecks>0&&chapterNote(chapter)
        if(note)introChecks--
        const result=note?{error:note}:engine.submit(chapter)
        if(result.ok&&result.result){
          failures=0;missing=result.result.next||null;lesson=result.lesson
          if(lesson)progress(lesson)
          next='Result of show_steps: '+JSON.stringify(result.result)+(missing?'':'\nReply with the closing answer now.')
        }else{
          failures++
          next=`show_steps rejected this chapter: ${result.error||'unknown problem'}. Send the whole corrected chapter.`
        }
      }else{
        answer=reply.form?.answer??reply.words
        if(!missing)break
        failures++
        next=`Continue the lesson. ${missing} Send only the missing chapter with two different diagram kinds and an illustration.`
      }
      if(failures>=4){
        if(!lesson)throw new Problem("Inky couldn't draw the first chapter. Try again, or pick another model.")
        lesson={...lesson,pending:false,interrupted:true}
        break
      }
      // The drawing is already on the canvas, so a failed closing answer must not lose it.
      try{reply=await this.say(next)}catch(e){if(!lesson||missing||this.stopped)throw e;break}
    }
    if(!lesson&&!answer)throw new Problem('Claude returned nothing. Try again.')
    return {answer,...(lesson?{lesson}:{})}
  }
}
module.exports=Claude
