#!/bin/sh
# Start Ollama on the loopback address (the only network that exists here), then run the pipeline.
set -eu
if [ "${1:-run}" = "run" ]; then
  ollama serve >/tmp/ollama.log 2>&1 &
  tries=0
  until ollama list >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -gt 60 ]; then echo "Ollama did not start" >&2; cat /tmp/ollama.log >&2; exit 1; fi
    sleep 1
  done
fi
exec /opt/venv/bin/python /app/run.py "$@"
