#!/usr/bin/env bash
# Installs the planes map sender on the home PC (Ubuntu 24.04). It sends what the
# receiver hears to the map at https://acadiecentre.orionconnected.com/ (public, but
# linked from nowhere and not indexed) and uploads the map page itself.
# Safe to run again. It opens no port, adds no web server and touches nothing of
# the streams or of the receiver. It runs whether the receiver runs or not.
# usage (from this directory):
#   sudo bash install.sh --url ADDRESS          first time: the board Worker address
#   sudo bash install.sh --board-url ADDRESS    the address the boards read flights from
#                                               (the fids-proxy Worker): the Moncton board
#                                               routes; optional, off without it
#   sudo bash install.sh                        again, after pulling changes
#   sudo bash install.sh --seed lookups.json    start from a lookup cache
# Undo: sudo bash install.sh --remove   (takes the map down first)
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ "$(id -u)" -eq 0 ] || { echo "run as root: sudo bash install.sh" >&2; exit 1; }
APP=/opt/fids-rx-push
UNIT=/etc/systemd/system/fids-rx-push.service
KEYFILE=/etc/fids-home/rx-push.key
ENVFILE=/etc/fids-home/rx-push.env
STATE=/var/lib/private/fids-rx-push

URL=""
BOARD_URL=""
SEED=""
REMOVE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --remove) REMOVE=1; shift ;;
    --url) [ $# -ge 2 ] || { echo "--url needs the address" >&2; exit 1; }; URL="$2"; shift 2 ;;
    --board-url) [ $# -ge 2 ] || { echo "--board-url needs the address" >&2; exit 1; }; BOARD_URL="$2"; shift 2 ;;
    --seed) [ $# -ge 2 ] || { echo "--seed needs a lookups.json file" >&2; exit 1; }; SEED="$2"; shift 2 ;;
    *) echo "unknown option: $1 (see the top of install.sh)" >&2; exit 1 ;;
  esac
done

# The sender run once, in the same sandbox as the unit and with the same key and
# address, to delete the page and the list from the site.
takedown() {
  systemd-run --quiet --wait --pipe --collect --unit=fids-rx-push-takedown \
    -p DynamicUser=yes -p "LoadCredential=rx-push.key:$KEYFILE" -p "EnvironmentFile=$ENVFILE" \
    -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes -p NoNewPrivileges=yes \
    -p "RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX" \
    "$APP/bin/fids-rx-push" --takedown
}

if [ "$REMOVE" = 1 ]; then
  systemctl disable --now fids-rx-push.service 2>/dev/null || true
  if [ -x "$APP/bin/fids-rx-push" ] && [ -s "$KEYFILE" ] && [ -s "$ENVFILE" ]; then
    if ! takedown; then
      echo "The map is still up: the takedown did not go through. Sending is stopped and" >&2
      echo "nothing else was removed. Run sudo bash install.sh --remove again once online." >&2
      exit 1
    fi
  else
    echo "Nothing here to take the map down with (no program, key or address). If the map" >&2
    echo "is still up, delete rx/page.html and rx/now.json in the R2 bucket fids-private." >&2
  fi
  rm -f "$UNIT" "$ENVFILE" /usr/local/sbin/set-hexdb-key /usr/local/sbin/new-map-link
  rm -rf "$APP" "$STATE" /var/lib/fids-rx-push
  systemctl daemon-reload
  echo "Removed. The push key stays in $KEYFILE (sudo rm $KEYFILE deletes it)."
  echo "A hexdb.io API key stays in /etc/credstore/hexdb.key (sudo rm deletes it)."
  exit 0
fi

. /etc/os-release
[ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = 24.04 ] || { echo "Ubuntu 24.04 only" >&2; exit 1; }
[ -x /usr/bin/python3 ] || { echo "/usr/bin/python3 is missing (it comes with Ubuntu)" >&2; exit 1; }

# Both are checked before anything is installed, and all that is missing is said
# in one go.
MISSING=0

# ---- 1. the addresses ----------------------------------------------------------------
# Kept on the PC, not in the repository. RX_PUSH_URL is the address of the board
# Worker that ends in workers.dev: the orionconnected.com addresses challenge
# programs that are not browsers. RX_BOARD_URL (optional) is the address the boards
# read flights from (the fids-proxy Worker, the one that ends in workers.dev too):
# the Moncton board the routes come from. Each is https with no path, no query and
# no credentials; one given keeps the other as the file has it.
if [ -n "$URL" ]; then
  URL="${URL%/}"
  [[ "$URL" =~ ^https://[A-Za-z0-9.-]+$ ]] || { echo "--url takes an https:// address with no path" >&2; exit 1; }
fi
if [ -n "$BOARD_URL" ]; then
  BOARD_URL="${BOARD_URL%/}"
  [[ "$BOARD_URL" =~ ^https://[A-Za-z0-9.-]+$ ]] || { echo "--board-url takes an https:// address with no path" >&2; exit 1; }
fi
if [ -n "$URL" ] || [ -n "$BOARD_URL" ]; then
  if [ -f "$ENVFILE" ]; then
    [ -n "$URL" ] || URL="$(sed -n 's/^RX_PUSH_URL=//p' "$ENVFILE" | tail -n 1)"
    [ -n "$BOARD_URL" ] || BOARD_URL="$(sed -n 's/^RX_BOARD_URL=//p' "$ENVFILE" | tail -n 1)"
  fi
  install -d -m 0755 "${ENVFILE%/*}"
  {
    if [ -n "$URL" ]; then printf 'RX_PUSH_URL=%s\n' "$URL"; fi
    if [ -n "$BOARD_URL" ]; then printf 'RX_BOARD_URL=%s\n' "$BOARD_URL"; fi
  } > "$ENVFILE.new"
  chmod 0644 "$ENVFILE.new"
  mv -f "$ENVFILE.new" "$ENVFILE"
fi
if ! grep -q '^RX_PUSH_URL=https://' "$ENVFILE" 2>/dev/null; then
  cat >&2 <<'ADDRESS'
The push address is not set. Give it once, with the address of the board Worker
that ends in workers.dev (Cloudflare dashboard: Workers & Pages, fids, Settings,
Domains & Routes):

  sudo bash install.sh --url https://THE-WORKERS-DEV-ADDRESS

It is kept in /etc/fids-home/rx-push.env for the runs after that.

ADDRESS
  MISSING=1
fi

# ---- 2. the push key (never read here, only checked and locked down) -----------
if [ ! -s "$KEYFILE" ]; then
  cat >&2 <<'KEY'
No push key in /etc/fids-home/rx-push.key. Put it there with these two commands
(the key is asked for hidden, so it never lands in a command line or in the
shell history):

  sudo install -d -m 0755 /etc/fids-home
  sudo bash -c 'umask 077; read -rsp "Push key: " K </dev/tty; echo; printf "%s\n" "$K" > /etc/fids-home/rx-push.key'

A new key instead: README.md, "Change the push key".

KEY
  MISSING=1
fi
if [ "$MISSING" = 1 ]; then
  echo "Nothing was installed. Run this again once the above is done." >&2
  exit 1
fi
chown root:root "$KEYFILE"
chmod 0600 "$KEYFILE"

# ---- 3. program, page and unit -----------------------------------------------------
install -d -m 0755 "$APP" "$APP/bin"
install -m 0755 "$SRC/bin/fids-rx-push" "$APP/bin/fids-rx-push"
install -m 0644 "$SRC/planes.html" "$APP/planes.html"
install -m 0644 "$SRC/systemd/fids-rx-push.service" "$UNIT"
# sudo set-hexdb-key: the hexdb.io API key, asked hidden (README.md, "hexdb.io API key")
install -m 0755 "$SRC/bin/set-hexdb-key" /usr/local/sbin/set-hexdb-key
# sudo new-map-link: the private link of the map owner (README.md, "The private view")
install -m 0755 "$SRC/bin/new-map-link" /usr/local/sbin/new-map-link
systemctl daemon-reload

# ---- 4. a lookup cache to start from (optional) -------------------------------------
# systemd hands the folder to the throwaway user of the unit when it starts.
if [ -n "$SEED" ]; then
  /usr/bin/python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1], encoding="utf-8")); sys.exit(0 if isinstance(d, dict) else 1)' "$SEED" \
    || { echo "$SEED is not a lookups.json (one JSON object)" >&2; exit 1; }
  systemctl stop fids-rx-push.service 2>/dev/null || true
  install -d -m 0700 /var/lib/private "$STATE"
  install -m 0600 "$SEED" "$STATE/lookups.json"
  chown --reference="$STATE" "$STATE/lookups.json"
fi

systemctl enable fids-rx-push.service >/dev/null
systemctl restart fids-rx-push.service

cat <<'NEXT'

Installed and running. The map: https://acadiecentre.orionconnected.com/
  Its messages:   journalctl -u fids-rx-push
  Stop sending:   sudo systemctl disable --now fids-rx-push   (the map stays up and says its data is old)
  Take it down:   sudo bash install.sh --remove
NEXT
if ! grep -q '^RX_BOARD_URL=https://' "$ENVFILE"; then
  cat <<'BOARD'
  The Moncton board is off, so no flight shows a route to or from Moncton. To
  turn it on, give the address the boards read flights from (the fids-proxy
  Worker that ends in workers.dev):
                  sudo bash install.sh --board-url https://THE-PROXY-WORKERS-DEV-ADDRESS
BOARD
fi
