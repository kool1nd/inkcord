#!/bin/sh
cd "$(dirname "$0")" || exit 1
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/login; then
  exit 0
fi
HOST=0.0.0.0 PORT=8080 node server.js >> /tmp/inkcord.log 2>&1 &
i=0
while [ "$i" -lt 20 ]; do
  if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:8080/login; then
    exit 0
  fi
  i=$((i + 1))
  sleep 0.25
done
exit 1
