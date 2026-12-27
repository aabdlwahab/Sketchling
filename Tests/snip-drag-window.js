// The panel after a real snip, with the real Qwen 4. Run by Tests/snip-drag.sh.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const until=async(fn,seconds=50)=>{
 for(const end=Date.now()+seconds*1000;Date.now()<end;){if(fn())return;await new Promise(r=>setTimeout(r,40))}
 throw Error('Timed out: '+fn+' '+$('tabNote').textContent+$('toast').textContent)
}
const began=Date.now()
lang=2;model=QWEN;narrator=0
await until(()=>live?.told||doc?.turns.length)
const told=live?.told||doc.turns[0].answer,seconds=(Date.now()-began)/1000
const seen=JSON.stringify({name:$('tabName').textContent,state:$('tabState').textContent,mark:doc.highlight,told,seconds})
check($('tabName').textContent==='Reef report'&&$('tabState').textContent==='✓ Read the whole page','The page was not read: '+seen)
check(doc.highlight.text.includes('34 percent')&&doc.highlight.own===1&&doc.pages[0].includes('THE END'),'The snip was not read: '+seen)
const question=(live?.turn||doc.turns[0]).question
check((question===plainSnip?/34/:/2021/).test(told),'The chart was not explained: '+question+' '+seen)
check(question===plainSnip||$('history').querySelector('.bubble.asked')?.offsetHeight>0,'The question does not show')
await new Promise(r=>setTimeout(r,400))
return seen
