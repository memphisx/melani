#!/usr/bin/env bash
# dmgbuild already tries to unmount several times and abandons the image on
# failure. Give transient volume users time to exit, then build a fresh image.
set -euo pipefail
arch=${1:?expected architecture}
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  if npm run build -- --arch "$arch" --publish never 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  if [[ "$attempt" == 3 ]] || ! grep -Eq 'Unable to detach device cleanly: hdiutil: .*Resource busy' "$log"; then
    exit "$status"
  fi
  delay=$((attempt * 15))
  echo "::warning::DMG volume busy on macOS $arch. Rebuilding in $delay seconds (attempt $((attempt + 1))/3)."
  sleep "$delay"
done
