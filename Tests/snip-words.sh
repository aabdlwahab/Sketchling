#!/bin/bash
# The parts of a snip that need no permission and no unlocked screen.
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
xcrun swiftc -swift-version 5 -o "$work/test" $(ls Sources/*.swift | grep -vE '/(main|Anywhere)\.swift') Tests/snip-words/main.swift && "$work/test"
