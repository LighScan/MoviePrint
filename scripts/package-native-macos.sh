#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT_DIR/release/MoviePrint.app"
NATIVE_PACKAGE="$ROOT_DIR/native/MoviePrintNativeHost"
NATIVE_RESOURCES="$NATIVE_PACKAGE/Resources/MoviePrintUI"
FFMPEG_DIR="${MOVIEPRINT_FFMPEG_DIR:-$ROOT_DIR/ffmpeg-dist}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "MoviePrint native application packaging must run on macOS." >&2
  echo "Current host OS: $(uname -s)" >&2
  exit 1
fi

HOST_ARCH="$(uname -m)"
if [[ "$HOST_ARCH" != "arm64" ]]; then
  echo "MoviePrint packaging requires a native Apple Silicon (arm64) process; found $HOST_ARCH." >&2
  exit 1
fi

SKIP_RENDERER_BUILD="${MOVIEPRINT_SKIP_RENDERER_BUILD:-0}"
SKIP_SWIFT_BUILD="${MOVIEPRINT_SKIP_SWIFT_BUILD:-0}"

if [[ "$SKIP_RENDERER_BUILD" != "1" ]] && ! command -v yarn >/dev/null 2>&1; then
  echo "Yarn is required unless MOVIEPRINT_SKIP_RENDERER_BUILD=1 is set." >&2
  exit 1
fi

if ! command -v swift >/dev/null 2>&1; then
  echo "The Xcode Command Line Tools (including Swift) are required." >&2
  exit 1
fi

if [[ "$SKIP_RENDERER_BUILD" != "1" ]]; then
  echo "Building the existing React renderer assets..."
  cd "$ROOT_DIR"
  yarn includeInDist
  MOVIEPRINT_NATIVE_BUILD=1 yarn build-renderer-native
fi

for REQUIRED_FILE in \
  "$ROOT_DIR/app/dist/renderer.prod.js" \
  "$ROOT_DIR/app/dist/renderer.css" \
  "$ROOT_DIR/app/dist/weights/ssd_mobilenetv1_model-weights_manifest.json" \
  "$ROOT_DIR/app/dist/weights/face_landmark_68_model-weights_manifest.json" \
  "$ROOT_DIR/app/dist/weights/age_gender_model-weights_manifest.json" \
  "$ROOT_DIR/app/dist/weights/face_recognition_model-weights_manifest.json" \
  "$ROOT_DIR/resources/icon.icns" \
  "$FFMPEG_DIR/ffmpeg" \
  "$FFMPEG_DIR/BUILDINFO.txt" \
  "$NATIVE_RESOURCES/index.html"; do
  if [[ ! -s "$REQUIRED_FILE" ]]; then
    echo "Required native app resource is missing or empty: $REQUIRED_FILE" >&2
    exit 1
  fi
done

node "$ROOT_DIR/scripts/verify-native-renderer-assets.mjs" "$ROOT_DIR/app/dist"

if [[ "$SKIP_SWIFT_BUILD" != "1" ]]; then
  echo "Building the native Swift host..."
  swift build --package-path "$NATIVE_PACKAGE" --configuration release --arch arm64
fi
BUILD_DIR="$(swift build --package-path "$NATIVE_PACKAGE" --configuration release --arch arm64 --show-bin-path)"
if [[ ! -x "$BUILD_DIR/MoviePrintNativeHost" ]]; then
  echo "The native Swift executable is missing: $BUILD_DIR/MoviePrintNativeHost" >&2
  exit 1
fi

echo "Assembling the macOS application bundle..."
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources/MoviePrintUI" "$APP_DIR/Contents/Resources/ffmpeg"
cp "$BUILD_DIR/MoviePrintNativeHost" "$APP_DIR/Contents/MacOS/MoviePrintNativeHost"
cp "$ROOT_DIR/resources/icon.icns" "$APP_DIR/Contents/Resources/icon.icns"
cp "$NATIVE_RESOURCES/index.html" "$APP_DIR/Contents/Resources/MoviePrintUI/index.html"
ditto "$ROOT_DIR/app/dist" "$APP_DIR/Contents/Resources/MoviePrintUI/dist"
cp "$FFMPEG_DIR/ffmpeg" "$APP_DIR/Contents/Resources/ffmpeg/ffmpeg"
cp "$FFMPEG_DIR/BUILDINFO.txt" "$APP_DIR/Contents/Resources/ffmpeg/BUILDINFO.txt"
ditto "$FFMPEG_DIR/licenses" "$APP_DIR/Contents/Resources/ffmpeg/licenses"
chmod 755 "$APP_DIR/Contents/Resources/ffmpeg/ffmpeg"
codesign --force --sign - "$APP_DIR/Contents/Resources/ffmpeg/ffmpeg"

BUILD_COMMIT="${GITHUB_SHA:-$(git -C "$ROOT_DIR" rev-parse HEAD 2>/dev/null || printf 'unknown')}"

cat > "$APP_DIR/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>MoviePrintNativeHost</string>
  <key>CFBundleIdentifier</key>
  <string>org.movieprint.movieprint</string>
  <key>CFBundleName</key>
  <string>MoviePrint</string>
  <key>CFBundleDisplayName</key>
  <string>MoviePrint</string>
  <key>CFBundleIconFile</key>
  <string>icon.icns</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>5.0.3</string>
  <key>CFBundleVersion</key>
  <string>5.0.3</string>
  <key>MoviePrintGitCommit</key>
  <string>${BUILD_COMMIT}</string>
  <key>NSDesktopFolderUsageDescription</key>
  <string>MoviePrint saves diagnostic logs on your Desktop when an error occurs.</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSPrincipalClass</key>
  <string>NSApplication</string>
</dict>
</plist>
PLIST

# This unsigned/ad-hoc signed bundle is for local development only.
# A Developer ID signing identity and notarization workflow are release requirements.
codesign --force --deep --sign - "$APP_DIR"
codesign --verify --deep --strict "$APP_DIR"
plutil -lint "$APP_DIR/Contents/Info.plist"

echo "Auditing every Mach-O binary in the application bundle..."
MACHO_COUNT=0
while IFS= read -r -d '' CANDIDATE; do
  if file -b "$CANDIDATE" | grep -q "Mach-O"; then
    BINARY_ARCHS="$(lipo -archs "$CANDIDATE")"
    echo "$CANDIDATE: $BINARY_ARCHS"
    if [[ "$BINARY_ARCHS" != "arm64" ]]; then
      echo "Expected an arm64-only binary; found $BINARY_ARCHS in $CANDIDATE" >&2
      exit 1
    fi
    MACHO_COUNT=$((MACHO_COUNT + 1))
  fi
done < <(find "$APP_DIR/Contents" -type f -print0)

if find "$APP_DIR/Contents" -iname '*Electron Framework*' -o -iname '*Chromium Framework*' -o -iname 'node.framework' | grep -q .; then
  echo "Electron/Chromium runtime payload found in the native-only app bundle." >&2
  exit 1
fi

if [[ "$MACHO_COUNT" -eq 0 ]]; then
  echo "No Mach-O executable was found in the application bundle." >&2
  exit 1
fi

echo "Native host package created: $APP_DIR"
echo "Verified Mach-O files: $MACHO_COUNT (arm64 only)"
echo "Note: this is an ad-hoc-signed development build, not a notarized or feature-complete release."
