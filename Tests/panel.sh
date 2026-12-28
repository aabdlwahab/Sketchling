#!/bin/bash
# Reads the highlight in a test page and explains it in a real panel.
#   Tests/panel.sh <page.html> "<highlighted words>" [test script]
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$work"' EXIT
xcrun swiftc -o "$work/app" Tests/highlight-app.swift || exit 1
HIGHLIGHT_APP_SECONDS=160 "$work/app" web "$1" "$2" >/dev/null 2>&1 & pid=$!
sleep 2
export SKETCHLING_TEST_READ=$pid SKETCHLING_TEST_SECONDS=${SKETCHLING_TEST_SECONDS:-150} SKETCHLING_TEST_JS="$PWD/Tests/${3:-panel-window}.js"
"${SKETCHLING_APP:-./Sketchling.app/Contents/MacOS/Sketchling}" --test-window
