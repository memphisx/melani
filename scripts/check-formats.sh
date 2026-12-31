#!/bin/sh
# Render only the generated synthetic samples, never a user's project.
set -eu
samples=${1:?Pass the sample directory printed by scripts/format-samples.mjs}
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
export LC_ALL=C
libreoffice --version
for file in report.docx report.odt public.pptx presenter.pptx; do
  mkdir "$out/$file"
  libreoffice "-env:UserInstallation=file://$out/profile" --headless --convert-to pdf --outdir "$out/$file" "$samples/$file"
  pdf="$out/$file/${file%.*}.pdf"
  pdfinfo "$pdf" | grep -Eq '^Pages: +2$'
  pdfimages -list "$pdf" | grep -Eq 'image +192 +192'
  pdftotext "$pdf" "$out/text"
  grep -Fq 'Harbour · Λιμάνι' "$out/text"
  case "$file" in
    report.*) grep -Fq 'Station report' "$out/text"; grep -Fq 'Field notes' "$out/text"; grep -Fq 'Harbour emblem' "$out/text" ;;
  esac
  grep -Fq 'Check the weather' "$out/text"
  if grep -Fq 'Private cue' "$out/text"; then
    echo "Private cue in $file audience pages" >&2
    exit 1
  fi
done
