#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
for file in index.html styles.css app.js README.md; do test -s "$ROOT/$file"; done
grep -q 'STALE — NOT CONNECTED' "$ROOT/index.html"
grep -q 'NOT_RUN' "$ROOT/index.html"
grep -q 'expectedEpoch' "$ROOT/app.js"
grep -q 'expectedContentSha256' "$ROOT/app.js"
grep -q 'status === 409' "$ROOT/app.js"
grep -q 'credentials: '\''same-origin'\''' "$ROOT/app.js"
if grep -q 'innerHTML' "$ROOT/app.js"; then echo 'FAIL: innerHTML is forbidden'; exit 1; fi
if grep -Eq 'localStorage|sessionStorage' "$ROOT/app.js"; then echo 'FAIL: browser storage is forbidden'; exit 1; fi
printf '%s\n' 'PASS: viewer static smoke checks'
