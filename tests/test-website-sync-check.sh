#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d -t aiw-website-check.XXXXXX)"
trap 'rm -rf "$TMP" "$TMP-stale-before" "$TMP-malformed-before" "$TMP-fresh-before" "$TMP-stale.log" "$TMP-malformed.log" "$TMP-fresh.log"' EXIT

cp -a "$ROOT/website/data/." "$TMP/"
node - "$TMP/site-content.json" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
const value = JSON.parse(fs.readFileSync(file, 'utf8'));
value.hero.statsValues[0] = 'stale-fixture';
fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
NODE
cp -a "$TMP" "$TMP-stale-before"
if AIW_SYNC_DATA_DIR="$TMP" bash "$ROOT/scripts/sync-website-data.sh" --check >"$TMP-stale.log" 2>&1; then
  cat "$TMP-stale.log"
  echo "FAIL: stale mirror check unexpectedly passed" >&2
  exit 1
fi
if ! diff -qr "$TMP-stale-before" "$TMP" >/dev/null; then
  cat "$TMP-stale.log"
  echo "FAIL: stale check mode changed its fixture" >&2
  exit 1
fi

# A malformed generated file must also fail without being repaired or hidden.
printf '{not-json\n' >"$TMP/site-content.json"
cp -a "$TMP" "$TMP-malformed-before"
if AIW_SYNC_DATA_DIR="$TMP" bash "$ROOT/scripts/sync-website-data.sh" --check >"$TMP-malformed.log" 2>&1; then
  cat "$TMP-malformed.log"
  echo "FAIL: malformed mirror check unexpectedly passed" >&2
  exit 1
fi
if ! diff -qr "$TMP-malformed-before" "$TMP" >/dev/null; then
  cat "$TMP-malformed.log"
  echo "FAIL: malformed check mode changed its fixture" >&2
  exit 1
fi

rm -rf "$TMP" "$TMP-stale-before" "$TMP-malformed-before"
mkdir -p "$TMP"
cp -a "$ROOT/website/data/." "$TMP/"
AIW_SYNC_DATA_DIR="$TMP" bash "$ROOT/scripts/sync-website-data.sh" >/dev/null
cp -a "$TMP" "$TMP-fresh-before"
if ! AIW_SYNC_DATA_DIR="$TMP" bash "$ROOT/scripts/sync-website-data.sh" --check >"$TMP-fresh.log" 2>&1; then
  cat "$TMP-fresh.log"
  echo "FAIL: fresh mirror check failed" >&2
  exit 1
fi
if ! diff -qr "$TMP-fresh-before" "$TMP" >/dev/null; then
  cat "$TMP-fresh.log"
  echo "FAIL: fresh check mode changed its fixture" >&2
  exit 1
fi

echo "PASS: stale and malformed checks fail without mutation; fresh check passes without mutation"
