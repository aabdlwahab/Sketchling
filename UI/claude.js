// Claude Code, in the panel for accounts. Signing in happens in Claude Code itself.
function claudeSettings(){
 const box=document.createElement('section');box.className='keySettings'
 const draw=()=>{
  const plan=claude.plan&&claude.plan[0].toUpperCase()+claude.plan.slice(1)
  box.innerHTML='<strong>Claude</strong><p>'+safe(claude.ready?[claude.email,plan?plan+' plan':'not on a plan, so Anthropic may bill each lesson'].filter(Boolean).join(' · '):claude.installed?'Claude Code is not signed in yet.':'Claude Code is not on this computer yet.')+'</p><p class="sub">'+(claude.ready?'Sketchling runs the Claude Code on this computer with your own sign-in, which it never sees. '+(plan?'Lessons count toward your plan’s limits.':''):(claude.installed?'':'Install it first. ')+'Open a terminal, type claude and sign in. Then check again.')+'</p><button id="claudeCheck" class="'+(claude.ready?'remove':'primary')+'">Check again</button>'+(claude.installed?'':' <button id="claudeGet" class="remove">Get Claude Code ↗</button>')
  box.querySelector('#claudeCheck').onclick=async e=>{
   e.target.disabled=true;e.target.textContent='Checking…'
   await checkClaude();draw()
   if(claude.ready)notice('Claude is ready. Pick it from the models at the top.',5200)
  }
  if(!claude.installed)box.querySelector('#claudeGet').onclick=()=>openSite({url:'https://code.claude.com/docs/en/setup'})
 }
 draw()
 return box
}
