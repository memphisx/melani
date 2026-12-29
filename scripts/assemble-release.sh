#!/usr/bin/env bash
# download-artifact keeps each platform's SHA256SUMS in its own directory.
set -euo pipefail
version=${1:?expected version}
mkdir release
for arch in x64 arm64; do
  for os in Linux Windows macOS; do
    dir="artifacts/desktop-$os-$arch"
    (cd "$dir" && sha256sum -c SHA256SUMS)
    case "$os" in
      Linux) target=linux; formats=(AppImage tar.gz) ;;
      Windows) target=win; formats=(exe zip) ;;
      macOS) target=mac; formats=(dmg zip) ;;
    esac
    for ext in "${formats[@]}"; do
      name="melani-$version-$target-$arch.$ext"
      test -s "$dir/$name"
      cp "$dir/$name" release/
    done
  done
done
apk="melani-$version-android.apk"
test -s "artifacts/android/$apk"
cp "artifacts/android/$apk" release/
test -s artifacts/browser/index.html
test -s artifacts/browser/source.zip
(cd artifacts/browser && zip -qr "../../release/melani-$version-browser.zip" .)
cp "artifacts/source-$GITHUB_SHA/source-$GITHUB_SHA.tar.gz" "release/melani-$version-source.tar.gz"
(cd release && sha256sum melani-* > SHA256SUMS && sha256sum -c SHA256SUMS)
