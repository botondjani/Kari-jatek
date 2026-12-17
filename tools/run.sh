#!/bin/sh
# Szimuláció minden pályán párhuzamosan. Pl.: tools/run.sh n=20 teams=0,0,1,1
cd "$(dirname "$0")/.." || exit 1
OUT=${TMPDIR:-/tmp}/kari-sim; mkdir -p "$OUT"
npx rolldown tools/sim.ts --platform node --format esm --file "$OUT/sim.mjs" >/dev/null || exit 1
for l in sziget padlo polcok szakadek; do node "$OUT/sim.mjs" levels=$l "$@" > "$OUT/$l.txt" & done
wait; cat "$OUT"/*.txt
