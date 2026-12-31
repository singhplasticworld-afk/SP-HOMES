#!/usr/bin/env bash
# Preview-only launcher for the separate SP HOMES 360 Expo app.
# Read the current public ERP origin; never edit the protected supervisor config.
set -euo pipefail
origin="$(python3 - <<'PY'
import pathlib
import re

settings = pathlib.Path('/etc/supervisor/conf.d/supervisord.conf').read_text()
expo = settings.split('[program:expo]', 1)[1].split('\n[', 1)[0]
match = re.search(r'EXPO_PACKAGER_PROXY_URL="(https://[^"\s]+)"', expo)
if not match:
    raise SystemExit('Current ERP preview origin is unavailable')
print(match.group(1))
PY
)"
cd /app/mobile
unset EXPO_PACKAGER_PROXY_URL
export EXPO_PUBLIC_BACKEND_URL="$origin"
export CI=1 EXPO_NO_TELEMETRY=1
exec /app/mobile/node_modules/.bin/expo start --web --tunnel --port 8084