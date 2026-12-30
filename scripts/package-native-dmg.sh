#!/bin/bash
# Run from a logged-in macOS desktop with permission to automate Finder.
set -euo pipefail
cd "$(dirname "$0")/.."
app="${1:-release/MoviePrint.app}"
version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$app/Contents/Info.plist")"
output="release/MoviePrint-$version-macOS-arm64.dmg"
[[ "$(uname -m)" == arm64 && "$(uname -s)" == Darwin ]]
codesign --verify --deep --strict "$app"
for binary in "$app/Contents/MacOS/MoviePrintNativeHost" "$app/Contents/Resources/ffmpeg/ffmpeg"; do
    [[ "$(lipo -archs "$binary")" == arm64 ]]
done
work="$(mktemp -d)"
volume="MoviePrint $version"
mount="/Volumes/$volume"
if [[ -e "$mount" ]]; then
    echo "Eject $volume before building the installer." >&2
    exit 1
fi
cleanup() {
    if [[ -n "${attached:-}" ]]; then
        diskutil eject "$mount" || return 1
    fi
    rm -rf "$work"
}
trap cleanup EXIT
mkdir -p release
swift scripts/dmg-background.swift "$work"
diskutil image create blank --format RAW --size 128m --volumeName "$volume" "$work/blank.dmg"
diskutil image attach --nobrowse "$work/blank.dmg"
attached=yes
[[ -d "$mount" ]]
ditto --noextattr --noqtn --norsrc "$app" "$mount/MoviePrint.app"
ln -s /Applications "$mount/Applications"
cp LICENSE "$mount/.MoviePrint-License.txt"
cp "$app/Contents/Resources/icon.icns" "$mount/.VolumeIcon.icns"
SetFile -a C "$mount"
mkdir "$mount/.background"
tiffutil -cathidpicheck "$work/Install.png" "$work/Install@2x.png" -out "$mount/.background/Install.tiff"
osascript scripts/dmg-settings.applescript "$mount"
for attempt in {1..30}; do
    if [[ -s "$mount/.DS_Store" ]] && LC_ALL=C grep -aq pBBk "$mount/.DS_Store"; then break; fi
    sleep 1
done
LC_ALL=C grep -aq pBBk "$mount/.DS_Store" || { echo "Finder did not save the background bookmark." >&2; exit 1; }
codesign --verify --deep --strict "$mount/MoviePrint.app"
diskutil eject "$mount"
attached=
diskutil image create from --format UDZO "$work/blank.dmg" "$work/MoviePrint.dmg"
hdiutil verify "$work/MoviePrint.dmg"
mv "$work/MoviePrint.dmg" "$output"
(cd release && shasum -a 256 "$(basename "$output")" > "$(basename "$output").sha256")
echo "$output"
