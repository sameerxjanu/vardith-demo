#!/usr/bin/env bash
# Build the image (network on, to download the models), then run with the network OFF.
# Meant for the GitHub Actions runner or another cloud machine, not a laptop.
#   SHARD=0/4 SKIP_MERGE=1 ./run-in-docker.sh   one of four parts (what the workflow does)
#   ./run-in-docker.sh                          everything, then write ../data/*.json
set -euo pipefail

STACK="$(cd "$(dirname "$0")" && pwd)"
DATA="$(cd "$STACK/../data" && pwd)"
OUT="$STACK/out"
IMAGE="vardith-demo-stack"
SHARD="${SHARD:-0/1}"

mkdir -p "$OUT"
docker build -t "$IMAGE" "$STACK"

docker run --rm --network none \
  -e GIT_SHA="${GIT_SHA:-unknown}" \
  -e RUNNER_LABEL="${RUNNER_LABEL:-Docker --network none}" \
  -v "$DATA:/data:ro" -v "$OUT:/out" \
  "$IMAGE" run --data /data --out /out --shard "$SHARD"

if [ -z "${SKIP_MERGE:-}" ]; then
  docker run --rm --network none -v "$DATA:/data" -v "$OUT:/out" \
    "$IMAGE" merge --data /data --parts /out
fi
