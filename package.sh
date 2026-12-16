#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
umask 022
cd "$(dirname "$0")"

case "${1:-}" in
  --local) suffix=-local; ./build.sh ;;
  --notarize)
    : "${NOTARY_PROFILE:?Set NOTARY_PROFILE to a notarytool keychain profile}"
    suffix=
    ./build.sh --distribution ;;
  *) echo 'Usage: ./package.sh --local | --notarize' >&2; exit 2 ;;
esac
./test.sh

app=build/APPseat.app
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
output="build/APPseat-v$version$suffix-macOS-arm64.zip"
tmp=$(mktemp -d build/package.XXXXXXXX)
trap 'rm -rf "$tmp"' EXIT
archive() {
  ditto -c -k --norsrc --keepParent "$app" "$1"
}

if [ "$1" = --notarize ]; then
  archive "$tmp/submission.zip"
  xcrun notarytool submit "$tmp/submission.zip" --keychain-profile "$NOTARY_PROFILE" \
    --wait --output-format plist > "$tmp/result.plist"
  plutil -p "$tmp/result.plist"
  [ "$(plutil -extract status raw "$tmp/result.plist")" = Accepted ]
  xcrun stapler staple "$app"
fi
archive "$tmp/final.zip"
ditto -x -k "$tmp/final.zip" "$tmp/unpacked"
copy="$tmp/unpacked/APPseat.app"
codesign --verify --deep --strict "$copy"
if [ "$1" = --notarize ]; then
  xcrun stapler validate "$copy"
  spctl --assess --type execute --verbose "$copy"
fi
mv "$tmp/final.zip" "$output"
echo "$output"
