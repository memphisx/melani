#!/usr/bin/env bash
# Package the exact tested SPA with Android SDK tools, without a Gradle dependency tree.
set -euo pipefail
version=${1:-$(node -p 'require("./package.json").version')}
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set ANDROID_HOME to the Android SDK directory}}
tools="$sdk/build-tools/37.0.0"
platform="$sdk/platforms/android-36/android.jar"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{classes,res/drawable-nodpi} dist/android
for file in index.html source.zip LICENSE.txt; do test -s "dist/spa/$file"; done
cp src-electron/electron-assets/icons/melani.png "$work/res/drawable-nodpi/melani.png"
mkdir -p "$work/res/xml"
cp android/widget.xml "$work/res/xml/widget.xml"
"$tools/aapt2" compile --dir "$work/res" -o "$work/resources.zip"
# Use build time so beta and stable updates also increase monotonically.
version_code=$(( $(date +%s) - 1577836800 ))
"$tools/aapt2" link -o "$work/app.apk" -I "$platform" --manifest android/AndroidManifest.xml \
  --min-sdk-version 29 --target-sdk-version 36 --version-code "$version_code" --version-name "$version" \
  -A dist/spa "$work/resources.zip"
javac --release 17 -classpath "$platform" -d "$work/classes" android/MainActivity.java
"$tools/d8" --lib "$platform" --min-api 29 --output "$work" "$work"/classes/io/github/memphisx/melani/*.class
(cd "$work" && zip -q app.apk classes.dex)
"$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
if [[ -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  : "${ANDROID_KEYSTORE_PASSWORD:?Missing signing password}"
  printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$work/key.p12"
elif [[ -n "${ANDROID_KEYSTORE:-}" ]]; then
  : "${ANDROID_KEYSTORE_PASSWORD:?Missing signing password}"
  cp "$ANDROID_KEYSTORE" "$work/key.p12"
else
  echo "No release key supplied. This APK uses a temporary test key." >&2
  export ANDROID_KEYSTORE_PASSWORD="$(openssl rand -hex 24)"
  keytool -genkeypair -storetype PKCS12 -keystore "$work/key.p12" -alias melani \
    -storepass:env ANDROID_KEYSTORE_PASSWORD -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Melani test'
fi
apk="dist/android/melani-$version-android.apk"
"$tools/apksigner" sign --ks "$work/key.p12" --ks-pass env:ANDROID_KEYSTORE_PASSWORD \
  --ks-key-alias melani --out "$apk" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/zipalign" -c 4 "$apk"
"$tools/aapt2" dump badging "$apk" | grep -E '^(package:|sdkVersion:|targetSdkVersion:|launchable-activity:)'
unzip -p "$apk" assets/index.html | cmp - dist/spa/index.html
echo "$apk"
