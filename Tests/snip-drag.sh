#!/bin/bash
# The whole way of a snip: the sheet, a box, a real picture of the screen and
# the panel. A small test window shows in the bottom left corner for some
# seconds, and only that window is snipped. Needs an unlocked screen and a shell
# with the Accessibility and Screen Recording permissions. Calls the real Qwen 4.
# SKETCHLING_TEST_QUESTION="Which year had 19 percent?" also writes a question on the sheet.
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$work"' EXIT
xcrun swiftc -o "$work/app" Tests/highlight-app.swift || exit 1
cat > "$work/reef.html" <<'P'
<!doctype html><meta charset=utf-8><title>Reef report</title><body style="font:14px sans-serif;margin:8px">
<p data-pick>The survey asked how fishers judged the reef after 2019.</p><canvas id=c width=720 height=280 style="width:360px;height:140px;display:block"></canvas><p>Recovery was fastest where nets were banned.</p><div style="height:2000px"></div><p>Boats over nine metres paid the harbour fund. THE END</p>
<script>const x=c.getContext('2d');x.scale(2,2);x.fillStyle='#fffbe8';x.fillRect(0,0,360,140);x.font='bold 13px sans-serif'
;[['2019',12],['2021',19],['2023',34]].forEach(([y,v],i)=>{x.fillStyle='#48c';x.fillRect(40+i*110,118-v*2.6,60,v*2.6);x.fillStyle='black';x.fillText(v+' percent',36+i*110,112-v*2.6);x.fillText(y,55+i*110,134)})</script>
P
HIGHLIGHT_APP_AT=30,60,420,260 HIGHLIGHT_APP_FRONT=1 HIGHLIGHT_APP_SECONDS=10 "$work/app" web "$work/reef.html" "The survey asked how fishers judged the reef after 2019." 0 >/dev/null 2>&1 & pid=$!
sleep 2.5
# The box counts from the window's top left corner.
export SKETCHLING_TEST_READ=$pid SKETCHLING_TEST_DRAG="${1:-6,76,366,140}" SKETCHLING_TEST_SECONDS=60 SKETCHLING_TEST_JS="$PWD/Tests/snip-drag-window.js"
"${SKETCHLING_APP:-./Sketchling.app/Contents/MacOS/Sketchling}" --test-window
