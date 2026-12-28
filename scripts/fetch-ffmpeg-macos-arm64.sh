#!/usr/bin/env bash
set -euo pipefail

TAG="n7.1.1-4"
VERSION="7.1.1"
EXPECTED_SHA256="31a56b291f0a91dc43d0d79d2a3d326b4c3bc1915a424b361ca6af6b791cc5fc"
ASSET="ffmpeg-$VERSION-macos-arm64.zip"
URL="https://github.com/myndrai/myndr-ffmpeg-lgpl/releases/download/$TAG/$ASSET"
DESTINATION="${1:-ffmpeg-dist}"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

mkdir -p "$DESTINATION"
curl --fail --location --retry 3 --retry-delay 2 "$URL" --output "$TEMP_DIR/$ASSET"
printf '%s  %s\n' "$EXPECTED_SHA256" "$TEMP_DIR/$ASSET" | shasum -a 256 --check

unzip -q "$TEMP_DIR/$ASSET" -d "$TEMP_DIR/unpacked"
test -x "$TEMP_DIR/unpacked/ffmpeg"
test -s "$TEMP_DIR/unpacked/BUILDINFO.txt"
test -d "$TEMP_DIR/unpacked/licenses"

ARCHS="$(lipo -archs "$TEMP_DIR/unpacked/ffmpeg")"
test "$ARCHS" = "arm64"

BUILD_INFO="$(cat "$TEMP_DIR/unpacked/BUILDINFO.txt")"
for required_flag in --disable-gpl --disable-nonfree --enable-videotoolbox --enable-libvpx --enable-libdav1d; do
  grep -Fq -- "$required_flag" <<<"$BUILD_INFO" || {
    echo "FFmpeg build metadata is missing required LGPL/codec flag: $required_flag" >&2
    exit 1
  }
done

NONSYSTEM_LINKS="$(otool -L "$TEMP_DIR/unpacked/ffmpeg" | tail -n +2 | awk '{print $1}' | grep -vE '^/usr/lib/|^/System/Library/' || true)"
if [[ -n "$NONSYSTEM_LINKS" ]]; then
  echo "FFmpeg has non-system dynamic dependencies:" >&2
  echo "$NONSYSTEM_LINKS" >&2
  exit 1
fi

if [[ "$(uname -m)" == "arm64" ]]; then
  BUILD_CONFIG="$("$TEMP_DIR/unpacked/ffmpeg" -buildconf 2>&1)"
  if grep -qi -- '--enable-gpl' <<<"$BUILD_CONFIG"; then
    echo "Refusing an FFmpeg build with GPL components." >&2
    exit 1
  fi
  if grep -qi -- '--enable-nonfree' <<<"$BUILD_CONFIG"; then
    echo "Refusing an FFmpeg build with non-free components." >&2
    exit 1
  fi

  FORMATS="$("$TEMP_DIR/unpacked/ffmpeg" -hide_banner -formats 2>&1)"
  for format in matroska ogg ogv avi mpeg; do
    grep -qi "$format" <<<"$FORMATS" || {
      echo "FFmpeg is missing required container support: $format" >&2
      exit 1
    }
  done

  CODECS="$("$TEMP_DIR/unpacked/ffmpeg" -hide_banner -codecs 2>&1)"
  for codec in h264 mpeg4 mpeg2video theora vp8 vp9; do
    grep -qi "$codec" <<<"$CODECS" || {
      echo "FFmpeg is missing required decoder support: $codec" >&2
      exit 1
    }
  done

  ENCODERS="$("$TEMP_DIR/unpacked/ffmpeg" -hide_banner -encoders 2>&1)"
  for encoder in h264_videotoolbox libvpx mpeg4 mpeg2video; do
    grep -qi "$encoder" <<<"$ENCODERS" || {
      echo "FFmpeg is missing required encoder support: $encoder" >&2
      exit 1
    }
  done
else
  echo "Intel host: verified the arm64 FFmpeg checksum, architecture, build metadata and linked libraries without executing the arm64 binary."
fi
rm -rf "$DESTINATION"
mkdir -p "$DESTINATION"
cp "$TEMP_DIR/unpacked/ffmpeg" "$DESTINATION/ffmpeg"
cp "$TEMP_DIR/unpacked/BUILDINFO.txt" "$DESTINATION/BUILDINFO.txt"
cp -R "$TEMP_DIR/unpacked/licenses" "$DESTINATION/licenses"
chmod 755 "$DESTINATION/ffmpeg"
echo "Verified static LGPL-only FFmpeg $VERSION ($TAG, arm64)."
