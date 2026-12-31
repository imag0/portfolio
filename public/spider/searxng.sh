#!/usr/bin/env bash
# Puts a private SearXNG (free web search, no monthly limit) on a VPS, without Docker,
# for the Price spider app. It sits next to whatever already runs there.
#   install or update:  curl -fsSL https://echlon.dev/spider/searxng.sh | bash
#   remove:             curl -fsSL https://echlon.dev/spider/searxng.sh | bash -s remove
# It adds one line to the nginx settings, keeps a copy of the old ones and puts them back if anything is wrong.
# The address it prints holds a random key made on your server. Keep it to yourself.
set -euo pipefail

COMMIT=66aa12c6f5fa1a76d4be1918c6c1cd296f18a749 # the SearXNG version this script was tested with
PUBLIC_HOST="${PUBLIC_HOST:-api.echlon.dev}"
PUBLIC_PORT="${PUBLIC_PORT:-20208}"
NAME=spider-search
DIR=/opt/$NAME
CONF=/etc/$NAME
SNIPPET=/etc/nginx/snippets/$NAME.conf
LINE="include $SNIPPET;"
UNIT=/etc/systemd/system/$NAME.service
STATE=/var/lib/$NAME

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nDid not work: %s\n' "$*" >&2; exit 1; }

# Our own answer is recognised by its name, because a neighbouring service may answer on the same port.
ours() { curl -fsS --max-time 5 "$@" 2>/dev/null | grep -q '"spider-search"'; }

pick_port() {
  local old
  old=$(sed -n 's/^Environment=GRANIAN_PORT=//p' "$UNIT" 2>/dev/null || true)
  if [ -n "$old" ] && ours "http://127.0.0.1:$old/config"; then echo "$old"; return; fi
  python3 -c '
import socket, sys
for port in range(20400, 20500):
    try:
        with socket.create_connection(("127.0.0.1", port), 0.5):
            continue
    except OSError:
        pass
    try:
        with socket.socket() as s:
            s.bind(("127.0.0.1", port))
    except OSError:
        continue
    print(port)
    sys.exit()
sys.exit(1)
'
}

fetch() {
  if [ "$(cat "$DIR/commit" 2>/dev/null || true)" = "$COMMIT" ]; then echo "already have this version"; return; fi
  local free
  free=$(df -Pm "$DIR" | awk 'NR==2 {print $4}')
  [ "$free" -ge 500 ] || die "needs 500 MB of free disk, only $free MB left"
  rm -rf "$DIR/src.new" "$DIR/venv.new"
  mkdir -p "$DIR/src.new"
  curl -fsSL --max-time 300 "https://codeload.github.com/searxng/searxng/tar.gz/$COMMIT" | tar -xz -C "$DIR/src.new" --strip-components=1
  if ! python3 -m venv "$DIR/venv.new" >/dev/null 2>&1; then
    rm -rf "$DIR/venv.new"
    apt-get update -qq && apt-get install -y -qq python3-venv >/dev/null || die "could not install python3-venv"
    python3 -m venv "$DIR/venv.new"
  fi
  echo "installing Python packages, this takes a few minutes"
  # Ready-built packages only: compiling them would run a small server out of memory.
  "$DIR/venv.new/bin/pip" install -q --no-cache-dir --only-binary=:all: \
    -r "$DIR/src.new/requirements.txt" -r "$DIR/src.new/requirements-server.txt" || die "the Python packages did not install"
  systemctl stop "$NAME" >/dev/null 2>&1 || true
  rm -rf "$DIR/src" "$DIR/venv"
  mv "$DIR/src.new" "$DIR/src"
  mv "$DIR/venv.new" "$DIR/venv"
  # pip writes the folder's first name into its scripts, so put the final one there.
  grep -rlI "$DIR/venv.new" "$DIR/venv/bin" | xargs -r sed -i "s#$DIR/venv.new#$DIR/venv#g"
  echo "$COMMIT" > "$DIR/commit"
}

configure() {
  if [ ! -s "$CONF/settings.yml" ]; then
    local key
    key=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
    cat > "$CONF/settings.yml" <<EOF
use_default_settings: true
general:
  instance_name: "spider-search"
server:
  secret_key: "$key"
  limiter: false
  public_instance: false
  image_proxy: false
search:
  formats: [html, json]
outgoing:
  request_timeout: 5.0
engines:
  - {name: duckduckgo, disabled: false, inactive: false}
  - {name: bing, disabled: false, inactive: false}
  - {name: brave, disabled: false, inactive: false}
  - {name: startpage, disabled: false, inactive: false}
  - {name: mojeek, disabled: false, inactive: false}
  - {name: qwant, disabled: false, inactive: false}
  - {name: yahoo, disabled: false, inactive: false}
EOF
  fi
  chown root:"$NAME" "$CONF/settings.yml"
  chmod 640 "$CONF/settings.yml"
}

write_unit() {
  cat > "$UNIT" <<EOF
[Unit]
Description=Private search for the Price spider (SearXNG)
After=network.target

[Service]
User=$NAME
WorkingDirectory=$DIR/src
Environment=SEARXNG_SETTINGS_PATH=$CONF/settings.yml
Environment=PYTHONPATH=$DIR/src
Environment=TMPDIR=$STATE
Environment=PYTHONDONTWRITEBYTECODE=1
Environment=GRANIAN_HOST=127.0.0.1
Environment=GRANIAN_PORT=$PORT
ExecStart=$DIR/venv/bin/granian --interface wsgi --workers 1 searx.webapp:app
Restart=always
RestartSec=5
MemoryMax=300M
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
EOF
}

# The secret part of the address stays the same across updates, so the app does not need retyping.
key_path() {
  local old
  old=$(sed -n 's#^location /\(s-[0-9a-f]\{24\}\)/ {$#\1#p' "$SNIPPET" 2>/dev/null || true)
  [ -n "$old" ] && echo "$old" || python3 -c 'import secrets; print("s-" + secrets.token_hex(12))'
}

wire() {
  cat > "$SNIPPET" <<EOF
location /$KEY/ {
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header Connection "";
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Script-Name /$KEY;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 30s;
    access_log off;
    proxy_pass http://127.0.0.1:$PORT/;
}
EOF
  chmod 600 "$SNIPPET"
  local backup
  backup=$(mktemp -d "/root/nginx-before-$NAME.XXXX")
  cp -aL /etc/nginx/sites-enabled "$backup/"
  local code=0
  python3 - "$PUBLIC_PORT" "$LINE" <<'PY' || code=$?
import glob, os, re, sys
port, line = sys.argv[1:]
done = 0
for path in sorted({os.path.realpath(p) for p in glob.glob("/etc/nginx/sites-enabled/*")}):
    text = open(path, encoding="utf8").read()
    if line in text:
        done += 1
        continue
    out, at = "", 0
    for start in re.finditer(r"^[ \t]*server\s*\{", text, re.M):
        if start.start() < at:
            continue
        depth, end = 1, start.end()
        while depth and end < len(text):
            depth += {"{": 1, "}": -1}.get(text[end], 0)
            end += 1
        block = text[start.start():end]
        listen = re.search(rf"^([ \t]*)listen\s+(?:\S*:)?{port}\b[^;]*;[^\n]*\n", block, re.M)
        if listen:
            block = block[: listen.end()] + f"{listen[1]}{line}\n" + block[listen.end():]
            done += 1
        out += text[at:start.start()] + block
        at = end
    if at:
        new = out + text[at:]
        if new != text:
            open(path, "w", encoding="utf8").write(new)
sys.exit(0 if done else 3)
PY
  if [ $code != 0 ] || ! nginx -t; then
    unwire
    nginx -t && systemctl reload nginx
    die "the nginx settings did not fit, so everything is back as it was (copy in $backup)"
  fi
  systemctl reload nginx
  sleep 1
  echo "search added to nginx, the old settings are in $backup"
}

unwire() {
  local file
  for file in /etc/nginx/sites-enabled/*; do sed -i --follow-symlinks "\#^[[:space:]]*$LINE\$#d" "$file"; done
  rm -f "$SNIPPET"
}

try_search() {
  local answer
  answer=$(curl -fsS --max-time 40 "http://127.0.0.1:$PORT/search?format=json&language=pl&q=toyota+yaris+cena" 2>/dev/null || true)
  printf '%s' "$answer" | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except ValueError:
    print("the test search gave no answer")
    sys.exit(1)
results = d.get("results", [])
engines = sorted({e for r in results for e in r.get("engines", [])})
print("test search: %d results from %s" % (len(results), ", ".join(engines) or "no engine"))
for name, why in d.get("unresponsive_engines", []):
    print("  %s did not answer: %s" % (name, why))
sys.exit(0 if results else 1)
'
}

remove() {
  unwire
  nginx -t && systemctl reload nginx
  systemctl disable --now "$NAME.service" >/dev/null 2>&1 || true
  rm -rf "$DIR" "$CONF" "$STATE" "$UNIT"
  systemctl daemon-reload
  echo "Removed."
}

main() {
  [ "$(id -u)" = 0 ] || die "run this as root"
  for tool in curl python3 nginx tar systemctl; do command -v "$tool" >/dev/null || die "the program $tool is missing"; done
  if [ "${1:-}" = remove ]; then remove; return; fi
  python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' || die "needs Python 3.10 or newer"
  local mem
  mem=$(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo)
  [ "$mem" -ge 180 ] || systemctl is-active --quiet "$NAME" || die "needs about 180 MB of free memory, only $mem MB free"

  say "Files"
  id "$NAME" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$NAME"
  mkdir -p "$DIR" "$CONF" /etc/nginx/snippets
  fetch
  configure
  chmod -R a+rX "$DIR"
  # SearXNG keeps a small cache; give it a folder of its own rather than the shared /tmp.
  mkdir -p "$STATE"
  chown "$NAME:$NAME" "$STATE"
  chmod 700 "$STATE"

  say "Search service"
  PORT=$(pick_port) || die "no free port"
  write_unit
  systemctl daemon-reload
  systemctl enable "$NAME.service" >/dev/null 2>&1
  systemctl restart "$NAME.service"
  local up=
  for _ in $(seq 1 60); do sleep 1; if ours "http://127.0.0.1:$PORT/config"; then up=1; break; fi; done
  [ -n "$up" ] || die "the search service did not start: journalctl -u $NAME -n 40"
  echo "running on port $PORT, inside the server only"

  say "nginx"
  KEY=$(key_path)
  wire

  say "Test search"
  local found=1
  try_search || found=

  say "Check from outside"
  local address="https://$PUBLIC_HOST:$PUBLIC_PORT/$KEY"
  ours --resolve "$PUBLIC_HOST:$PUBLIC_PORT:127.0.0.1" "$address/config" || die "it runs, but nginx does not pass it on. Send this output to Claude."
  printf '\nDone. In Price spider open Sources, then Search the whole web, choose SearXNG and paste:\n\n  %s\n\n' "$address"
  [ -n "$found" ] || printf 'The test search found nothing: the search engines may be refusing this server. Send this output to Claude.\n'
}

main "$@"
