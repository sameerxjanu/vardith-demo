#!/usr/bin/env bash
# Build public/: only the files the site serves, plus security headers.
# Run from anywhere; deploy with `npm run deploy` from the product-demo root so ./functions is picked up.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/public"
served=(index.html css js fonts assets evidence data)

for path in "${served[@]}"; do
  [ -e "$root/$path" ] || { echo "build-public: missing $path" >&2; exit 1; }
done
for file in data/firm.json data/corpus.json; do
  [ -f "$root/$file" ] || { echo "build-public: missing $file (run stack/build_corpus.py)" >&2; exit 1; }
done

rm -rf "$out"
mkdir -p "$out"
for path in "${served[@]}"; do
  cp -R "$root/$path" "$out/$path"
done
find "$out" \( -name '.DS_Store' -o -name '*.map' -o -name '*.test.js' \) -delete

cat > "$out/_headers" <<'HEADERS'
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
HEADERS

echo "build-public: $(find "$out" -type f | wc -l | tr -d ' ') files in $out"
