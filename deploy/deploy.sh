#!/usr/bin/env bash
# Builds and starts the site on a Docker host: bash deploy/deploy.sh <ssh-host>
# Secrets live on the server in /opt/miss-you-mom/.env and are never uploaded from here.
set -euo pipefail
HOST="${1:?usage: bash deploy/deploy.sh <ssh-host>}"
tar --exclude=node_modules --exclude=build --exclude=.next --exclude=private --exclude=.claude --exclude=.env --exclude=data --exclude=.git -czf - . \
  | ssh "$HOST" 'set -e; mkdir -p /opt/miss-you-mom/data; rm -rf /opt/miss-you-mom/src-new; mkdir /opt/miss-you-mom/src-new; tar -xzf - -C /opt/miss-you-mom/src-new'
ssh "$HOST" bash -s <<'EOF'
set -euo pipefail
cd /opt/miss-you-mom
test -f .env || { echo "Create /opt/miss-you-mom/.env first (see .env.example)"; exit 1; }
chown 1000:1000 data
docker build -q -t miss-you-mom:latest src-new >/dev/null
rm -rf src && mv src-new src
# A restart ends live calls, so wait up to two minutes for them to finish.
for _ in $(seq 24); do
  curl -fs http://127.0.0.1:4130/healthz | grep -q '"calls":[1-9]' || break
  sleep 5
done
docker rm -f miss-you-mom >/dev/null 2>&1 || true
docker run -d --name miss-you-mom --restart unless-stopped --env-file .env -e HOST=0.0.0.0 -e DATA_DIR=/data \
  -v /opt/miss-you-mom/data:/data -p 127.0.0.1:4130:4130 --memory 1g miss-you-mom:latest >/dev/null
for _ in $(seq 20); do curl -fs http://127.0.0.1:4130/healthz >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:4130/healthz && echo " deployed"
EOF
