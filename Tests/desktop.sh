#!/bin/bash
# Runs the window tests in the desktop app, four at a time: Tests/desktop.sh [name…]
# Every test has a window and a folder of its own. SKETCHLING_APP names a packaged app.
cd "$(dirname "$0")/.."
export SKETCHLING_APP=${SKETCHLING_APP:-$PWD/Desktop/run.sh}
run() {
  local log code; log=$(mktemp)
  if [ -x "Tests/$1.sh" ]; then "Tests/$1.sh"; else Tests/test.sh "$1"; fi > "$log" 2>&1
  code=$?
  # Chromium's own remarks about this computer are not about the test.
  echo "== $1 $([ $code = 0 ] && echo ok || echo "FAILED ($code)")"; grep -vE '^\[[0-9:/. ]+(ERROR|WARNING|INFO)|sandbox_extension|^$' "$log" | cut -c1-600 | tail -12
  rm -f "$log"; return $code
}
export -f run
[ $# -gt 0 ] || set -- drawing-window effects-window assets-window board-window reading-window spatial-window worked-window walkthrough-window lookup-window facts-window claude start picture panel-open
printf '%s\n' "$@" | xargs -P 4 -I{} bash -c 'run {}'
