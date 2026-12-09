#!/usr/bin/env bash
# Puts Dropline online on this server, or updates it to the newest main.
# Safe to run again: every run checks first and changes only Dropline's own things.
#
#   First time:  sudo bash deploy.sh <name>.duckdns.org
#   Update:      sudo bash /opt/dropline/src/deploy/deploy.sh
#
# Settings live in /etc/dropline.env (written on the first run):
#   DOMAIN   the web address, for example dropline.duckdns.org
#   INVITE   the invite code; set it to empty to open the game to everyone
#   BRANCH   the branch to run (default: main)
#   STATS_KEY  password of the stats page, https://<DOMAIN>/stats?key=<STATS_KEY>
#   AUTO_UPDATE  yes: every 5 minutes, update to the newest BRANCH when nobody
#                plays (see update.sh); no: update only by running this script
#
# Match numbers and feedback are kept in /var/lib/dropline, apart from the code,
# so updates never touch them.
set -euo pipefail

APP=/opt/dropline
REPO=https://github.com/cesko63/dropline.git
NODE_VERSION=v22.23.5
PNPM_VERSION=10.28.0
GAME_PORT=8787
SETTINGS=/etc/dropline.env

say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nSTOPPED: %s\nNothing else was changed.\n' "$*" >&2; exit 1; }

# Everything runs inside main, so when the script is piped in (curl ... | bash),
# bash has read all of it before any command can swallow the rest of the pipe.
main() {
[ "$(id -u)" = 0 ] || fail "run it with sudo"

# ---- Settings --------------------------------------------------------------
DOMAIN="" INVITE="" BRANCH=main STATS_KEY="" AUTO_UPDATE=yes
[ -f "$SETTINGS" ] && . "$SETTINGS"
[ -n "${1:-}" ] && DOMAIN="$1"
[ -n "$DOMAIN" ] || fail "give the web address, for example: sudo bash deploy.sh dropline.duckdns.org"
if [ ! -f "$SETTINGS" ]; then
  INVITE=$(od -An -N5 -tx1 /dev/urandom | tr -d ' \n')
fi
# Made once, also on a server set up before the stats page existed.
[ -n "$STATS_KEY" ] || STATS_KEY=$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')
printf 'DOMAIN=%s\nINVITE=%s\nBRANCH=%s\nSTATS_KEY=%s\nAUTO_UPDATE=%s\n' "$DOMAIN" "$INVITE" "$BRANCH" "$STATS_KEY" "$AUTO_UPDATE" >"$SETTINGS"
chmod 600 "$SETTINGS"

# ---- Checks before changing anything ----------------------------------------
say "Checking the server"
MY_IPS=$(hostname -I)
DNS_IP=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1 {print $1}')
case " $MY_IPS " in
  *" $DNS_IP "*) ;;
  *) fail "$DOMAIN points to '${DNS_IP:-nothing}', not this server ($MY_IPS). Set the IP on duckdns.org and wait a minute." ;;
esac

# Ports 80 and 443 must be free, or already held by the Caddy this script set up.
for port in 80 443; do
  holder=$(ss -ltnpH "sport = :$port" | grep -o 'users:(("[^"]*' | cut -d'"' -f2 | sort -u | tr '\n' ' ' || true)
  if [ -n "$holder" ] && { [ "$holder" != "caddy " ] || ! grep -q '^# dropline' /etc/caddy/Caddyfile 2>/dev/null; }; then
    fail "port $port is already used by: $holder(probably SOLREAPER). Send this message to Claude to adapt the setup."
  fi
done
holder=$(ss -ltnpH "sport = :$GAME_PORT" | grep -o 'users:(("[^"]*' | cut -d'"' -f2 | sort -u || true)
if [ -n "$holder" ] && [ "$holder" != node ]; then
  fail "port $GAME_PORT is already used by: $holder"
fi

# ---- System pieces ------------------------------------------------------------
# Building the game needs about 600 MB; swap keeps a 1 GB server from running out.
if [ "$(swapon --noheadings | wc -l)" = 0 ]; then
  say "Adding 2 GB of swap"
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

say "Installing tools"
apt-get update -qq
apt-get install -y -qq git curl xz-utils ca-certificates gnupg >/dev/null
if ! command -v caddy >/dev/null; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt >/etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq
  apt-get install -y -qq caddy >/dev/null
fi

id dropline >/dev/null 2>&1 || useradd --system --home-dir "$APP/home" --shell /usr/sbin/nologin dropline
mkdir -p "$APP/home"

# Dropline's own Node, so whatever Node SOLREAPER uses is left alone.
if [ "$("$APP/node/bin/node" -v 2>/dev/null)" != "$NODE_VERSION" ]; then
  say "Installing Node $NODE_VERSION for Dropline only"
  rm -rf "$APP/node" && mkdir -p "$APP/node"
  curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-linux-x64.tar.xz" | tar -xJ -C "$APP/node" --strip-components=1
fi
export PATH="$APP/node/bin:$PATH"
[ "$(pnpm -v 2>/dev/null)" = "$PNPM_VERSION" ] || npm install -g --silent "pnpm@$PNPM_VERSION"
chown -R dropline:dropline "$APP"

as_app() { runuser -u dropline -- env HOME="$APP/home" PATH="$PATH" "$@"; }

# ---- The game -------------------------------------------------------------------
say "Getting the newest $BRANCH"
[ -d "$APP/src/.git" ] || as_app git clone --quiet "$REPO" "$APP/src"
as_app git -C "$APP/src" fetch --quiet origin "$BRANCH"
as_app git -C "$APP/src" reset --quiet --hard FETCH_HEAD
echo "version $(as_app git -C "$APP/src" log -1 --format='%h %s')"

say "Building the game page"
cd "$APP/src"
as_app pnpm install --frozen-lockfile --silent
as_app env VITE_SERVER_URL="wss://$DOMAIN/ws" pnpm build >/dev/null
rm -rf "$APP/www.new"
cp -r packages/client/dist "$APP/www.new"
rm -rf "$APP/www.old"
[ -d "$APP/www" ] && mv "$APP/www" "$APP/www.old"
mv "$APP/www.new" "$APP/www"
rm -rf "$APP/www.old"

say "Starting the game server"
cat >/etc/systemd/system/dropline.service <<EOF
[Unit]
Description=Dropline game server
After=network.target

[Service]
User=dropline
WorkingDirectory=$APP/src/packages/server
Environment=PATH=$APP/node/bin:/usr/bin:/bin
Environment=HOST=127.0.0.1
Environment=PORT=$GAME_PORT
# Match numbers and feedback: /var/lib/dropline, made by systemd and kept across updates.
StateDirectory=dropline
Environment=STATS_DIR=/var/lib/dropline
# STATS_KEY, read by systemd (as root) from the settings file.
EnvironmentFile=$SETTINGS
ExecStart=$APP/src/packages/server/node_modules/.bin/tsx src/index.ts
Restart=always
RestartSec=3
# Dropline can never take the memory SOLREAPER needs.
MemoryMax=450M

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --quiet dropline
systemctl restart dropline

say "Setting up the web address and its padlock"
{
  echo "# dropline: written by deploy.sh, changes here are lost on the next run"
  echo "$DOMAIN {"
  echo "	route {"
  if [ -n "$INVITE" ]; then
    echo "		@link query invite=$INVITE"
    echo "		handle @link {"
    echo "			header Set-Cookie \"dropline_invite=$INVITE; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax\""
    echo "			redir * / 302"
    echo "		}"
    echo "		@guest not header Cookie *dropline_invite=$INVITE*"
    echo "		handle @guest {"
    echo "			respond \"Dropline is invite-only for now. Ask a friend for the invite link.\" 403"
    echo "		}"
  fi
  echo "		handle /ws {"
  echo "			reverse_proxy 127.0.0.1:$GAME_PORT"
  echo "		}"
  echo "		handle /api/* {"
  echo "			reverse_proxy 127.0.0.1:$GAME_PORT"
  echo "		}"
  echo "		@stats path /stats /stats.json"
  echo "		handle @stats {"
  echo "			reverse_proxy 127.0.0.1:$GAME_PORT"
  echo "		}"
  echo "		handle {"
  echo "			root * $APP/www"
  echo "			encode zstd gzip"
  echo "			file_server"
  echo "		}"
  echo "	}"
  echo "}"
} >/etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || fail "the web setup did not validate: caddy validate --config /etc/caddy/Caddyfile"
systemctl enable --quiet caddy
systemctl reload-or-restart caddy

if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
fi

say "Automatic updates: $AUTO_UPDATE"
cat >/etc/systemd/system/dropline-update.service <<EOF
[Unit]
Description=Dropline update to the newest $BRANCH
After=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/bash $APP/src/deploy/update.sh
EOF
cat >/etc/systemd/system/dropline-update.timer <<EOF
[Unit]
Description=Dropline update check every 5 minutes

[Timer]
OnBootSec=5min
OnUnitInactiveSec=5min

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
if [ "$AUTO_UPDATE" = yes ]; then
  systemctl enable --quiet --now dropline-update.timer
else
  systemctl disable --quiet --now dropline-update.timer 2>/dev/null || true
fi

# ---- Done ----------------------------------------------------------------------
say "Checking it runs"
for _ in $(seq 1 30); do
  curl -fs "http://127.0.0.1:$GAME_PORT/health" >/dev/null && break
  sleep 1
done
curl -fs "http://127.0.0.1:$GAME_PORT/health" >/dev/null || fail "the game server did not start. See: journalctl -u dropline -n 50"

if [ -n "$INVITE" ]; then
  say "Dropline is online. Share this link with friends:"
  echo "   https://$DOMAIN/?invite=$INVITE"
else
  say "Dropline is online for everyone:"
  echo "   https://$DOMAIN"
fi
say "Your stats page (keep this link to yourself):"
echo "   https://$DOMAIN/stats?key=$STATS_KEY"
}

main "$@"
