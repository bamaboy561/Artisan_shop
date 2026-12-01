#!/usr/bin/env bash
# Первичная настройка VPS для artisan.shop.kg (Ubuntu 24.04, чистая, без панели).
#
# Запуск на сервере под root:
#   curl -fsSL https://raw.githubusercontent.com/bamaboy561/Artisan_shop/main/deploy/vps/setup-server.sh | bash
#
# Скрипт можно запускать повторно: он ничего не ломает и не пересоздаёт
# пароль базы и ключ деплоя, если они уже есть.
#
# Что ставится: Node.js 22, PostgreSQL 17 (только localhost), nginx,
# certbot, ufw, fail2ban, swap 2 ГБ. Сам сайт сюда не собирается: его
# собирает GitHub Actions и присылает готовым (входящий канал из-за
# пределов KG у Hoster всего 1 Мбит/с, сборка на сервере шла бы часами).
set -euo pipefail

APP_USER=artisan
APP_ROOT=/srv/artisan
DB_NAME=artisan
DB_USER=artisan
PG_MAJOR=17
NODE_MAJOR=22

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "Запустите под root (или через sudo)." >&2
  exit 1
fi

. /etc/os-release
if [ "${ID:-}" != "ubuntu" ]; then
  echo "Нужна Ubuntu (лучше 24.04). Сейчас: ${PRETTY_NAME:-неизвестно}." >&2
  exit 1
fi

if [ -d /usr/local/mgr5 ]; then
  echo "На сервере стоит панель ISPmanager. Она ставит свой nginx/apache и" >&2
  echo "мешает сайту. Переустановите сервер в кабинете Hoster на чистую" >&2
  echo "Ubuntu 24.04 без панели и запустите скрипт снова." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

say "Часовой пояс Asia/Bishkek"
timedatectl set-timezone Asia/Bishkek || true

say "Swap 2 ГБ (памяти 2.5 ГБ, swap страхует от падений)"
if ! swapon --show | grep -q /swapfile; then
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -q -w vm.swappiness=10
echo 'vm.swappiness=10' > /etc/sysctl.d/90-artisan.conf

say "Базовые пакеты"
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg rsync ufw fail2ban nginx \
  certbot python3-certbot-nginx

say "Node.js ${NODE_MAJOR}"
if ! command -v node >/dev/null || ! node -v | grep -q "^v${NODE_MAJOR}\."; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -q
  apt-get install -y -q nodejs
fi
node -v

say "PostgreSQL"
# Если на сервере уже работает PostgreSQL на порту 5432 (например, для другой
# программы), используем его: добавляем только свою базу и пользователя, его
# настройки не трогаем и не перезапускаем.
EXISTING_PG=""
if command -v pg_lsclusters >/dev/null 2>&1; then
  EXISTING_PG="$(pg_lsclusters --no-header 2>/dev/null | awk '$3==5432 && $4 ~ /online/ {print $1"/"$2; exit}')"
fi
if [ -n "$EXISTING_PG" ]; then
  echo "Использую уже работающий PostgreSQL ${EXISTING_PG} (порт 5432)."
else
  if [ ! -x "/usr/lib/postgresql/${PG_MAJOR}/bin/postgres" ]; then
    if ! grep -rqs "apt.postgresql.org" /etc/apt/sources.list /etc/apt/sources.list.d/; then
      install -d -m 0755 /etc/apt/keyrings
      curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
        | gpg --dearmor --yes -o /etc/apt/keyrings/postgresql.gpg
      echo "deb [signed-by=/etc/apt/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" \
        > /etc/apt/sources.list.d/pgdg.list
    fi
    apt-get update -q
    apt-get install -y -q "postgresql-${PG_MAJOR}" "postgresql-client-${PG_MAJOR}"
  fi

  PG_CONF_DIR="/etc/postgresql/${PG_MAJOR}/main/conf.d"
  install -d "$PG_CONF_DIR"
  cat > "$PG_CONF_DIR/artisan.conf" <<'PGCONF'
# Настройки под VPS 3 vCPU / 2.5 ГБ, база и сайт на одной машине.
listen_addresses = 'localhost'
max_connections = 60
shared_buffers = 384MB
effective_cache_size = 1GB
work_mem = 8MB
maintenance_work_mem = 128MB
random_page_cost = 1.1
timezone = 'UTC'
PGCONF
  systemctl enable --now "postgresql@${PG_MAJOR}-main" >/dev/null 2>&1 || systemctl enable --now postgresql
  systemctl restart "postgresql@${PG_MAJOR}-main" 2>/dev/null || systemctl restart postgresql
fi

say "Пользователь ${APP_USER} и папки"
id "$APP_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$APP_USER"
install -d -o "$APP_USER" -g "$APP_USER" -m 0750 "$APP_ROOT"
for dir in releases shared shared/uploads shared/runtime shared/cache backups; do
  install -d -o "$APP_USER" -g "$APP_USER" -m 0750 "$APP_ROOT/$dir"
done
# nginx отдаёт статику сайта напрямую.
usermod -aG "$APP_USER" www-data

say "База данных"
DB_ENV="$APP_ROOT/shared/db.env"
if [ ! -f "$DB_ENV" ]; then
  DB_PASSWORD="$(openssl rand -hex 24)"
  su - postgres -c "psql -v ON_ERROR_STOP=1 -q" <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';
  ELSE
    ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';
  END IF;
END
\$\$;
SQL
  su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'\"" | grep -q 1 \
    || su - postgres -c "createdb -O ${DB_USER} ${DB_NAME}"
  umask 077
  cat > "$DB_ENV" <<EOF
DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@127.0.0.1:5432/${DB_NAME}?schema=public
DIRECT_URL=postgresql://${DB_USER}:${DB_PASSWORD}@127.0.0.1:5432/${DB_NAME}?schema=public
EOF
  chown "$APP_USER:$APP_USER" "$DB_ENV"
  chmod 600 "$DB_ENV"
fi

say "Служебные команды /usr/local/sbin/artisan-*"

cat > /usr/local/sbin/artisan-activate <<'EOF'
#!/usr/bin/env bash
# artisan-activate <release-id>: включить присланную сборку, при сбое откатить.
set -euo pipefail
ROOT=/srv/artisan
ID="${1:?release id}"
case "$ID" in *[!A-Za-z0-9._-]*) echo "bad id" >&2; exit 1;; esac
REL="$ROOT/releases/$ID"
[ -f "$REL/server.js" ] || { echo "Нет сборки $REL" >&2; exit 1; }

# Постоянные данные живут вне сборки.
rm -rf "$REL/.artisan-runtime" "$REL/public/uploads/requests" "$REL/.next/cache"
mkdir -p "$REL/public/uploads" "$REL/.next"
ln -sfn "$ROOT/shared/runtime" "$REL/.artisan-runtime"
ln -sfn "$ROOT/shared/uploads" "$REL/public/uploads/requests"
ln -sfn "$ROOT/shared/cache" "$REL/.next/cache"
chown -h -R artisan:artisan "$REL"

PREV="$(readlink -f "$ROOT/current" 2>/dev/null || true)"
ln -sfn "$REL" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
systemctl restart artisan

for i in $(seq 1 45); do
  if curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:3000/; then
    echo "OK: сайт отвечает (сборка $ID)"
    # Хранить 5 последних сборок.
    ls -1dt "$ROOT"/releases/*/ | tail -n +6 | while read -r old; do
      [ "$(readlink -f "$old")" = "$(readlink -f "$ROOT/current")" ] || rm -rf "$old"
    done
    exit 0
  fi
  sleep 2
done

echo "Сайт не поднялся на новой сборке." >&2
if [ -n "$PREV" ] && [ -d "$PREV" ] && [ "$PREV" != "$REL" ]; then
  echo "Откатываю на $(basename "$PREV")" >&2
  ln -sfn "$PREV" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
  systemctl restart artisan
fi
exit 1
EOF

cat > /usr/local/sbin/artisan-cron <<'EOF'
#!/usr/bin/env bash
# artisan-cron <path>: дёрнуть cron-адрес сайта с CRON_SECRET.
# Работает, только если включено: artisan-admin cron-on.
set -euo pipefail
[ -f /srv/artisan/shared/cron-enabled ] || exit 0
SECRET="$(node --env-file=/srv/artisan/shared/.env -p 'process.env.CRON_SECRET || ""')"
curl -fsS --max-time 600 -H "Authorization: Bearer ${SECRET}" \
  "http://127.0.0.1:3000$1" -o /dev/null -w "%{http_code} $1\n"
EOF

cat > /usr/local/sbin/artisan-backup <<'EOF'
#!/usr/bin/env bash
# Ночная копия базы: /srv/artisan/backups, хранится 14 дней.
set -euo pipefail
DIR=/srv/artisan/backups
FILE="$DIR/artisan-$(date +%F-%H%M).dump"
su - postgres -c "pg_dump -Fc -d artisan" > "$FILE.part"
mv "$FILE.part" "$FILE"
chown artisan:artisan "$FILE"; chmod 640 "$FILE"
find "$DIR" -name 'artisan-*.dump' -mtime +14 -delete
echo "Копия: $FILE ($(du -h "$FILE" | cut -f1))"
EOF

cat > /usr/local/sbin/artisan-db-reset <<'EOF'
#!/usr/bin/env bash
# Пересоздать пустую базу artisan (перед загрузкой копии со старого сервера).
# Перед этим делает резервную копию текущей базы.
set -euo pipefail
systemctl stop artisan || true
if su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='artisan'\"" | grep -q 1; then
  # Без удачной копии базу не трогаем.
  /usr/local/sbin/artisan-backup || { echo "Копия базы не удалась, база не тронута." >&2; systemctl start artisan || true; exit 1; }
fi
su - postgres -c "dropdb --if-exists --force artisan"
su - postgres -c "createdb -O artisan artisan"
echo "База artisan пересоздана пустой."
EOF

cat > /usr/local/sbin/artisan-admin <<'EOF'
#!/usr/bin/env bash
# artisan-admin <команда> — то, что запускает GitHub Actions «Сервер: обслуживание».
set -euo pipefail
case "${1:-status}" in
  status)
    echo "--- сервисы"; for svc in artisan caddy nginx postgresql; do printf "%s: " "$svc"; systemctl is-active "$svc" || true; done
    echo "--- сборка"; basename "$(readlink -f /srv/artisan/current 2>/dev/null)" 2>/dev/null || echo "нет"
    echo "--- диск"; df -h / | tail -1
    echo "--- память"; free -m | sed -n 2,3p
    echo "--- крон"; [ -f /srv/artisan/shared/cron-enabled ] && echo "включён" || echo "выключен"
    echo "--- копии базы"; ls -1t /srv/artisan/backups | head -3
    echo "--- ответ сайта"; curl -sS -o /dev/null -w "%{http_code}\n" --max-time 10 http://127.0.0.1:3000/ || true
    echo "--- домены"; cat /srv/artisan/shared/domains 2>/dev/null || echo "new.artisan.shop.kg"
    ;;
  ssl)
    shift
    [ "$#" -gt 0 ] || { echo "укажите домены" >&2; exit 1; }
    /usr/local/sbin/artisan-web "$@"
    ;;
  cron-on) touch /srv/artisan/shared/cron-enabled; echo "Крон включён" ;;
  cron-off) rm -f /srv/artisan/shared/cron-enabled; echo "Крон выключен" ;;
  backup) /usr/local/sbin/artisan-backup ;;
  restart) systemctl restart artisan; sleep 5; systemctl is-active artisan ;;
  db-reset) /usr/local/sbin/artisan-db-reset ;;
  *) echo "неизвестная команда" >&2; exit 1 ;;
esac
EOF
chmod 0755 /usr/local/sbin/artisan-activate /usr/local/sbin/artisan-cron \
  /usr/local/sbin/artisan-backup /usr/local/sbin/artisan-db-reset /usr/local/sbin/artisan-admin

cat > /etc/sudoers.d/artisan <<'EOF'
artisan ALL=(root) NOPASSWD: /usr/local/sbin/artisan-activate, /usr/local/sbin/artisan-admin
EOF
chmod 440 /etc/sudoers.d/artisan
visudo -cf /etc/sudoers.d/artisan >/dev/null

say "Сервис сайта (systemd)"
cat > /etc/systemd/system/artisan.service <<'EOF'
[Unit]
Description=artisan.shop.kg (Next.js)
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=artisan
Group=artisan
WorkingDirectory=/srv/artisan/current
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOSTNAME=127.0.0.1
Environment=NEXT_TELEMETRY_DISABLED=1
ExecStart=/usr/bin/node --env-file=/srv/artisan/shared/.env --max-old-space-size=1024 server.js
Restart=always
RestartSec=3
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable artisan >/dev/null 2>&1

say "Крон (как на Vercel: 9:00 и 10:00 по Бишкеку, копия базы 3:30)"
cat > /etc/cron.d/artisan <<'EOF'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 9 * * *    root  artisan-cron /api/cron/daily-maintenance >> /var/log/artisan-cron.log 2>&1
0 10 * * *   root  artisan-cron /api/cron/loyalty-monthly-review >> /var/log/artisan-cron.log 2>&1
30 3 * * *   root  artisan-backup >> /var/log/artisan-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/artisan

say "Веб-сервер (Caddy, если уже стоит, иначе nginx)"
cat > /usr/local/sbin/artisan-web <<'WEBEOF'
#!/usr/bin/env bash
# artisan-web [домены...]: настроить вход на сайт для этих доменов.
# Без доменов берёт сохранённые в /srv/artisan/shared/domains.
# Если на сервере работает Caddy (рядом другие программы), сайт добавляется
# отдельным блоком в его Caddyfile, HTTPS Caddy получает сам. Иначе nginx + certbot.
set -euo pipefail
DOMAINS_FILE=/srv/artisan/shared/domains
if [ "$#" -gt 0 ]; then
  for d in "$@"; do
    case "$d" in *[!a-z0-9.-]*|"") echo "bad domain $d" >&2; exit 1;; esac
  done
  echo "$*" > "$DOMAINS_FILE"
fi
DOMAINS="$(cat "$DOMAINS_FILE" 2>/dev/null || echo new.artisan.shop.kg)"

if systemctl is-active --quiet caddy; then
  CADDYFILE=/etc/caddy/Caddyfile
  SNIPPET=/etc/caddy/artisan.caddy
  SITES="$(echo "$DOMAINS" | sed 's/ \+/, /g')"
  HTTP_SITES="$(for d in $DOMAINS; do printf 'http://%s, ' "$d"; done | sed 's/, $//')"
  cat > "$SNIPPET.new" <<EOF
# artisan.shop.kg (Next.js на 127.0.0.1:3000). Пишет /usr/local/sbin/artisan-web.
# Явный http-блок, чтобы общий :80 другой программы не перехватывал эти домены.
${HTTP_SITES} {
	redir https://{host}{uri} permanent
}

${SITES} {
	encode gzip
	request_body {
		max_size 500MB
	}
	handle_path /_next/static/* {
		root * /srv/artisan/current/.next/static
		header Cache-Control "public, max-age=31536000, immutable"
		file_server
	}
	handle {
		reverse_proxy 127.0.0.1:3000 {
			transport http {
				read_timeout 600s
				write_timeout 600s
			}
		}
	}
}
EOF
  # Caddy работает не от root: файл должен быть читаемым.
  chmod 644 "$SNIPPET.new"
  mv "$SNIPPET.new" "$SNIPPET"
  if ! grep -qF "import $SNIPPET" "$CADDYFILE"; then
    cp "$CADDYFILE" "$CADDYFILE.bak-artisan-$(date +%s)"
    printf '\n# artisan.shop.kg\nimport %s\n' "$SNIPPET" >> "$CADDYFILE"
  fi
  # Caddy отдаёт статику сайта сам: ему нужен проход по папкам (без чтения чужого).
  chmod o+x /srv/artisan /srv/artisan/releases
  caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null
  systemctl reload caddy
  echo "Caddy: сайт подключён для: $DOMAINS (HTTPS Caddy получит сам, когда домен смотрит на сервер)"
  exit 0
fi

cat > /etc/nginx/sites-available/artisan <<EOF
# Сайт работает на 127.0.0.1:3000, nginx принимает 80/443.
map \$http_upgrade \$connection_upgrade {
  default upgrade;
  ''      close;
}

server {
  listen 80 default_server;
  listen [::]:80 default_server;
  server_name ${DOMAINS} _;

  # Загрузка проектов Базиса, фото и файлов распила (как на сайте: до 500 МБ).
  client_max_body_size 500m;
  proxy_request_buffering off;

  gzip on;
  gzip_comp_level 5;
  gzip_min_length 1024;
  gzip_types text/plain text/css application/javascript application/json image/svg+xml application/xml;

  location /_next/static/ {
    alias /srv/artisan/current/.next/static/;
    access_log off;
    expires 365d;
    add_header Cache-Control "public, max-age=31536000, immutable";
  }

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header X-Forwarded-Host \$host;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection \$connection_upgrade;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;
  }
}
EOF
ln -sfn /etc/nginx/sites-available/artisan /etc/nginx/sites-enabled/artisan
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx >/dev/null 2>&1
systemctl reload nginx
if [ "$#" -gt 0 ]; then
  args=()
  for d in $DOMAINS; do args+=(-d "$d"); done
  certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email \
    --redirect --expand "${args[@]}"
fi
echo "nginx: сайт подключён для: $DOMAINS"
WEBEOF
chmod 0755 /usr/local/sbin/artisan-web

if systemctl is-active --quiet caddy; then
  # Порт 80/443 уже у Caddy: свой nginx не запускаем.
  systemctl disable --now nginx >/dev/null 2>&1 || true
fi
/usr/local/sbin/artisan-web

say "Файрвол: открыты только SSH, 80, 443"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
systemctl enable --now fail2ban >/dev/null 2>&1 || true

say "Ключ для GitHub (деплой)"
KEY=/root/artisan-deploy-key
if [ ! -f "$KEY" ]; then
  ssh-keygen -q -t ed25519 -N "" -C "github-actions-artisan" -f "$KEY"
fi
install -d -o "$APP_USER" -g "$APP_USER" -m 700 "/home/$APP_USER/.ssh"
AUTH="/home/$APP_USER/.ssh/authorized_keys"
touch "$AUTH"
grep -qF "$(cat "$KEY.pub")" "$AUTH" || cat "$KEY.pub" >> "$AUTH"
chown "$APP_USER:$APP_USER" "$AUTH"; chmod 600 "$AUTH"

IP="$(curl -fsS --max-time 10 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"

cat <<EOF

=====================================================================
 Готово. Сервер настроен.

 Теперь откройте GitHub → репозиторий Artisan_shop → Settings →
 Secrets and variables → Actions → New repository secret
 и добавьте два секрета:

 1) Имя:     VPS_HOST
    Значение: ${IP}

 2) Имя:     VPS_SSH_KEY
    Значение: всё, что ниже между линиями, включая строки BEGIN и END
---------------------------------------------------------------------
$(cat "$KEY")
---------------------------------------------------------------------
 Этот ключ никому не пересылайте и в чат не вставляйте.
=====================================================================
EOF
