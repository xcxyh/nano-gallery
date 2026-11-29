#!/bin/bash
set -eu

warp() { warp-cli --accept-tos "$@"; }

warp-svc &
warp_pid=$!
proxy_pid=
trap 'kill "$warp_pid" ${proxy_pid:+"$proxy_pid"} 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT

for attempt in $(seq 1 12); do
  if warp status >/dev/null 2>&1; then break; fi
  sleep 1
done

if ! warp registration show >/dev/null 2>&1; then
  timeout 30 warp-cli --accept-tos registration new
fi
warp mode proxy
warp tunnel protocol set MASQUE
warp connect

socat TCP-LISTEN:40001,reuseaddr,fork,max-children=16 TCP:127.0.0.1:40000 &
proxy_pid=$!
wait -n "$warp_pid" "$proxy_pid"
