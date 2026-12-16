#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
umask 022
cd "$(dirname "$0")"
APP='build/LiLi!.app'
RES="$APP/Contents/Resources"
sign=(--force --sign -)
if [ "${1:-}" = --distribution ]; then
  if [[ "${DEVELOPER_ID:-}" != "Developer ID Application: "* ]] ||
      ! security find-identity -v -p codesigning | grep -Fq "\"$DEVELOPER_ID\""; then
    echo 'Set DEVELOPER_ID to an installed Developer ID Application identity.' >&2
    exit 1
  fi
  sign=(--force --options runtime --timestamp --sign "$DEVELOPER_ID")
fi
if [ "${1:-}" != --ui ]; then
  [ "${1:-}" = --reuse ] || ./freeze.sh
  rm -rf "$APP"
  mkdir -p "$APP/Contents/MacOS" "$RES" build/AppIcon.iconset
  cp mac/Info.plist "$APP/Contents/"
  cp -R mac/{en,zh}.lproj "$RES/"
  swiftc -O -swift-version 5 -target arm64-apple-macos13.0 mac/main.swift -o "$APP/Contents/MacOS/LiLi"
  swift mac/icon.swift "$PWD/build/AppIcon.iconset"
  iconutil -c icns build/AppIcon.iconset -o "$RES/AppIcon.icns"
  ditto --norsrc build/dist/engine "$RES/engine"
  cp lib/homescreen/LICENSE "$RES/homescreen-mcp-LICENSE.txt"
  cp LICENSE "$RES/LiLi-LICENSE.txt"
  cp licenses.txt "$RES/"
  find "$RES/engine" -type f \( -name '*.dylib' -o -name '*.so' \) -exec codesign "${sign[@]}" {} +
  codesign "${sign[@]}" "$RES/engine/engine"
fi
rm -rf "$RES/ui"
mkdir "$RES/ui"
cp ui/{index.html,style.css,app.js,model.js,focus.js,demo.js,icon.png} "$RES/ui/"
plutil -lint "$APP/Contents/Info.plist"
chmod -R u+rwX,go+rX,go-w "$APP"
chmod 755 "$APP/Contents/MacOS/LiLi" "$RES/engine/engine"
codesign "${sign[@]}" "$APP"
codesign --verify --deep --strict "$APP"
