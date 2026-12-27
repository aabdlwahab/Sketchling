#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
dest="$PWD/Sketchling.app/Contents"
rm -rf "$dest/Resources"
mkdir -p "$dest/MacOS" "$dest/Resources"
cp Info.plist "$dest/"
# Private addresses stay out of Git, see local.env.example.
[ -f local.env ] && source ./local.env
if [ -n "${SKETCHLING_QWEN_URL:-}" ]; then
  plutil -insert SketchlingQwenServer -string "$SKETCHLING_QWEN_URL" "$dest/Info.plist"
fi
cp Identity/Inky/Sketchling.icns "$dest/Resources/"
cp UI/* "$dest/Resources/"
# The lesson engine (show_steps schema + chapter checks), shared with Yonder.
[ -f "$HOME/.yonder-build/env.sh" ] && source "$HOME/.yonder-build/env.sh"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/sketchling-engine}"
cargo build --offline --release --quiet --manifest-path Engine/Cargo.toml
cp "$CARGO_TARGET_DIR/release/sketchling-engine" "$dest/MacOS/"
python3 Drawing/build.py "$dest/MacOS/sketchling-engine" --resources "$dest/Resources"
xcrun swiftc -swift-version 5 -target "$(uname -m)-apple-macos14.0" Sources/*.swift -o "$dest/MacOS/Sketchling"
# With the certificate from make-certificate.sh, macOS keeps the permissions
# you gave Sketchling from one build to the next.
sign=(--sign -)
chain="$HOME/Library/Keychains/sketchling-signing.keychain-db"
if [ -f "$chain" ] && word=$(security find-generic-password -s app.sketchling.signing -a keychain -w 2>/dev/null); then
  echo "unlock-keychain -p $word \"$chain\"" | security -i >/dev/null
  id=$(security find-identity -p codesigning "$chain" | awk '/Sketchling Local Signing/{print $2;exit}')
  [ -n "$id" ] && sign=(--sign "$id" --keychain "$chain")
fi
codesign --force "${sign[@]}" "$dest/MacOS/sketchling-engine"
codesign --force "${sign[@]}" "$PWD/Sketchling.app"
codesign --verify --strict "$PWD/Sketchling.app"
