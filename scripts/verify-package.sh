#!/usr/bin/env bash
# Run in the packaging output directory, before uploading artifacts.
set -euo pipefail
version=${1:?expected version}
arch=${2:?expected architecture}
base="melani-$version"
case "$RUNNER_OS" in
  Linux)
    # Electron Builder uses x86_64 for AppImage but x64 for the tarball.
    if [[ "$arch" == x64 && -f "$base-linux-x86_64.AppImage" ]]; then
      if [[ -e "$base-linux-x64.AppImage" ]]; then
        echo "Ambiguous AppImage outputs for $base" >&2
        exit 1
      fi
      mv "$base-linux-x86_64.AppImage" "$base-linux-x64.AppImage"
    fi
    files=("$base-linux-$arch.AppImage" "$base-linux-$arch.tar.gz") ;;
  Windows) files=("$base-win-$arch.exe" "$base-win-$arch.zip") ;;
  macOS) files=("$base-mac-$arch.dmg" "$base-mac-$arch.zip") ;;
  *) echo "Unexpected runner: $RUNNER_OS" >&2; exit 1 ;;
esac
for file in "${files[@]}"; do
  if [[ ! -s "$file" ]]; then
    echo "Missing or empty package: $file" >&2
    ls -lh >&2
    exit 1
  fi
done
if [[ "$RUNNER_OS" == macOS ]]; then
  shasum -a 256 "${files[@]}" > SHA256SUMS
else
  sha256sum "${files[@]}" > SHA256SUMS
fi
