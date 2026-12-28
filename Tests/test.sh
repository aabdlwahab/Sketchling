#!/bin/bash
# Runs Tests/<name>.js inside a hidden Sketchling test window and prints what it returns.
# A screenshot is written to Tests/<name>.js.png. SKETCHLING_TEST_SECONDS raises the time limit.
# SKETCHLING_APP names another app to test, such as Desktop/run.sh.
cd "$(dirname "$0")/.."
export SKETCHLING_TEST_JS="$PWD/Tests/$1.js"
"${SKETCHLING_APP:-./Sketchling.app/Contents/MacOS/Sketchling}" --test-window
