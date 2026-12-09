#!/usr/bin/env bash
# Run every 5 minutes by the dropline-update timer that deploy.sh sets up.
# When BRANCH has a new version on GitHub, it waits until nobody is playing
# (30 minutes at most, so an update never waits forever), then runs deploy.sh.
#
# Log: journalctl -u dropline-update -n 20
set -euo pipefail

APP=/opt/dropline
SETTINGS=/etc/dropline.env
GAME_PORT=8787
MAX_WAIT=1800
SINCE=/run/dropline-update-since   # when the new version was first seen

BRANCH=main
. "$SETTINGS"

as_app() { runuser -u dropline -- env HOME="$APP/home" "$@"; }

as_app git -C "$APP/src" fetch --quiet origin "$BRANCH"
new=$(as_app git -C "$APP/src" rev-parse FETCH_HEAD)
if [ "$new" = "$(as_app git -C "$APP/src" rev-parse HEAD)" ]; then
  rm -f "$SINCE"
  exit 0
fi

[ -f "$SINCE" ] || date +%s >"$SINCE"
waited=$(( $(date +%s) - $(cat "$SINCE") ))
# No answer means the game server is down: updating can only help.
players=$(curl -fs "http://127.0.0.1:$GAME_PORT/health" | grep -o '"clients": *[0-9]*' | grep -o '[0-9]*$' || echo 0)
if [ "$players" -gt 0 ] && [ "$waited" -lt "$MAX_WAIT" ]; then
  echo "new version ${new:0:7} waiting: $players playing (waited $((waited / 60)) of $((MAX_WAIT / 60)) minutes)"
  exit 0
fi

echo "updating to ${new:0:7} ($players playing)"
rm -f "$SINCE"
# The new version's own deploy.sh, so changes to it apply right away.
as_app git -C "$APP/src" show "$new:deploy/deploy.sh" | bash
