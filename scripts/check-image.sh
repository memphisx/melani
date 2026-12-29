#!/bin/sh
set -eu
image=${1:-melani:local}
container=$(docker run -d --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1::8080 "$image")
trap 'docker rm -f "$container" >/dev/null' EXIT
url=http://$(docker port "$container" 8080/tcp)
curl --retry 6 --retry-connrefused --retry-delay 1 -fsS "$url/" | cmp - dist/spa/index.html
curl -fsS "$url/LICENSE.txt" | cmp - LICENSE
curl -fsS "$url/source.zip" | cmp - dist/spa/source.zip
asset=$(grep -Eo '/assets/[^"]+\.js' dist/spa/index.html | head -1)
test -n "$asset"
curl -fsS "$url$asset" | cmp - "dist/spa$asset"
test "$(curl -s -o /dev/null -w '%{http_code}' "$url/missing.js")" = 404
test "$(docker exec "$container" id -u)" != 0
echo "Container passed browser distribution checks."
