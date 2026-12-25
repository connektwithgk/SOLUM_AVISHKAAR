#!/bin/sh
cd "$(dirname "$0")/dist" || exit 1
echo "Open http://127.0.0.1:8829/ in your browser. Press Control+C to stop."
exec python3 -m http.server 8829 --bind 127.0.0.1
