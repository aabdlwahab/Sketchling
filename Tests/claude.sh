#!/bin/bash
# Claude as the teacher, with a stand-in for the Claude Code program. It uses no
# network and none of your plan. The stand-in notes options it does not expect.
cd "$(dirname "$0")/.."
unset CLAUDE_CONFIG_DIR
export SKETCHLING_FAKE_CLAUDE=$(mktemp -d) SKETCHLING_CLAUDE="$PWD/Tests/fixtures/claude-code.py" SKETCHLING_TEST_SECONDS=${SKETCHLING_TEST_SECONDS:-60}
trap 'pkill -f "$SKETCHLING_CLAUDE auth login"; rm -rf "$SKETCHLING_FAKE_CLAUDE"' EXIT
# Windows cannot start a Python script as a program. There the stand-in looks
# like Claude Code from npm: a .cmd file next to a package.
if [ "$OS" = Windows_NT ]; then
  package="$SKETCHLING_FAKE_CLAUDE/npm/node_modules/@anthropic-ai/claude-code"; mkdir -p "$package"
  echo '{"bin":{"claude":"cli.js"}}' > "$package/package.json"
  echo "require('node:child_process').spawn('python',[$(cygpath -m "$SKETCHLING_CLAUDE" | sed "s/.*/'&'/"),...process.argv.slice(2)],{stdio:'inherit',windowsHide:true}).on('exit',code=>process.exit(code??1))" > "$package/cli.js"
  export SKETCHLING_CLAUDE="$SKETCHLING_FAKE_CLAUDE/npm/claude.cmd"; echo '@exit 1' > "$SKETCHLING_CLAUDE"
fi
Tests/test.sh claude-window || exit 1
if [ -s "$SKETCHLING_FAKE_CLAUDE/problems" ]; then sort "$SKETCHLING_FAKE_CLAUDE/problems" | uniq -c; exit 1; fi
if [ "$OS" != Windows_NT ] && pgrep -f "$SKETCHLING_CLAUDE" > /dev/null; then echo "Claude Code still runs."; exit 1; fi
touch "$SKETCHLING_FAKE_CLAUDE/signed-out"
# Nobody finishes the sign-in that the next part opens.
export SKETCHLING_FAKE_WAIT=20
cat > "$SKETCHLING_FAKE_CLAUDE/out.js" <<'J'
const check=(ok,m)=>{if(!ok)throw Error(m)}
for(let i=0;i<200&&loading;i++)await new Promise(r=>setTimeout(r,30))
model='';models=[];account={};const real=window.webkit.messageHandlers.sketchling,send=real.postMessage.bind(real)
real.postMessage=async m=>m.action==='account'?{signedIn:false}:send(m)
await connect();check(claude.installed&&!claude.ready&&!ready()&&models.join()===QWEN,'Signed out: '+models)
$('model').click();check(/Add (Claude|an account)…/.test($('menu').textContent),'Menu: '+$('menu').textContent);hideMenu()
;[...$('connect').querySelectorAll('button')].find(b=>b.textContent==='Use Claude').click()
if(window.sketchlingHost){
 // Claude Code opens for the sign-in. The reader changes their mind.
 check(signin.shown()&&$('card').textContent.includes('Finish signing in there'),'Sign-in: '+$('card').textContent)
 $('card').querySelector('[data-do=cancel]').click();signin.close()
}else check($('panel').textContent.includes('not signed in yet')&&$('claudeCheck')&&!$('claudeGet'),'Settings: '+$('panel').textContent)
model=CLAUDE[0];check(!ready(),'Ready without a sign-in')
// A lost Claude sign-in must not send a snip to a connected ChatGPT account.
const sent=[]
real.postMessage=async m=>{
 if(m.action==='account')return {signedIn:true,models:['test-codex']}
 if(m.action==='explain'||m.action==='teach'){sent.push(m.data.model);throw Error('Unexpected teacher')}
 return send(m)
}
await connect()
check(model===CLAUDE[0]&&!ready()&&models.includes('test-codex'),'Switched to '+model)
folded=true
await explainHighlight({name:'Test',pages:['Example'],highlight:{text:'Example',snip:true,from:'selection'}})
check(!sent.length&&$('tabNote').textContent.includes('Claude Code'),'Sent to '+sent+' / '+$('tabNote').textContent)
return 'signed out ok'
J
SKETCHLING_TEST_JS="$SKETCHLING_FAKE_CLAUDE/out.js" "${SKETCHLING_APP:-./Sketchling.app/Contents/MacOS/Sketchling}" --test-window
