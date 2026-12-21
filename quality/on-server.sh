#!/usr/bin/env bash
# Runs the test calls where the keys already are, without copying a key: bash quality/on-server.sh <ssh-host> <label> [kinds]
# The family's stored data is not mounted, so no real memory or voice can be read.
set -euo pipefail
cd "$(dirname "$0")/.."
npx esbuild quality/run.mts --bundle --platform=node --format=esm --target=node22 --log-level=error \
  --banner:js='import{createRequire}from"node:module";const require=createRequire(import.meta.url);' --outfile=build/quality.mjs
tail -c +1 build/quality.mjs | ssh -o BatchMode=yes "$1" "docker run --rm -i --env-file /opt/miss-you-mom/.env --memory 512m -e SPEECH_DELAY=${SPEECH_DELAY:-700} -e LINES_AT_ONCE=${LINES_AT_ONCE:-4} -e MANY=${MANY:-0} miss-you-mom:latest \
  sh -c 'cat > /tmp/q.mjs && node /tmp/q.mjs $2 ${3:-}'" > "quality/results/$2.json"
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1]));console.log(r.label,r.model,r.results.length,"cases, errors:",r.results.filter(x=>x.error).length)' "quality/results/$2.json"
