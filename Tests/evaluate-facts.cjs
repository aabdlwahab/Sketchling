// Reads labelled claims about invented documents with the real Qwen server and
// counts what the fact check catches and what it flags by mistake.
//   source local.env; node Tests/evaluate-facts.cjs --live [runs] [document…]
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'..'),folder=path.join(__dirname,'fixtures/facts')
const [flag,runs=1,...names]=process.argv.slice(2),server=process.env.SKETCHLING_QWEN_URL
if(flag!=='--live'||!server){console.error('This calls the server in SKETCHLING_QWEN_URL. Run it with --live.');process.exit(1)}
const engine=process.env.SKETCHLING_ENGINE||path.join(root,'Sketchling.app/Contents/MacOS/sketchling-engine')
const rules=fs.readFileSync(path.join(root,'UI/fact-check.md'),'utf8'),all=JSON.parse(fs.readFileSync(path.join(folder,'claims.json')))
const right={true:'fine',general:'fine',wrong:'wrong',unknown:'open'}
let busy=0;const queue=[]
async function ask({text,form}){
 if(busy===3)await new Promise(r=>queue.push(r));else busy++
 try{
  const body={model:'Qwen4-35B-A3B-NVFP4',messages:[{role:'system',content:rules},{role:'user',content:text}],max_tokens:3000,temperature:0,chat_template_kwargs:{enable_thinking:false}}
  // The form is already text, in the order its fields are filled.
  const head=JSON.stringify(body).slice(0,-1)+',"response_format":{"type":"json_schema","json_schema":{"name":"facts","strict":true,"schema":'+form+'}}}'
  const res=await fetch(server,{method:'POST',headers:{'Content-Type':'application/json'},body:head})
  return (await res.json()).choices[0].message.content
 }catch(e){console.error('No answer:',e.message);return null}
 finally{const next=queue.shift();next?next():busy--}
}
async function check(name,run){
 const {question,...labels}=all[name]
 // Every run mixes the claims in another order.
 const claims=Object.entries(labels).flatMap(([label,list])=>list.map(text=>({label,text}))).map((c,i)=>[(i*7919+run*104729)%1009,c]).sort((a,b)=>a[0]-b[0]).map(x=>x[1])
 const p=spawn(engine,['facts']),lines=require('node:readline').createInterface({input:p.stdout})[Symbol.asyncIterator]()
 const send=async o=>{p.stdin.write(JSON.stringify(o)+'\n');return JSON.parse((await lines.next()).value)}
 p.stdin.write(JSON.stringify({pages:[fs.readFileSync(path.join(folder,name+'.md'),'utf8')],question,together:3})+'\n')
 let reply=await send({unit:{script:claims.map(c=>({say:c.text}))},board:{}})
 while(reply.questions)reply=await send({answers:await Promise.all(reply.questions.map(ask))})
 p.stdin.end()
 const found=kind=>new Set(reply.result[kind].map(c=>c.id)),wrong=found('wrong'),open=found('open')
 return claims.map((c,i)=>({...c,name,found:wrong.has('step_'+(i+1))?'wrong':open.has('step_'+(i+1))?'open':'fine'})).concat(reply.result.missed?[{label:'not checked',found:reply.result.missed,text:''}]:[])
}
(async()=>{
 const jobs=(names.length?names:Object.keys(all)).flatMap(name=>Array.from({length:+runs},(_,run)=>check(name,run)))
 const results=(await Promise.all(jobs)).flat(),table={},odd={}
 for(const {label,found,name,text} of results){
  table[label]??={};table[label][found]=(table[label][found]||0)+1
  if(right[label]!==found){const key=`${name} | ${label} | ${text}`;odd[key]??={};odd[key][found]=(odd[key][found]||0)+1}
 }
 console.table(table)
 for(const [key,found] of Object.entries(odd))console.log(key,'->',JSON.stringify(found))
})()
