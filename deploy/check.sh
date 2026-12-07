#!/usr/bin/env bash
# Only looks, changes nothing: what is already on this server, so Dropline can
# be set up next to it. Paste the output to Claude.
echo "== system";   . /etc/os-release; echo "$PRETTY_NAME"; nproc | sed 's/$/ CPU/'
echo "== memory";   free -m
echo "== disk";     df -h / | tail -1
echo "== ports in use"; sudo ss -ltnp | awk 'NR>1 {print $4, $6}'
echo "== running services"; systemctl list-units --type=service --state=running --no-legend | awk '{print $1}' | grep -vE '^(systemd|dbus|cron|ssh|getty|serial|polkit|rsyslog|udisks|multipathd|unattended|snapd|networkd|irqbalance|ModemManager|qemu|droplet|do-agent|user@)'
echo "== web servers"; for t in nginx caddy apache2 docker pm2 node; do command -v $t >/dev/null && echo "$t: $($t --version 2>&1 | head -1)"; done
echo "== firewall"; sudo ufw status 2>/dev/null | head -1
