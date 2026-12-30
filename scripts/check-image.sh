#!/bin/sh
set -eu
image=${1:-melani:local}
response=$(mktemp)
container=''
cleanup() {
  status=$?
  if [ -n "$container" ]; then
    if [ "$status" -ne 0 ]; then
      docker inspect --format '{{json .State}}' "$container" >&2 || :
      docker logs --tail 80 "$container" >&2 || :
    fi
    docker rm -f "$container" >/dev/null || :
  fi
  rm -f "$response"
  exit "$status"
}
trap cleanup EXIT
container=$(docker run -d --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1::8080 "$image")
url=http://$(docker port "$container" 8080/tcp)

# Docker can accept a connection before nginx is listening, then reset it.
# Retry only the initial fetch. Never compare partial responses or retry mismatches.
attempt=1
until curl --connect-timeout 1 --max-time 3 -fsS -o "$response" "$url/"; do
  if [ "$attempt" -ge 15 ] || [ "$(docker inspect --format '{{.State.Running}}' "$container")" != true ]; then
    echo "Container did not become ready after $attempt attempts" >&2
    exit 1
  fi
  attempt=$((attempt + 1))
  sleep 1
done
cmp "$response" dist/spa/index.html

verify_file() {
  curl --max-time 15 -fsS -o "$response" "$url/$1"
  cmp "$response" "$2"
}
for file in manifest.webmanifest melani-sw.js melani-192.png melani-512.png; do
  verify_file "$file" "dist/spa/$file"
done
verify_file LICENSE.txt LICENSE
verify_file source.zip dist/spa/source.zip
verify_file assets/eng.traineddata dist/spa/assets/eng.traineddata
verify_file assets/ell.traineddata dist/spa/assets/ell.traineddata
verify_file assets/greek.bin dist/spa/assets/greek.bin
asset=$(grep -Eo '/assets/[^"]+\.js' dist/spa/index.html | head -1)
test -n "$asset"
verify_file "${asset#/}" "dist/spa$asset"
test "$(curl --max-time 5 -sS -o /dev/null -w '%{http_code}' "$url/missing.js")" = 404
test "$(docker exec "$container" id -u)" != 0
echo "Container passed browser distribution checks."
