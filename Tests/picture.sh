#!/bin/bash
# Picture search against a stand-in for Google on this computer. No key, no network,
# no Keychain. The stand-in fails when anything but the picture is sent.
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'kill $server 2>/dev/null; wait $server 2>/dev/null; rm -rf "$work"' EXIT
python3 Tests/fixtures/google.py "$work/port" "$work/log" & server=$!
until [ -s "$work/port" ]; do sleep 0.05; done
echo "a-good-key-12345678901" > "$work/key"
export SKETCHLING_TEST_GOOGLE="http://127.0.0.1:$(cat "$work/port")" SKETCHLING_TEST_GOOGLE_KEY="$work/key" SKETCHLING_TEST_SECONDS=${SKETCHLING_TEST_SECONDS:-50}
Tests/test.sh picture-window || exit 1
# Two checks of a key without a picture, then two searches.
[ "$(grep -c '"problems": \[\]' "$work/log")" = 4 ] && [ "$(grep -c '"pictures": 1' "$work/log")" = 2 ] && [ "$(wc -l < "$work/log")" -eq 4 ] || { echo "Google got something else:"; cat "$work/log"; exit 1; }
# At the limit the app refuses by itself, whatever the page says.
cat > "$work/limit.js" <<'J'
const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=480
const image=canvas.toDataURL('image/jpeg'),said=[]
for(const paid of [false,true])try{said.push((await native('pictureSearch',{image,paid})).status)}catch(e){said.push(err(e))}
if(!said[0].includes('free picture searches are used up')||said[1]!=='found')throw Error(said.join(' / '))
return 'limit ok: '+(await native('pictureStatus')).used
J
SKETCHLING_TEST_GOOGLE_USED=1000 SKETCHLING_TEST_JS="$work/limit.js" "${SKETCHLING_APP:-./Sketchling.app/Contents/MacOS/Sketchling}" --test-window
