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
[ -f "$root/data/industries.json" ] || { echo "build-public: missing data/industries.json" >&2; exit 1; }
# Every industry listed must have the two files the live endpoint reads.
node -e '
  const fs = require("fs"); const root = process.argv[1];
  const ids = JSON.parse(fs.readFileSync(root + "/data/industries.json", "utf8")).map((entry) => entry.id);
  const missing = ids.flatMap((id) => ["firm.json", "corpus.json"].map((name) => `data/${id}/${name}`))
    .filter((file) => !fs.existsSync(`${root}/${file}`));
  if (!ids.length || missing.length) { console.error("build-public: missing " + (missing.join(", ") || "industries")); process.exit(1); }
' "$root"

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
