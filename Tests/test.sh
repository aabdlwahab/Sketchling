#!/bin/bash
# Runs Tests/<name>.js inside a hidden Sketchling test window and prints what it returns.
# A screenshot is written to Tests/<name>.js.png. SKETCHLING_TEST_SECONDS raises the time limit.
cd "$(dirname "$0")/.."
export SKETCHLING_TEST_JS="$PWD/Tests/$1.js"
./Sketchling.app/Contents/MacOS/Sketchling --test-window
