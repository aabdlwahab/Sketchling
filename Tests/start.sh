#!/bin/bash
# The start page of the desktop app: signing in, one's own model server, the
# settings, Tilly's voice and the fights behind the card. Claude Code, Codex and
# the servers are stand-ins, Tilly is real. Tests/start.sh [another window test]
cd "$(dirname "$0")/.."
if [ "$OS" = Windows_NT ]; then echo "The stand-in programs of this test do not run on Windows."; exit 0; fi
work=$(mktemp -d); unset CLAUDE_CONFIG_DIR CODEX_HOME
export SKETCHLING_TEST_START=1 SKETCHLING_FAKE_CLAUDE=$work SKETCHLING_FAKE_CODEX=$work/codex SKETCHLING_CLAUDE="$PWD/Tests/fixtures/claude-code.py" SKETCHLING_CODEX="$PWD/Tests/fixtures/codex.py"
export SKETCHLING_APP=${SKETCHLING_APP:-$PWD/Desktop/run.sh} SKETCHLING_TEST_SECONDS=${SKETCHLING_TEST_SECONDS:-90}
mkdir "$SKETCHLING_FAKE_CODEX"; touch "$work/signed-out"
python3 Tests/fixtures/models.py "$work/ports" "$work/log" & server=$!
trap 'kill $server; wait $server 2> /dev/null; rm -rf "$work"' EXIT
for _ in {1..100}; do [ -s "$work/ports" ] && break; sleep .05; done
read -r ollama studio < "$work/ports"
# The page cannot read the environment, so the ports come first in the script.
{ echo "const OLLAMA='localhost:$ollama',STUDIO='127.0.0.1:$studio'"; cat "Tests/${1:-start-window}.js"; } > "$work/start.js"
SKETCHLING_TEST_JS="$work/start.js" "$SKETCHLING_APP" --test-window; code=$?
cp "$work/start.js.png" "Tests/${1:-start-window}.js.png" 2> /dev/null
if [ -s "$work/problems" ]; then sort "$work/problems" | uniq -c; exit 1; fi
if [ -z "$1" ] && [ "$(grep -c '"form": true' "$work/log")" -lt 2 ]; then echo "The servers were not asked for two lessons."; cat "$work/log"; exit 1; fi
exit $code
