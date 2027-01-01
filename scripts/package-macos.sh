#!/bin/bash
set -euo pipefail

app=src-tauri/target/release/bundle/macos/Ote.app
out=${1:-.}
mkdir -p "$out"
out=$(cd "$out" && pwd)
if [[ -e "$out/Ote.zip" || -e "$out/Ote.dmg" ]]; then
  echo "Choose a fresh output directory for Ote.zip and Ote.dmg." >&2
  exit 1
fi

verify_app() {
  codesign --verify --deep --strict --verbose=2 "$1"
}
verify_app "$app"
work=$(mktemp -d "$out/.ote-package.XXXXXX")
mounted=false
cleanup() {
  if $mounted; then
    hdiutil detach "$work/mount" || return 1
  fi
  rm -rf "$work"
}
trap cleanup EXIT

ditto -c -k --keepParent "$app" "$work/Ote.zip"
ditto -x -k "$work/Ote.zip" "$work/image"
verify_app "$work/image/Ote.app"
ln -s /Applications "$work/image/Applications"
hdiutil create -volname Ote -srcfolder "$work/image" -format UDZO "$work/Ote.dmg"
hdiutil verify "$work/Ote.dmg"
mkdir "$work/mount"
hdiutil attach -nobrowse -readonly -mountpoint "$work/mount" "$work/Ote.dmg"
mounted=true
verify_app "$work/mount/Ote.app"
hdiutil detach "$work/mount"
mounted=false
mv "$work/Ote.zip" "$work/Ote.dmg" "$out/"
