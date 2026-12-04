#!/usr/bin/env bash
# Start this clone's run, wait for its app, and print the addresses to open it at
# (scripts/run-addresses.sh). Arguments go on to `aspire start`, such as --isolated.
#
# On macOS the run is started by launchd rather than by this shell, so it outlives the shell's
# process tree: an agent host such as T3 Code kills everything an agent started when its
# session restarts, a run started with `aspire start` included, even in a session of its own.
# Elsewhere this is a plain `aspire start`.
# Usage: scripts/start-run.sh [aspire start arguments ...]
set -euo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
apphost="$root/server/src/ScoreMap.AppHost/ScoreMap.AppHost.csproj"
unset NODE_USE_SYSTEM_CA # see docs/running-locally.md, "Starting a run"

if [ "$(uname)" = Darwin ]; then
  # One launchd job per clone, removed once `aspire start` has returned: the run carries on
  # without it.
  label="local.scoremap.run.$(printf %s "$root" | shasum | cut -c1-8)"
  domain="gui/$(id -u)"
  log="${TMPDIR:-/tmp}/$label.log"
  plist=$(mktemp -t "$label").plist
  args=""
  for arg in "$@"; do args+=" $(printf %q "$arg")"; done
  cat >"$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>-c</string>
    <string>export PATH=$(printf %q "$PATH"); cd $(printf %q "$root") &amp;&amp; exec aspire start$args</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>AbandonProcessGroup</key><true/>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict></plist>
PLIST
  launchctl bootout "$domain/$label" 2>/dev/null || true
  : >"$log"
  launchctl bootstrap "$domain" "$plist"
  until grep -qE 'AppHost started|rror' "$log" 2>/dev/null && ! launchctl print "$domain/$label" | grep -q 'state = running'; do sleep 1; done
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist"
  cat "$log"
  grep -q 'AppHost started' "$log" || exit 1
else
  (cd "$root" && aspire start "$@")
fi

aspire wait web --apphost "$apphost"
url=$(aspire describe --apphost "$apphost" --format json | jq -r '.resources[] | select(.displayName=="web") | .urls[0].url')
port=${url##*:}
"$root/scripts/run-addresses.sh" "${port%%/*}"
