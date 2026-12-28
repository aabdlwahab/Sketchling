// The lesson engine: the show_steps schema and the checks every chapter and
// board must pass. One WebAssembly instance holds one session.
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {Problem}=require('./problem.js')
let compiled
const read=new TextDecoder(),write=new TextEncoder()
class Engine{
  constructor(args){
    compiled??=new WebAssembly.Module(readFileSync(join(__dirname,'../app/engine.wasm')))
    this.wasm=new WebAssembly.Instance(compiled,{}).exports
    this.text=this.ask('open',args.join('\n'))
  }
  ask(what,text){
    const bytes=write.encode(text)
    let from
    try{
      const at=this.wasm.alloc(bytes.length)
      new Uint8Array(this.wasm.memory.buffer,at,bytes.length).set(bytes)
      from=this.wasm[what]()
    }catch{throw new Problem('The lesson engine stopped.')}
    if(!from)return null
    const reply=read.decode(new Uint8Array(this.wasm.memory.buffer,from,this.wasm.size()))
    if(reply[0]!=='+')throw Error(reply.slice(1))
    return reply.slice(1)
  }
  submit(value){const reply=this.ask('line',JSON.stringify(value));return reply&&JSON.parse(reply)}
  check(board,lenient=false){return this.submit({board,lenient})}
  static lesson(level){return new Engine(['session',level])}
  static board(context){const engine=new Engine(['board']);engine.submit(context);return engine}
  // Compares boards with the original document, see Engine/src/board/facts.rs.
  static facts(source){const engine=new Engine(['facts']);engine.submit(source);return engine}
  static drawing(request){
    const reply=new Engine(['drawing']).submit(request)
    if(!reply.ok)throw new Problem(reply.error||'The drawing could not be compiled.')
    return reply.unit
  }
  static tools(){return JSON.parse(new Engine(['tools']).text)}
  static depth(level){return new Engine(['depth',level]).text+'\n'}
  // Kept as text, because a model fills in the fields in the order of the form.
  static boardForm(level){return new Engine(['board-form',level,'pictures']).text}
  static boardDepth(level){return new Engine(['board-depth',level]).text+'\n'}
}
module.exports=Engine
