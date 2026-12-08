#!/usr/bin/env bash
# Print the addresses a run's app answers at: this machine, the local network (for a phone or
# another computer) and Tailscale, when it's installed and up. Each is checked, and marked when
# it doesn't answer.
# Usage: scripts/run-addresses.sh [port] [query]   (port: default 5173, a plain run's app; query: a
# prototype's params, such as '?tabsProto=espn-trimmed&upfrontProto=B', added to each address)
set -u
port=${1:-5173}
query=${2:-}
[ -n "$query" ] && query="/?${query#\?}"

# This machine's address on the local network: macOS, then Linux, then Windows (Git Bash).
lan_ip() {
  local ip
  for interface in en0 en1; do
    ip=$(ipconfig getifaddr "$interface" 2>/dev/null) && [ -n "$ip" ] && { echo "$ip"; return; }
  done
  ip=$(hostname -I 2>/dev/null | awk '{print $1}') && [ -n "$ip" ] && { echo "$ip"; return; }
  ipconfig 2>/dev/null | grep -E 'IPv4' | grep -vE ': (100\.|169\.254\.)' | head -1 | sed -E 's/.*: *//' | tr -d '\r'
}

show() {
  local label=$1 url=$2 status
  status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url")
  if [ "$status" = 200 ]; then echo "$label $url$query"; else echo "$label $url$query  (not answering: $status)"; fi
}

show "This machine: " "http://localhost:$port"
ip=$(lan_ip)
if [ -n "$ip" ]; then show "Local network:" "http://$ip:$port"; else echo "Local network: no address found"; fi
if command -v tailscale >/dev/null && tailscale ip -4 >/dev/null 2>&1; then
  name=$(tailscale status --json 2>/dev/null | grep -m1 -oE '"DNSName": *"[^"]+"' | sed -E 's/.*"([^"]+)"$/\1/; s/\.$//')
  # The machine's name rather than its 100.x address: it doesn't change, and opening it starts
  # Tailscale on a device where it's off.
  [ -n "$name" ] && show "Tailscale:    " "http://$name:$port"
fi
