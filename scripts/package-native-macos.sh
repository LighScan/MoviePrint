#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT_DIR/release/MoviePrint.app"
NATIVE_PACKAGE="$ROOT_DIR/native/MoviePrintNativeHost"
NATIVE_RESOURCES="$NATIVE_PACKAGE/Resources/MoviePrintUI"

if [[ "$(uname -m)" != "arm64" ]]; then
  echo "MoviePrint native builds must run on an Apple Silicon Mac (arm64)." >&2
  echo "Current host architecture: $(uname -m)" >&2
  exit 1
fi

if ! command -v yarn >/dev/null 2>&1; then
  echo "Yarn is required. Install the project dependencies before packaging." >&2
  exit 1
fi

if ! command -v swift >/dev/null 2>&1; then
  echo "The Xcode Command Line Tools (including Swift) are required." >&2
  exit 1
fi

echo "Building the existing React renderer assets..."
cd "$ROOT_DIR"
yarn includeInDist
yarn build-renderer

if [[ ! -f "$ROOT_DIR/app/dist/renderer.prod.js" ]]; then
  echo "The React renderer bundle was not generated." >&2
  exit 1
fi

echo "Building the native Swift host..."
swift build --package-path "$NATIVE_PACKAGE" --configuration release
BUILD_DIR="$(swift build --package-path "$NATIVE_PACKAGE" --configuration release --show-bin-path)"

echo "Assembling the macOS application bundle..."
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources/MoviePrintUI"
cp "$BUILD_DIR/MoviePrintNativeHost" "$APP_DIR/Contents/MacOS/MoviePrintNativeHost"
cp "$NATIVE_RESOURCES/index.html" "$APP_DIR/Contents/Resources/MoviePrintUI/index.html"
ditto "$ROOT_DIR/app/dist" "$APP_DIR/Contents/Resources/MoviePrintUI/dist"

cat > "$APP_DIR/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>MoviePrintNativeHost</string>
  <key>CFBundleIdentifier</key>
  <string>org.movieprint.movieprint.native</string>
  <key>CFBundleName</key>
  <string>MoviePrint</string>
  <key>CFBundleDisplayName</key>
  <string>MoviePrint</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.3.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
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

if [[ "$MACHO_COUNT" -eq 0 ]]; then
  echo "No Mach-O executable was found in the application bundle." >&2
  exit 1
fi

echo "Native host package created: $APP_DIR"
echo "Verified Mach-O files: $MACHO_COUNT (arm64 only)"
echo "Note: renderer-to-native service migration is still in progress; this is not a feature-complete build."
