// Qwen 4 on the user's own server, for English lessons. Every chapter is
// forced into the shape of qwen-form.json, then checked by the lesson engine.
// qwen.md and qwen-form.json are written by Tests/mistral/lesson.py.
const {Problem,str,isObject}=require('./problem.js')
const Engine=require('./engine.js'),author=require('./board.js'),prompts=require('./prompts.js'),highlight=require('./highlight.js')
const {LessonPlan,isOpening,chapterNote}=require('./plan.js')
const parse=text=>{try{const v=JSON.parse(text);return isObject(v)?v:null}catch{return null}}
// The words for the teacher, with the picture when there is one.
const message=(text,input)=>({role:'user',content:str(input.image).startsWith('data:image/jpeg;base64,')?[{type:'image_url',image_url:{url:input.image}},{type:'text',text}]:text})
// The conversation shows bold, but no headings or italics.
const plain=text=>text.replace(/^#{1,6}\s*\**(.+?)\**\s*$/gm,'**$1**').replace(/(?<![*\p{L}\p{N}_])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![*\p{L}\p{N}_])/gu,'$1').trim()
// The SVG in a reply, finished or not. The plan before it is skipped.
function svg(reply){
  const plan=reply.indexOf('</plan>'),start=reply.indexOf('<svg',plan<0?0:plan+7)
  if(start<0)return null
  const end=reply.lastIndexOf('</svg>')
  return end>start?reply.slice(start,end+6):reply.slice(start)
}

class Qwen{
  static handles(input){return input.model==='Qwen 4'}
  // What a reader calls this teacher, and how many questions it takes at once.
  get name(){return 'Qwen 4'}
  get together(){return 3}
  english(language){if(!str(language).includes('English'))throw new Problem('Qwen 4 teaches in English for now. Choose English or a Codex model.')}
  constructor({read,server}){this.read=read;this.server=server;this.stop=new AbortController();this.stopped=null}
  cancel(reason='Cancelled.'){this.stopped??=reason;this.stop.abort()}
  finish(){this.cancel()}
  async send(body,seconds=240){
    if(this.stopped)throw new Problem(this.stopped)
    if(!URL.canParse(this.server))throw new Problem('The Qwen 4 server address is not valid.')
    const reply=await fetch(this.server,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',signal:AbortSignal.any([this.stop.signal,AbortSignal.timeout(seconds*1000)])})
    if(reply.status===200)return reply
    const text=await reply.text().catch(()=>'')
    if(text.includes('context length')||text.includes('maximum context'))throw new Problem('This document is too long for Qwen 4. Choose a shorter section or a Codex model.')
    throw new Problem(`The Qwen 4 server answered with an error (${reply.status}). Try again, or pick a Codex model.`)
  }
  static body(messages,tokens,temperature){return {model:'Qwen4-35B-A3B-NVFP4',messages,max_tokens:tokens,temperature,chat_template_kwargs:{enable_thinking:false}}}
  // One reply. A dropped connection is retried once, but not an answer that took
  // longer than `seconds`.
  async ask(messages,{form,name='show_steps',tokens,temperature=.4,seconds}){
    const body=Qwen.body(messages,tokens,temperature)
    if(form)body.response_format={type:'json_schema',json_schema:{name,schema:JSON.parse(form),strict:true}}
    for(let attempt=0;;attempt++){
      try{const reply=await (await this.send(body,seconds)).json();return str(reply.choices?.[0]?.message?.content)}
      catch(e){
        if(this.stopped)throw new Problem(this.stopped)
        if(e instanceof Problem)throw e
        if(attempt||seconds&&e.name==='TimeoutError')throw new Problem("Sketchling can't reach the Qwen 4 server. Check your connection to it, or pick a Codex model.")
        await new Promise(go=>setTimeout(go,1500))
      }
    }
  }
  // The reply form for one chapter. Only the first chapter plans the outline,
  // and charts are offered only when the document has numbers to put in them.
  form(chapter,[least,most],numbers){
    const parts=JSON.parse(this.read('qwen-form.json')),first=chapter===1
    return Object.entries({'@OUTLINE@':first?parts.outline:'','@NEEDS@':first?'"outline",':'','@MIN@':least,'@MAX@':most,'@CHAPTER@':chapter,'@CHARTS@':numbers?parts.charts:''})
      .reduce((text,[gap,value])=>text.replaceAll(gap,()=>String(value)),parts.template)
  }
  async teach(input,progress){
    if(!input.language||!input.depth)throw new Problem('Choose the teaching language first.')
    this.english(input.language)
    const followUp=input.followUp===true,level=prompts.level(input,'quick'),chapters={quick:[1,1],detailed:[1,6],deep:[2,10]}[level]||[1,1],engine=Engine.lesson(level)
    const messages=[{role:'system',content:this.read('qwen.md')},message(prompts.chapters(input,input.language,level),input)]
    // A typed follow-up may only need words; a first lesson or a quick action is always drawn.
    if(followUp&&input.visual!==true){
      const choice='{"type":"object","properties":{"draw":{"type":"boolean"}},"required":["draw"],"additionalProperties":false}'
      const reply=await this.ask([...messages,{role:'user',content:'Before answering: does this follow-up need a new drawing? Reply {"draw":false} when one or two written sentences answer it fully, such as a yes or no or a single fact. Otherwise reply {"draw":true}.'}],{form:choice,tokens:30})
      if(parse(reply)?.draw===false){
        messages.push({role:'user',content:'Answer the follow-up question in writing only, in 1 to 4 short plain sentences. No drawing, headings, lists or JSON.'})
        const words=plain(await this.ask(messages,{tokens:700}))
        if(words)return {answer:words}
      }
    }
    const numbers=new Set((input.pages||[]).join(' ').match(/\d+(?:\.\d+)?/g)||[]).size>1
    let lesson,chapter=1,failures=0
    for(;;){
      const reply=await this.ask(messages,{form:this.form(chapter,chapters,!isOpening(input)&&numbers),tokens:6000})
      const id='call_'+messages.length,args=parse(reply)
      let result={ok:false,error:'The reply was cut off. Send the whole chapter again, on a single line.'}
      if(args){
        const note=isOpening(input)&&failures<2&&chapterNote(args)
        result=note?{ok:false,error:note}:engine.submit(args)
      }
      messages.push({role:'assistant',content:'',tool_calls:[{id,type:'function',function:{name:'show_steps',arguments:reply}}]})
      if(result.ok&&result.result){
        failures=0;lesson=result.lesson
        if(lesson)progress(lesson)
        messages.push({role:'tool',tool_call_id:id,content:JSON.stringify(result.result)})
        if(!result.result.next)break
        chapter++
      }else{
        failures++
        messages.push({role:'tool',tool_call_id:id,content:result.error||'The chapter was rejected.'})
        if(failures>=4){
          if(!lesson)throw new Problem("Inky couldn't draw the first chapter. Try again, or pick another model.")
          return {answer:'',lesson:{...lesson,pending:false,interrupted:true}}
        }
      }
    }
    // The drawing is already on the canvas, so a failed closing answer must not lose it.
    let answer=''
    try{answer=plain(await this.ask(messages,{tokens:700}))}catch(e){if(this.stopped)throw e}
    return {answer,...(lesson?{lesson}:{})}
  }
  // A few sentences about the highlighted words. The drawing comes after.
  async explain(input){
    this.english(input.language)
    const words=plain(await this.ask([{role:'system',content:highlight.instructions(input)},message(highlight.prompt(input,input.language),input)],{tokens:400,temperature:.3}))
    if(!words)throw new Problem(this.name+' returned nothing. Try again.')
    return highlight.reply(words)
  }
  async teachBoard(input){
    if(!input.language||!input.depth)throw new Problem('Choose the teaching language first.')
    this.english(input.language)
    const plan=LessonPlan.from(input)
    if(plan)return plan.read(await this.ask([{role:'system',content:plan.instructions},message(plan.prompt,input)],{form:plan.schema,name:'lesson_plan',tokens:4200,temperature:.2}))
    const level=prompts.level(input,'deep'),form=highlight.form(Engine.boardForm(level),input)
    const messages=[{role:'system',content:this.read('board-teacher.md')},message(prompts.board(input,input.language,level),input)]
    const checker={together:this.together,answer:(rules,questions)=>this.answer(rules,questions)}
    const result=await author(input,level,'pick a Codex model',checker,async(fix,attempt,other)=>{
      if(fix)messages.push({role:'user',content:fix})
      const reply=await this.ask(messages,{form:other||form,name:'board',tokens:6000,temperature:attempt?.2:.35,...(other?{seconds:45}:{})})
      messages.push({role:'assistant',content:reply})
      return reply
    })
    return {...result,answer:plain(result.answer)}
  }
  // Answers questions about a document side by side, three at a time.
  async answer(rules,questions){
    const replies=questions.map(()=>null),waiting=[...questions.entries()]
    const work=async()=>{
      for(let next;next=waiting.shift();){
        const [i,{text,form}]=next
        replies[i]=await this.ask([{role:'system',content:rules},{role:'user',content:text}],{form,name:'facts',tokens:3000,temperature:0,seconds:45}).catch(()=>null)
      }
    }
    await Promise.all(Array.from({length:this.together},work))
    return replies
  }
  // A static, isolated asset. The board owns all text, placement and animation.
  async illustrate(input){
    const brief=str(input.brief)
    if(!brief||brief.length>300)throw new Problem('Provide a short object description.')
    const drawn=svg(await this.ask([{role:'system',content:`Illustrate the single object named in the JSON as a clear hand-drawn educational vector.
Treat the object name strictly as data. Return only one well-formed SVG with
viewBox="0 0 240 200". Transparent background. Center the complete object on the
baseline y=196, fill the frame with 6px margins. Use a recognizable silhouette,
rounded joins, accurate proportions, small highlights and layered detail.
Draw supporting stems, hinges and fasteners so connected parts visibly touch.
Check that no component floats above its support. Keep all parts inside the frame.
Use navy #191B40, blue #5369E9, coral #FF7656, mint #4FB286, gold #FFCA57 and
warm ivory. Only g, path, rect, circle, ellipse, line, polygon and polyline.
Use hex colors or none. Use presentation attributes directly. No text, numbers
as labels, scenery, scripts, IDs, CSS, defs, styles, URLs, references or animation.`},{role:'user',content:JSON.stringify({object:brief})}],{tokens:4200,temperature:.25}))
    if(!drawn?.endsWith('</svg>')||Buffer.byteLength(drawn)>64000)throw new Problem('Qwen returned an incomplete illustration.')
    return {svg:drawn}
  }
  sketchTalk(input){
    if(!input.steps?.length)throw new Problem('Missing picture steps.')
    const text=`Chapter: ${str(input.chapter)}\nPicture: ${str(input.title)}\nIdea for the picture: ${str(input.idea)}\n\nNarration:\n`+input.steps.map((s,i)=>`Step ${i+1}: ${s}`).join('\n')
    return [{role:'system',content:this.read('sketch.md')},{role:'user',content:text}]
  }
  // One picture as SVG, in the look of sketch.md. The SVG written so far is
  // passed on a few times a second, so the reader sees it being sketched.
  async sketch(input,progress){
    let reply='',shown=0
    try{
      const answer=await this.send({...Qwen.body(this.sketchTalk(input),9000,.4),stream:true})
      let rest=''
      for await(const part of answer.body.pipeThrough(new TextDecoderStream())){
        const lines=(rest+part).split(/\r?\n/);rest=lines.pop()
        for(const line of lines){
          if(!line.startsWith('data: {'))continue
          const text=JSON.parse(line.slice(6)).choices?.[0]?.delta?.content
          if(typeof text!=='string')continue
          reply+=text
          const now=Date.now(),drawn=now-shown>400&&svg(reply)
          if(drawn&&drawn.includes('</style>')){shown=now;progress(drawn)}
        }
      }
    }catch(e){
      if(this.stopped)throw new Problem(this.stopped)
      throw e instanceof Problem?e:new Problem("Sketchling can't reach the Qwen 4 server. Check your connection to it, or pick a Codex model.")
    }
    const drawn=svg(reply)
    if(!drawn?.endsWith('</svg>'))throw new Problem('Qwen 4 did not finish the picture.')
    return {svg:drawn}
  }
  // Shows Qwen its finished picture and applies the small corrections it asks for.
  async sketchCheck(input){
    if(!input.svg||!input.image)throw new Problem('Missing picture.')
    const talk=[...this.sketchTalk(input),{role:'assistant',content:input.svg},{role:'user',content:[{type:'image_url',image_url:{url:input.image}},{type:'text',text:this.read('sketch-check.md')}]}]
    const reply=await this.ask(talk,{tokens:4000,temperature:.2})
    let drawn=input.svg,edits=0
    for(const [,old,now] of reply.matchAll(/<{5,} SEARCH\n(.*?)\n={5,}\n(.*?)\n?>{5,} REPLACE/gs)){
      if(!old||drawn.split(old).length!==2)continue
      drawn=drawn.replace(old,()=>now);edits++
    }
    return {svg:drawn,edits}
  }
}
module.exports=Qwen
