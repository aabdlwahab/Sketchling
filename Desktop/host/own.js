// A model on a server of the reader's choice: Ollama, LM Studio, or anything that
// speaks like OpenAI's chat completions. It teaches the way Qwen 4 does.
const {Problem,str}=require('./problem.js'),Qwen=require('./qwen.js')

// What the reader typed, as the start of every address of that server.
function address(typed){
  const text=str(typed).trim().replace(/\/+$/,'')
  let url;try{url=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text)?text:'http://'+text)}catch{}
  if(!text||/\s/.test(text)||!url||!['http:','https:'].includes(url.protocol)||!url.hostname)throw new Problem('That is not an address. Try something like localhost:11434.')
  if(url.username||url.password)throw new Problem('Leave the user name and password out of the address.')
  return url.origin+url.pathname.replace(/\/+$/,'').replace(/\/(v1|api)(\/.*)?$/,'')
}
const label=at=>at.replace(/^https?:\/\//,'')
// Which models are there. Only those that can hold a conversation.
async function look(at,seconds=6){
  const get=async path=>{
    const reply=await fetch(at+path,{credentials:'omit',signal:AbortSignal.timeout(seconds*1000)})
    return reply.ok?await reply.json().catch(()=>null):null
  }
  const talks=names=>names.filter(n=>str(n)&&!/embed|rerank|whisper/i.test(n))
  let own,open
  try{
    own=await get('/api/tags')
    if(!Array.isArray(own?.models))open=await get('/v1/models')
  }catch{throw new Problem(`Nothing answers at ${label(at)}. Start the server there, then try again.`)}
  if(Array.isArray(own?.models)){
    const models=talks(own.models.map(m=>m?.name))
    if(!models.length)throw new Problem(`Ollama at ${label(at)} has no model yet. Get one in Ollama first.`)
    return {kind:'ollama',models}
  }
  if(!Array.isArray(open?.data))throw new Problem(`${label(at)} answers, but not like a model server.`)
  const models=talks(open.data.map(m=>m?.id))
  if(!models.length)throw new Problem(`${label(at)} has no model loaded. Load one there first.`)
  return {kind:'openai',models}
}
// Every whole line of a reply that comes in pieces.
async function* lines(reply){
  let rest=''
  for await(const part of reply.body.pipeThrough(new TextDecoderStream())){
    const all=(rest+part).split(/\r?\n/);rest=all.pop();yield* all
  }
  if(rest)yield rest
}
const pictures=content=>content.filter(c=>c.type==='image_url').map(c=>c.image_url.url.split(',')[1])
const words=content=>typeof content==='string'?content:content.filter(c=>c.type==='text').map(c=>c.text).join('\n')

class Own extends Qwen{
  // `server` is what look() found, with its address, and `model` is one of its models.
  constructor({read,server,model}){super({read,server:server.address});this.kind=server.kind;this.model=model}
  get name(){return this.model}
  get together(){return 1}
  english(){}
  late(){return new Problem(`${this.model} did not answer. Check that ${label(this.server)} is running, or pick another model.`)}
  // A model at home can be slow, so it gets far more time than a big server.
  async ask(messages,{form,name='show_steps',tokens,temperature=.4,seconds=225}){
    if(this.stopped)throw new Problem(this.stopped)
    const signal=AbortSignal.any([this.stop.signal,AbortSignal.timeout(seconds*4000)])
    try{return this.kind==='ollama'?await this.ollama(messages,form,tokens,temperature,signal):await this.openai(messages,form&&{name,schema:JSON.parse(form),strict:true},tokens,temperature,signal)}
    catch(e){
      if(this.stopped)throw new Problem(this.stopped)
      throw e instanceof Problem?e:this.late()
    }
  }
  async post(path,body,signal){return fetch(this.server+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',signal})}
  async refusal(reply){
    const text=await reply.text().catch(()=>'')
    let said='';try{const {error}=JSON.parse(text);said=str(error)||str(error?.message)}catch{}
    if(/context (length|window|size)|maximum context/i.test(text))return this.long()
    return new Problem(`${this.model}: ${said.slice(0,240)||`error ${reply.status}`}`)
  }
  long(){return new Problem(`This document is too long for ${this.model}. Choose a shorter section or another model.`)}
  async openai(messages,form,tokens,temperature,signal){
    const body={model:this.model,messages,max_tokens:tokens,temperature,stream:true,...(form?{response_format:{type:'json_schema',json_schema:form}}:{})}
    // Many servers can skip the thinking. Some refuse a field they do not know.
    let reply=await this.post('/v1/chat/completions',{...body,chat_template_kwargs:{enable_thinking:false}},signal)
    if(reply.status===400||reply.status===422)reply=await this.post('/v1/chat/completions',body,signal)
    if(!reply.ok)throw await this.refusal(reply)
    let text=''
    for await(const line of lines(reply)){
      if(!line.startsWith('data: {'))continue
      const part=JSON.parse(line.slice(6))
      if(part.error)throw new Problem(`${this.model}: ${str(part.error.message).slice(0,240)||'an error'}`)
      text+=str(part.choices?.[0]?.delta?.content)
    }
    return text
  }
  // Ollama's own way of asking. Only there it can be told how much to read: left
  // alone it may drop the start of a long document without a word.
  async ollama(messages,form,tokens,temperature,signal){
    const talk=messages.map(({role,content,tool_calls:calls})=>{
      if(calls)return {role:'assistant',content:calls[0].function.arguments}
      const images=Array.isArray(content)?pictures(content):[]
      return {role:role==='tool'?'user':role,content:words(content),...(images.length?{images}:{})}
    })
    const size=JSON.stringify([talk.map(m=>m.content),form||'']).length,need=Math.ceil((size/2.6+tokens)/4096)*4096
    this.most??=await this.post('/api/show',{model:this.model},signal).then(r=>r.json()).then(({model_info:info={}})=>Number(Object.entries(info).find(([k])=>k.endsWith('.context_length'))?.[1])||32768)
    // The estimate is careful, so a little over the limit may still fit.
    if(need>this.most*1.3)throw this.long()
    const reply=await this.post('/api/chat',{model:this.model,messages:talk,stream:true,think:false,...(form?{format:JSON.parse(form)}:{}),options:{num_ctx:Math.min(need,this.most),num_predict:tokens,temperature}},signal)
    if(!reply.ok)throw await this.refusal(reply)
    let text=''
    for await(const line of lines(reply)){
      if(!line.trim())continue
      const part=JSON.parse(line)
      if(part.error)throw new Problem(`${this.model}: ${str(part.error).slice(0,240)}`)
      text+=str(part.message?.content)
    }
    return text
  }
}
module.exports={Own,address,label,look}
