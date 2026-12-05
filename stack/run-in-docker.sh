#!/usr/bin/env bash
# Build the image (network on, to download the models), then run with the network OFF.
# Meant for the GitHub Actions runner or another cloud machine, not a laptop.
#   INDUSTRY=finance SHARD=0/2 SKIP_MERGE=1 ./run-in-docker.sh   one part (what the workflow does)
#   INDUSTRY=all ./run-in-docker.sh                              everything, then write ../data/<id>/*.json
#   ONLY=extraction                                              only the extract.json tasks
set -euo pipefail

STACK="$(cd "$(dirname "$0")" && pwd)"
DATA="$(cd "$STACK/../data" && pwd)"
OUT="$STACK/out"
IMAGE="vardith-demo-stack"
INDUSTRY="${INDUSTRY:?set INDUSTRY to an industry id or all}"
SHARD="${SHARD:-0/1}"
ONLY_ARGS=()
if [ -n "${ONLY:-}" ]; then ONLY_ARGS=(--only "$ONLY"); fi

mkdir -p "$OUT"
docker build -t "$IMAGE" "$STACK"

docker run --rm --network none \
  -e GIT_SHA="${GIT_SHA:-unknown}" \
  -e RUNNER_LABEL="${RUNNER_LABEL:-Docker --network none}" \
  -v "$DATA:/data:ro" -v "$OUT:/out" \
  "$IMAGE" run --industry "$INDUSTRY" --data-root /data --out /out --shard "$SHARD" ${ONLY_ARGS[@]+"${ONLY_ARGS[@]}"}

if [ -z "${SKIP_MERGE:-}" ]; then
  docker run --rm --network none -v "$DATA:/data" -v "$OUT:/out" \
    "$IMAGE" merge --industry "$INDUSTRY" --data-root /data --parts /out
fi
