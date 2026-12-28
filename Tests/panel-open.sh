#!/bin/bash
# The panel with a highlight that is ready, so it needs no other app and no
# permission. For the desktop app, see Tests/panel.sh for a real highlight.
cd "$(dirname "$0")/.."
export SKETCHLING_TEST_FOUND="$PWD/Tests/fixtures/highlight.json" SKETCHLING_TEST_SECONDS=${SKETCHLING_TEST_SECONDS:-60}
Tests/test.sh panel-open-window
