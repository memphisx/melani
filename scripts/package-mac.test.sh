#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export PATH="$work:$PATH" work
cat > "$work/npm" <<'MOCK'
#!/usr/bin/env bash
set -eu
[[ "$*" == 'run build -- --arch arm64 --publish never' ]]
echo build >> "$work/calls"
case "$scenario" in
  success) exit 0 ;;
  unrelated) echo 'compile failed: Resource busy' >&2; exit 7 ;;
  transient) if [[ $(wc -l < "$work/calls") -gt 1 ]]; then exit 0; fi ;;
  changed) if [[ $(wc -l < "$work/calls") -gt 1 ]]; then exit 9; fi ;;
esac
echo "DMGError: Unable to detach device cleanly: hdiutil: couldn't eject \"disk2\" - Resource busy" >&2
exit 4
MOCK
printf '#!/bin/sh\necho "$1" >> "$work/delays"\n' > "$work/sleep"
chmod +x "$work/npm" "$work/sleep"
check() {
  : > "$work/calls"
  : > "$work/delays"
  local status=0
  scenario="$1" bash scripts/package-mac.sh arm64 > "$work/log" || status=$?
  if [[ "$status" != "$2" || $(wc -l < "$work/calls") -ne "$3" || $(paste -sd, "$work/delays") != "$4" ]]; then
    cat "$work/log"
    echo "Failed scenario $1" >&2
    exit 1
  fi
  echo "Passed $1"
}
check success 0 1 ''
check unrelated 7 1 ''
check transient 0 2 15
check changed 9 2 15
check persistent 4 3 15,30
