// The fact check of both built apps, with a fake teacher behind a local server.
// The fake Codex passes every turn on to the same server.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const {createServer}=require('node:http');
const {mkdtempSync,readFileSync,writeFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const mac=join(__dirname,'../Sketchling.app/Contents/MacOS/Sketchling'),desktop=join(__dirname,'../Desktop'),fixtures=join(__dirname,'fixtures/facts');
const pages=[readFileSync(join(fixtures,'ferry.md'),'utf8')];
const codex=server=>`#!${process.execPath}
const say=o=>console.log(JSON.stringify(o)),rules={};
require('node:readline').createInterface({input:process.stdin}).on('line',async line=>{
  const {id,method,params}=JSON.parse(line),threadId=params?.threadId;
  if(method==='thread/start'){const id='t'+Object.keys(rules).length;rules[id]=params.developerInstructions;return say({id:JSON.parse(line).id,result:{thread:{id}}})}
  if(method!=='turn/start')return id&&say({id,result:{account:{type:'chatgpt'},data:[{model:'fake'}]}});
  say({id,result:{}});
  const name=rules[threadId].startsWith('You check a lesson')?'facts':'board';
  const res=await fetch('${server}',{method:'POST',body:JSON.stringify({messages:[{content:params.input[0].text}],response_format:{json_schema:{name,schema:params.outputSchema}}})});
  if(res.ok)say({method:'item/completed',params:{threadId,item:{type:'agentMessage',text:(await res.json()).choices[0].message.content}}});
  say({method:'turn/completed',params:{threadId,turn:res.ok?{status:'completed'}:{status:'failed',error:{message:'Usage limit'}}}});
});`;
// The desktop app's teachers are plain modules. This runs one without a window.
const alone=(teacher,url)=>`
const {readFileSync}=require('node:fs'),read=name=>readFileSync(${JSON.stringify(join(desktop,'app/ui/'))}+name,'utf8');
const Teacher=require(${JSON.stringify(join(desktop,'host',teacher+'.js'))}),one=new Teacher({read,server:'${url}'});
(async()=>{
  await one.start?.(60);
  console.log('\\n'+JSON.stringify(await one.teachBoard({model:'fake',...JSON.parse(readFileSync(process.env.SKETCHLING_REQUEST,'utf8'))})));
  one.finish();process.exit();
})().catch(e=>{console.log(e.message);process.exit(1)})`;
const board=changes=>{
  const one=JSON.parse(readFileSync(join(fixtures,'ferry-board.json'),'utf8'));
  for(const [n,say] of Object.entries(changes))one.steps[n-1].say=say;
  return one;
};
// `judge` gets the words of a claim and returns [verdict, quote, clash]. `reword`
// gets the names of the doubted claims and returns their new words. Without a
// `judge` the server fails every question.
async function teachIn(app,first,judge,reword=()=>({}),request={},teacher='qwen'){
  const asked=[],broken=!judge;
  const server=createServer((req,res)=>{
    let body='';
    req.on('data',d=>body+=d).on('end',()=>{
      const {messages,response_format}=JSON.parse(body),{name,schema}=response_format.json_schema;
      const text=messages.at(-1).content,fields=Object.keys(schema.properties);
      const line=before=>text.split(before)[1]?.split('\n')[0];
      let reply;
      if(name==='board')reply=fields.includes('steps')?first:reword(fields,text);
      else if(broken)reply={};
      else if(fields.includes('clash'))reply={why:'',clash:judge(line('Statement: '))[2]||'no'};
      else reply=Object.fromEntries(fields.map(id=>{
        const [verdict,quote='']=judge(line('['+id+'] '))||[],one={verdict,quote,words:'',part:line('['+id+'] '),shows:'Something else.'};
        return [id,schema.properties[id].type==='array'?[one]:one];
      }));
      asked.push({name,fields,text});
      res.writeHead(broken&&name==='facts'?500:200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(reply)}}]}));
    });
  });
  const folder=mkdtempSync(join(tmpdir(),'sketchling-facts-')),file=join(folder,'request.json');
  try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    writeFileSync(file,JSON.stringify({language:'US English',depth:'Quick',pages,question:'Why were ferries cancelled?',...request}));
    const url=`http://127.0.0.1:${server.address().port}/`,fake=join(folder,'codex');
    writeFileSync(fake,codex(url),{mode:0o700});
    const [program,options]=app==='desktop'?[process.execPath,['-e',alone(teacher,url)]]:[mac,['--verify-board-'+teacher,'-qwenServer',url]];
    const out=await new Promise((yes,no)=>execFile(program,options,
      {env:{...process.env,SKETCHLING_REQUEST:file,SKETCHLING_CODEX:fake},maxBuffer:1e8},(e,o)=>e?no(Error(o)):yes(o)));
    return {...JSON.parse(out.slice(out.indexOf('\n{'))),asked};
  }finally{server.close();rmSync(folder,{recursive:true})}
}
const said=result=>result.unit.script.map(s=>s.say);
const fine=['supported','There were 294 cancellations.'];

for(const app of ['first Mac app','desktop']){
  const teach=(...given)=>teachIn(app,...given);
  for(const teacher of ['qwen','codex'])test(app+': a wrong sentence goes back to '+teacher+' with the quote and is said right',async()=>{
    const wrong='Engine faults stopped most ferries.',right='Engine faults come second, with 87.';
    let sent='';
    const result=await teach(board({3:wrong}),claim=>claim===wrong?['contradicted','Fog | 121','yes']:fine,(ids,text)=>{sent=text;return {step_3:right}},{},teacher);
    assert.equal(said(result)[2],right);
    assert.equal(result.boardRequest.steps[2].say,right);
    assert.equal(said(result).length,4);
    assert.deepEqual([result.unit.facts.wrong,result.unit.facts.open,result.unit.facts.missed],[[],[],0]);
    assert.ok(sent.includes('The document says on page 1: Fog | 121')&&!sent.includes('Low tide comes third.'));
    assert.equal(result.sentBack.filter(b=>b.about==='document').length,1);
  });
  test(app+': a sentence that stays wrong is taken off and the lesson still plays',async()=>{
    const result=await teach(board({3:'Engine faults stopped most ferries.'}),claim=>claim.startsWith('Engine faults')?['contradicted','Fog | 121','yes']:fine,()=>({step_3:'Engine faults did it.'}));
    assert.deepEqual(said(result),['Ferries are cancelled for several reasons.','Fog stopped 121 crossings of 294.','Low tide comes third.']);
    assert.deepEqual(result.unit.facts.wrong,[]);
    assert.equal(result.asked.filter(q=>q.fields.includes('step_3')&&q.name==='board').length,2);
  });
  test(app+': new words that do not fit the board are left out and the drawing stays',async()=>{
    const wrong=['Engine faults stopped most ferries.','Low tide came first.'];
    const result=await teach(board({3:wrong[0],4:wrong[1]}),claim=>wrong.includes(claim)?['contradicted','Fog | 121','yes']:fine,
      ids=>ids.includes('step_4')?{step_3:'The fog share is 55%.',step_4:'Low tide comes third.'}:{});
    assert.ok(result.unit.drawing);
    assert.deepEqual(said(result),['Ferries are cancelled for several reasons.','Fog stopped 121 crossings of 294.','Low tide comes third.']);
    assert.deepEqual(result.unit.facts.wrong,[]);
  });
  test(app+': a quote that is not in the document proves nothing',async()=>{
    const words='The ferries are painted blue.';
    const result=await teach(board({4:words}),claim=>claim.includes('painted')?['contradicted','All ferries were painted green in 2030.','yes']:fine,()=>({step_4:'The ferries are painted red.'}));
    assert.equal(said(result)[3],words);
    assert.deepEqual([result.unit.facts.wrong,result.unit.facts.open],[[],[words]]);
  });
  for(const teacher of ['qwen','codex'])test(app+': a lesson plays as it is when '+teacher+' cannot check it',async()=>{
    const first=board({}),result=await teach(first,undefined,undefined,{},teacher);
    assert.deepEqual(said(result),first.steps.map(s=>s.say));
    assert.ok(result.unit.facts.claims>5&&result.unit.facts.missed===result.unit.facts.claims);
  });
  test(app+': only the document around a snip or a highlight counts',async()=>{
    const seen='The curve falls fast at first.',doubt=claim=>claim===seen?['not_found','','no']:fine,facts=more=>teach(board({4:seen}),doubt,undefined,more);
    const image='data:image/jpeg;base64,/9j/',snip=highlight=>({image,highlight:{snip:true,text:'Low tide',...highlight}});
    // Nothing but the picture, then a picture in a document, then loose words.
    const alone=await facts({...snip({from:'window',own:0}),pages:['Low tide']});
    assert.ok(!alone.unit.facts&&!alone.asked.some(q=>q.name==='facts'));
    const inside=await facts({...snip({from:'window',own:1}),pages:[pages[0],'Words read wrong: Foq 721']});
    assert.deepEqual([inside.unit.facts.open,inside.unit.facts.missed],[[],0]);
    assert.ok(!inside.asked.some(q=>q.name==='facts'&&q.text.includes('Foq')));
    assert.deepEqual((await facts({highlight:{text:'Low tide',from:'selection'}})).unit.facts.open,[]);
    assert.deepEqual((await facts({highlight:{text:'Low tide',from:'window'}})).unit.facts.open,[seen]);
  });
  test(app+': the whole document is searched, not only the pages the teacher got',async()=>{
    const words='Two members would close the Seal Rocks route.';
    const result=await teach(board({4:words}),()=>fine,undefined,{pages:[pages[0].slice(0,2900)],original:pages,excerpts:true});
    const [first]=result.asked.filter(q=>q.name==='facts');
    assert.ok(first.text.includes('They would close the Seal Rocks route instead'));
  });
}
