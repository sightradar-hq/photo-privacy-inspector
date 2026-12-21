#!/usr/bin/env bash
# Full test run on a Linux machine: fixtures, packages, unit tests, headless Chromium e2e.
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --ignore-scripts --no-audit --no-fund >/dev/null 2>&1 || npm install --ignore-scripts --no-audit --no-fund >/dev/null
python3 -c "import PIL, piexif" 2>/dev/null || python3 -m pip install -q --user Pillow piexif 2>/dev/null || python3 -m pip install -q --user --break-system-packages Pillow piexif
python3 tests/fixtures/make_fixtures.py
npm run package
rm -rf evidence && mkdir -p evidence
set +e
node --test tests/unit/*.test.mjs > evidence/unit.txt 2>&1; U=$?
tail -15 evidence/unit.txt
npx playwright install chromium >/dev/null 2>&1
npx playwright test > evidence/e2e.txt 2>&1; E=$?
cat evidence/e2e.txt | tail -80
echo "unit exit $U, e2e exit $E"
exit $(( U || E ))
