# Переезд artisan.shop.kg с Vercel на VPS Hoster

Сервер: 3 vCPU, 2.5 ГБ, 60 ГБ SSD, Ubuntu 24.04 без панели.
Сайт и PostgreSQL работают на одном сервере. Вход 80/443: если на сервере уже есть Caddy (у Султана рядом работает artdb), сайт добавляется в него блоком `/etc/caddy/artisan.caddy` и HTTPS Caddy получает сам; иначе ставится nginx + certbot. Уже работающий PostgreSQL на 5432 используется как есть (своя база artisan).

## Главная особенность Hoster

Входящий канал из-за пределов Кыргызстана — **1 Мбит/с**, исходящий — 50.
Поэтому:

- сайт **собирается на GitHub** («Сервер: выложить сайт») и приезжает
  готовым; rsync шлёт только изменённые файлы (первый раз ~50 МБ,
  примерно 7 минут, потом обычно 5–15 МБ);
- база копируется сжатой (`pg_dump -Fc -Z 9`) с докачкой при обрыве;
- картинки товаров с чужих сайтов и Vercel Blob сервер скачивает медленно
  при первом показе, потом берёт из кэша (`/srv/artisan/shared/cache`,
  переживает обновления).

Файлы (фото товаров, файлы заявок, фото смен, проекты Базиса) на сервере
лежат в `/srv/artisan/shared/files` и отдаются по адресу `/files/...`
(переменная `FILE_STORAGE_DIR`, её ставит «Сервер: переменные сайта»).
Старые файлы переносит из Vercel Blob «Сервер: файлы из Vercel»:
`size` — посчитать, `copy` — скачать на сервер (можно повторять),
`switch` — докачать и заменить адреса в базе на `/files/...` (перед этим
копия базы). Пока `switch` не сделан, проект на Vercel **не удалять**.

## Что где на сервере

| Что | Где |
|---|---|
| Текущая сборка | `/srv/artisan/current` → `/srv/artisan/releases/<id>` (5 последних) |
| Переменные сайта | `/srv/artisan/shared/.env` (пишет «Сервер: переменные сайта») |
| Пароль базы | `/srv/artisan/shared/db.env` (создаёт setup-server.sh) |
| Файлы сайта (фото, заявки, Базис) | `/srv/artisan/shared/files` |
| Файлы заявок без Blob, runtime | `/srv/artisan/shared/uploads`, `/srv/artisan/shared/runtime` |
| Копии базы | `/srv/artisan/backups`, каждую ночь в 3:30, 14 дней |
| Сервис | `systemctl status artisan`, логи `journalctl -u artisan` |
| Крон | `/etc/cron.d/artisan`: 9:00 daily-maintenance, 10:00 loyalty-monthly-review (как было на Vercel). Включается только командой `cron-on` |

Оповещения о сроках (каждые 30 минут) по-прежнему шлёт GitHub Actions
`production-deadlines.yml` на адрес artisan.shop.kg, менять ничего не нужно.

## Шаги

### 1. Сервер (один раз)

1. В кабинете Hoster поставить **Ubuntu 24.04** без панели.
2. На компьютере открыть PowerShell и войти: `ssh root@IP_СЕРВЕРА`
   (пароль из письма Hoster, при вводе он не виден — это нормально).
3. Вставить и нажать Enter:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/bamaboy561/Artisan_shop/main/deploy/vps/setup-server.sh | bash
   ```

   Ставится 15–30 минут. В конце скрипт покажет `VPS_HOST` и ключ `VPS_SSH_KEY`.

### 2. Секреты в GitHub

GitHub → Artisan_shop → Settings → Secrets and variables → Actions →
New repository secret:

- `VPS_HOST` — IP сервера;
- `VPS_SSH_KEY` — ключ, который показал скрипт (вместе со строками BEGIN/END);
- `VERCEL_TOKEN` — создать на https://vercel.com/account/tokens.

Если «Сервер: переменные сайта» напишет, что Vercel не отдал какие-то
значения (Sensitive), запустите «Сервер: скрытые настройки из Vercel»
(написать `ДА`): одноразовая сборка на Vercel без домена зашифрует их
ключом сервера, расшифрует только сервер (`/srv/artisan/shared/vercel-secrets.env`),
сборка сразу удаляется, сайт на Vercel не меняется. Отдельные значения можно
также задать секретом `VPS_ENV_EXTRA` (строки `ИМЯ=значение`), он важнее.

### 3. Проверка на копии (сайт на Vercel продолжает работать)

1. В DNS добавить запись **A `new.artisan.shop.kg` → IP сервера**.
2. Actions → «Сервер: скрытые настройки из Vercel» → `ДА`, затем
   «Сервер: переменные сайта» → phase `test`.
3. Actions → «Сервер: скопировать базу» → написать `ДА`.
4. Actions → «Сервер: выложить сайт».
5. Actions → «Сервер: обслуживание» → `ssl`, домены `new.artisan.shop.kg`.
6. Открыть https://new.artisan.shop.kg и проверить. Telegram, письма, push и 1С в этом
   режиме выключены, крон выключен. Всё, что сделано на копии, при
   переезде будет заменено свежей базой.

### 4. Переезд (вечером, когда нет клиентов, ~15 минут простоя)

За день до этого: в DNS у записей `artisan.shop.kg` и `www` поставить TTL 300.

1. «Сервер: переменные сайта» → phase `live`.
2. «Сервер: скопировать базу» → `ДА` (свежая копия).
3. «Сервер: выложить сайт».
4. В DNS: A `artisan.shop.kg` и `www.artisan.shop.kg` → IP сервера
   (убрать записи Vercel).
5. Через 5–10 минут: «Сервер: обслуживание» → `ssl`, домены
   `artisan.shop.kg www.artisan.shop.kg new.artisan.shop.kg`.
6. «Сервер: обслуживание» → `cron-on`.
7. В GitHub → Settings → Variables → `VPS_AUTO_DEPLOY` = `1`: дальше
   каждое слияние в main само выкладывается на сервер.
8. На Vercel отключить автодеплой (Settings → Git → Disconnect), проект
   и Blob не удалять.

### Откат

Вернуть в DNS записи Vercel. Данные, внесённые на сервере после
переезда, в старой базе не появятся.
