#!/usr/bin/env bash
# sync-to-host.sh
# Copies the Linux-native sandbox workspace to the WSL2 host path.
# Uses cp -a with an exclusion list (WSL DrvFS doesn't support rsync temp writes).

set -uo pipefail

SRC="/home/numa08/src/github.com/covelline/ms-agent-hackathon"
DST="/wsl.localhost/Ubuntu/home/numa08/src/github.com/covelline/ms-agent-hackathon"

EXCLUDES=(.git node_modules dist "*.log")

if [ ! -d "$DST" ]; then
  echo "ERROR: destination does not exist: $DST" >&2
  exit 1
fi

# Build find exclude args
PRUNE_ARGS=()
for ex in "${EXCLUDES[@]}"; do
  PRUNE_ARGS+=(-name "$ex" -prune -o)
done

# Copy each file individually to handle WSL DrvFS limitations
find "$SRC" \
  "${PRUNE_ARGS[@]}" \
  -type f -print | while read -r src_file; do
    rel="${src_file#$SRC/}"
    dst_file="$DST/$rel"
    dst_dir="$(dirname "$dst_file")"
    mkdir -p "$dst_dir" 2>/dev/null || true
    if cp "$src_file" "$dst_file" 2>/dev/null; then
      echo "  copied: $rel"
    else
      echo "  FAILED: $rel" >&2
    fi
done

echo "Sync complete: $SRC → $DST"
