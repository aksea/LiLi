#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
APP=build/APPseat.app
RES="$APP/Contents/Resources"
if [ "${1:-}" != --ui ]; then
  [ "${1:-}" = --reuse ] || ./freeze.sh
  mkdir -p "$APP/Contents/MacOS" "$RES" build/AppIcon.iconset
  cp mac/Info.plist "$APP/Contents/"
  swiftc -O -swift-version 5 -target arm64-apple-macos13.0 mac/main.swift -o "$APP/Contents/MacOS/APPseat"
  swift mac/icon.swift "$PWD/build/AppIcon.iconset"
  iconutil -c icns build/AppIcon.iconset -o "$RES/AppIcon.icns"
  ditto build/dist/engine "$RES/engine"
  cp lib/homescreen/LICENSE "$RES/homescreen-mcp-LICENSE.txt"
  cp LICENSE "$RES/APPseat-LICENSE.txt"
  cp licenses.txt "$RES/"
fi
ditto ui "$RES/ui"
plutil -lint "$APP/Contents/Info.plist"
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
