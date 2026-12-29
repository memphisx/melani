#!/usr/bin/env bash
# Inspect the shipped binary without running it on the build host.
set -euo pipefail
version=${1:?expected version}
arch=${2:?expected architecture}
case "$arch" in
  x64) expected=x86_64 ;;
  arm64) expected=arm64 ;;
  *) echo "Unknown Mac target: $arch" >&2; exit 1 ;;
esac
base="melani-$version-mac-$arch"
binary=$(mktemp)
trap 'rm -f "$binary"' EXIT
unzip -p "$base.zip" Melani.app/Contents/MacOS/Melani > "$binary"
actual=$(lipo -archs "$binary")
if [[ "$actual" != "$expected" ]]; then
  echo "Expected $expected in $base.zip, found $actual" >&2
  exit 1
fi
echo "$base.zip contains a $actual executable"
hdiutil verify "$base.dmg"
