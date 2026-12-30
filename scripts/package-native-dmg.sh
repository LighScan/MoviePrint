#!/bin/bash
# Install ds_store==1.3.4 mac_alias==2.2.4 in a Python virtual environment and activate it first.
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
mount="$work/volume"
cleanup() {
    if [[ -n "${attached:-}" ]]; then
        diskutil eject "$mount" || return 1
    fi
    rm -rf "$work"
}
trap cleanup EXIT
mkdir -p release "$mount"
swift scripts/dmg-background.swift "$work"
diskutil image create blank --format RAW --size 128m --volumeName MoviePrint "$work/blank.dmg"
diskutil image attach --nobrowse --mountPoint "$mount" "$work/blank.dmg"
attached=yes
ditto --noextattr --noqtn --norsrc "$app" "$mount/MoviePrint.app"
ln -s /Applications "$mount/Applications"
cp LICENSE "$mount/.MoviePrint-License.txt"
cp "$app/Contents/Resources/icon.icns" "$mount/.VolumeIcon.icns"
SetFile -a C "$mount"
tiffutil -cathidpicheck "$work/Install.png" "$work/Install@2x.png" -out "$mount/.background.tiff"
python3 scripts/dmg-settings.py "$mount"
codesign --verify --deep --strict "$mount/MoviePrint.app"
diskutil eject "$mount"
attached=
diskutil image create from --format UDZO "$work/blank.dmg" "$work/MoviePrint.dmg"
hdiutil verify "$work/MoviePrint.dmg"
mv "$work/MoviePrint.dmg" "$output"
(cd release && shasum -a 256 "$(basename "$output")" > "$(basename "$output").sha256")
echo "$output"
