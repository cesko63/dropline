# Putting Dropline online

Dropline runs on the DigitalOcean server it shares with SOLREAPER (Frankfurt).
Everything happens in the server's browser terminal; no passwords or keys are
shared with anyone.

**Open the terminal:** DigitalOcean → Droplets → solreaper → **Console**
(top right). Paste a line with Ctrl+Shift+V and press Enter.

## Once, before the first time

1. **Web address.** Go to duckdns.org, sign in (Google or GitHub), type a
   name such as `dropline` and click **add domain**. In the **current ip**
   box put `207.154.202.179` and click **update ip**.
2. **Snapshot.** DigitalOcean → solreaper → Backups & Snapshots → **Take
   snapshot**. If anything goes wrong, this puts the server back exactly as it was.
3. **Look first.** This line only looks and changes nothing:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/cesko63/dropline/main/deploy/check.sh | bash
   ```

## Going online

```bash
curl -fsSL https://raw.githubusercontent.com/cesko63/dropline/main/deploy/deploy.sh | sudo bash -s dropline.duckdns.org
```

(Use your own DuckDNS name.) It takes about 5 minutes and ends with the invite link:
`https://dropline.duckdns.org/?invite=...`. Friends open it once; after that
plain `https://dropline.duckdns.org` works for them.

If it stops, it says why and changes nothing else. SOLREAPER is never touched.

## Updating to the newest version

This happens on its own: every 5 minutes the server checks GitHub, and when
main has something new it updates as soon as nobody is playing (or after 30
minutes at most, ending the match in progress). Nothing else is lost.

What it did lately:

```bash
journalctl -u dropline-update -n 20
```

To update right now instead of waiting:

```bash
sudo bash /opt/dropline/src/deploy/deploy.sh
```

To turn automatic updates off (`=yes` turns them back on):

```bash
sudo sed -i 's/^AUTO_UPDATE=.*/AUTO_UPDATE=no/' /etc/dropline.env
```

Then run the update line above.

## Stats and feedback

The update line ends by printing your private stats link:
`https://dropline.duckdns.org/stats?key=...`. Bookmark it and keep it to
yourself. It shows the players' feedback first, then players, matches, weapons,
mechs, frame rates and errors, all counted by the game on its own.

To see the link again without updating:

```bash
sudo grep STATS_KEY /etc/dropline.env
```

The raw records are in `/var/lib/dropline` (`feedback.jsonl`, `matches.jsonl`,
`sessions.jsonl`). Updates never touch them.

## Opening it to everyone

```bash
sudo sed -i 's/^INVITE=.*/INVITE=/' /etc/dropline.env
```

Then run the update line above.

## If something is wrong

- Game server log: `journalctl -u dropline -n 50`
- Is it running: `curl localhost:8787/health`
