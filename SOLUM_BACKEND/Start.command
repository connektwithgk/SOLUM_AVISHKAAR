#!/bin/sh
cd "$(dirname "$0")" || exit 1
if [ -x ".venv/bin/python" ]; then
  .venv/bin/python server.py "$@"
else
  python3 server.py "$@"
fi
