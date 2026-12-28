#!/usr/bin/env bash
# Ставит сервер «Семейного дела» и «Бункера» на VPS рядом с тем, что там уже работает.
#   поставить или обновить:  curl -fsSL https://echlon.dev/family/install.sh | bash
#   убрать:                  curl -fsSL https://echlon.dev/family/install.sh | bash -s remove
# Чужие сервисы не трогает. В настройки nginx добавляет одну строку, старые сохраняет и возвращает, если что-то не так.
set -euo pipefail

SITE="${SITE:-https://echlon.dev/family}"
PUBLIC_PORT="${PUBLIC_PORT:-20208}"
NAME=family-games
DIR=/opt/$NAME
SNIPPET=/etc/nginx/snippets/$NAME.conf
LINE="include $SNIPPET;"
UNIT=/etc/systemd/system/$NAME.service

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nНе вышло: %s\n' "$*" >&2; exit 1; }

# Свой ответ узнаём по полю records: на соседнем порту может жить другой сервис, у которого тоже есть /health.
ours() { curl -fsS --max-time 3 "$@" 2>/dev/null | grep -q '"records"'; }

# Порт, который никто не слушает. Если мы уже стоим и отвечаем, остаёмся на своём.
pick_port() {
  local old
  old=$(sed -n 's/^Environment=PORT=//p' "$UNIT" 2>/dev/null || true)
  if [ -n "$old" ] && ours "http://127.0.0.1:$old/health"; then echo "$old"; return; fi
  python3 -c '
import socket, sys
for port in range(20311, 20400):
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

main() {
  [ "$(id -u)" = 0 ] || die "запусти от root"
  for tool in curl python3 nginx node sha256sum systemctl; do command -v "$tool" >/dev/null || die "нет программы $tool"; done
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || die "нужен Node 20 или новее"

  if [ "${1:-}" = remove ]; then remove; return; fi

  say "Файлы"
  id "$NAME" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$NAME"
  mkdir -p "$DIR" /etc/nginx/snippets
  PORT=$(pick_port) || die "нет свободного порта"
  echo "порт $PORT"
  write_update
  write_units
  systemctl daemon-reload
  "$DIR/update.sh" || die "сервер игр не запустился: journalctl -u $NAME -n 30"
  systemctl enable "$NAME.service" >/dev/null 2>&1
  systemctl enable --now "$NAME.timer" >/dev/null 2>&1
  ours "http://127.0.0.1:$PORT/health" || die "сервер игр не отвечает: journalctl -u $NAME -n 30"
  echo "сервер игр работает"

  say "nginx"
  wire
  say "Проверка снаружи"
  if ours --resolve "api.echlon.dev:$PUBLIC_PORT:127.0.0.1" "https://api.echlon.dev:$PUBLIC_PORT/family-api/health"; then
    printf '\nГотово. Новые партии пойдут через этот сервер.\n'
  else
    printf '\nСервер игр работает, но через nginx не отвечает. Пришли этот вывод Клоду.\n'
    exit 1
  fi
}

write_update() {
  cat > "$DIR/update.sh" <<EOF
#!/usr/bin/env bash
# Забирает с сайта свежую сборку. Если она не запускается, возвращает прежнюю.
set -euo pipefail
cd "$DIR"
want=\$(curl -fsS --max-time 20 "$SITE/server.js.sha256" | tr -cd '0-9a-f')
[ \${#want} = 64 ] || { echo "сайт не отдал сборку"; exit 1; }
have=\$(sha256sum server.js 2>/dev/null | cut -d' ' -f1 || true)
healthy() { for _ in \$(seq 1 20); do sleep 0.5; curl -fsS --max-time 2 http://127.0.0.1:$PORT/health 2>/dev/null | grep -q '"records"' && return 0; done; return 1; }
if [ "\$want" = "\$have" ]; then
  curl -fsS --max-time 5 http://127.0.0.1:$PORT/health 2>/dev/null | grep -q '"records"' || { systemctl restart $NAME; healthy; }
  exit 0
fi
[ "\$want" != "\$(cat broken 2>/dev/null || true)" ] || exit 0
curl -fsS --max-time 60 -o server.js.new "$SITE/server.js"
[ "\$(sha256sum server.js.new | cut -d' ' -f1)" = "\$want" ] || { rm -f server.js.new; echo "сборка скачалась не целиком, попробую позже"; exit 1; }
[ ! -f server.js ] || cp server.js server.js.old
mv server.js.new server.js
systemctl restart $NAME
if healthy; then echo "обновлено: \${want:0:12}"; rm -f broken; exit 0; fi
echo "новая сборка не запустилась"
echo "\$want" > broken
[ -f server.js.old ] && { mv server.js.old server.js; systemctl restart $NAME; }
exit 1
EOF
  chmod 755 "$DIR/update.sh"
}

write_units() {
  cat > "$UNIT" <<EOF
[Unit]
Description=Family games (echlon.dev/game, echlon.dev/bunker)
After=network.target

[Service]
User=$NAME
Environment=PORT=$PORT
StateDirectory=$NAME
StateDirectoryMode=0700
ExecStart=$(command -v node) --max-old-space-size=128 $DIR/server.js
Restart=always
RestartSec=3
MemoryMax=220M
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
EOF
  cat > "/etc/systemd/system/$NAME-update.service" <<EOF
[Unit]
Description=Update family games from echlon.dev
After=network-online.target

[Service]
Type=oneshot
ExecStart=$DIR/update.sh
EOF
  cat > "/etc/systemd/system/$NAME.timer" <<EOF
[Unit]
Description=Check for a new build of family games

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
Unit=$NAME-update.service

[Install]
WantedBy=timers.target
EOF
}

wire() {
  cat > "$SNIPPET" <<EOF
location /family-api/ {
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header Connection "";
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_read_timeout 15s;
    client_max_body_size 100k;
    access_log off;
    proxy_pass http://127.0.0.1:$PORT/;
}
EOF
  local backup
  backup=$(mktemp -d /root/nginx-before-$NAME.XXXX)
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
    die "настройки nginx не подошли, всё вернул как было (копия в $backup)"
  fi
  systemctl reload nginx
  sleep 1
  echo "маршрут /family-api/ добавлен, прежние настройки лежат в $backup"
}

unwire() {
  for file in /etc/nginx/sites-enabled/*; do sed -i --follow-symlinks "\#^[[:space:]]*$LINE\$#d" "$file"; done
  rm -f "$SNIPPET"
}

remove() {
  unwire
  nginx -t && systemctl reload nginx
  systemctl disable --now "$NAME.timer" "$NAME.service" >/dev/null 2>&1 || true
  rm -rf "$DIR" "/etc/systemd/system/$NAME.service" "/etc/systemd/system/$NAME-update.service" "/etc/systemd/system/$NAME.timer"
  systemctl daemon-reload
  echo "Убрано. Партии остались в /var/lib/$NAME, новые пойдут через Vercel."
}

main "$@"
