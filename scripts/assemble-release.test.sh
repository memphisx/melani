#!/usr/bin/env bash
set -euo pipefail
script="$PWD/scripts/assemble-release.sh"
verify="$PWD/scripts/verify-package.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
export GITHUB_SHA=abc
mkdir -p artifacts/{android,browser,source-abc}
echo apk > artifacts/android/melani-1.2.3-android.apk
echo html > artifacts/browser/index.html
echo source > artifacts/browser/source.zip
tar -czf artifacts/source-abc/source-abc.tar.gz artifacts/browser/index.html
for arch in x64 arm64; do
  for os in Linux Windows macOS; do
    dir="artifacts/desktop-$os-$arch"
    mkdir "$dir"
    case "$os" in
      Linux) files=(linux-${arch/x64/x86_64}.AppImage linux-$arch.tar.gz) ;;
      Windows) files=(win-$arch.exe win-$arch.zip) ;;
      macOS) files=(mac-$arch.dmg mac-$arch.zip) ;;
    esac
    for file in "${files[@]}"; do echo "$file" > "$dir/melani-1.2.3-$file"; done
    (cd "$dir" && RUNNER_OS="$os" bash "$verify" 1.2.3 "$arch")
  done
done
test -s artifacts/desktop-Linux-x64/melani-1.2.3-linux-x64.AppImage
test ! -e artifacts/desktop-Linux-x64/melani-1.2.3-linux-x86_64.AppImage
bash "$script" 1.2.3
test "$(wc -l < release/SHA256SUMS)" -eq 15
cmp artifacts/android/melani-1.2.3-android.apk release/melani-1.2.3-android.apk
unzip -tq release/melani-1.2.3-browser.zip
mv release good
SIGN_WINDOWS=true SIGN_MACOS=true bash "$script" 1.2.3
test "$(wc -l < release/SHA256SUMS)" -eq 19
for arch in x64 arm64; do
  grep -F "melani-1.2.3-win-$arch.exe" "release/melani-$arch.yml"
  grep -F "melani-1.2.3-mac-$arch.zip" "release/melani-$arch-mac.yml"
done
mv release signed
echo corrupt >> artifacts/desktop-Windows-arm64/melani-1.2.3-win-arm64.exe
if bash "$script" 1.2.3 > corrupt.log 2>&1; then exit 1; fi
grep -q 'FAILED' corrupt.log
echo 'Corrupted installer rejected as expected'
