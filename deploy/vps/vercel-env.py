#!/usr/bin/env python3
"""Собрать .env для VPS из переменных production-проекта на Vercel.

Использует VERCEL_TOKEN. Находит проект, к которому привязан домен
(по умолчанию artisan.shop.kg), берёт его production-переменные, заменяет
адрес базы на локальный (db.env с сервера) и печатает в stdout готовый .env.
В stderr — только имена переменных, без значений (репозиторий публичный).

  python3 vercel-env.py --db-env db.env --phase test|live [--site-url URL]
"""

import argparse
import json
import os
import sys
import urllib.parse
import urllib.request

API = "https://api.vercel.com"
TOKEN = os.environ.get("VERCEL_TOKEN", "").strip()

# Служебные переменные Vercel и сборки: на сервере не нужны.
SKIP_PREFIXES = ("VERCEL_", "TURBO_", "NX_")
SKIP_KEYS = {"VERCEL", "CI", "ARTISAN_RUN_PRISMA_PUSH", "ARTISAN_ACCEPT_PRISMA_DATA_LOSS"}


def log(msg):
    print(msg, file=sys.stderr)


def api(path, team_id=None, **params):
    if team_id:
        params["teamId"] = team_id
    query = ("?" + urllib.parse.urlencode(params)) if params else ""
    req = urllib.request.Request(
        API + path + query, headers={"Authorization": f"Bearer {TOKEN}"}
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)


def find_project(domain, project_hint):
    scopes = [None]
    try:
        scopes += [t["id"] for t in api("/v2/teams").get("teams", [])]
    except Exception:
        pass
    for team_id in scopes:
        try:
            projects = api("/v9/projects", team_id, limit=100).get("projects", [])
        except Exception:
            continue
        for project in projects:
            if project_hint and project["name"] == project_hint:
                return project, team_id
            try:
                domains = api(f"/v9/projects/{project['id']}/domains", team_id).get("domains", [])
            except Exception:
                continue
            if any(d.get("name") == domain for d in domains):
                return project, team_id
    return None, None


def quote(value):
    """Значение для node --env-file (тот же разбор, что у dotenv)."""
    if "\n" in value or "\r" in value:
        if '"' in value:
            raise ValueError("multiline value with double quote")
        return '"' + value.replace("\r\n", "\n").replace("\n", "\\n") + '"'
    if "'" not in value:
        return "'" + value + "'"
    if '"' not in value:
        return '"' + value + '"'
    if "`" not in value:
        return "`" + value + "`"
    raise ValueError("value with all quote kinds")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db-env", default="")
    parser.add_argument("--phase", choices=["test", "live"], default="test")
    parser.add_argument(
        "--source-db",
        action="store_true",
        help="напечатать только адрес текущей базы (для pg_dump) и выйти",
    )
    parser.add_argument("--domain", default="artisan.shop.kg")
    parser.add_argument("--project", default="")
    parser.add_argument("--site-url", default="")
    parser.add_argument("--extra", default="", help="файл KEY=VALUE, перекрывает Vercel")
    args = parser.parse_args()

    if not TOKEN:
        log("Нет секрета VERCEL_TOKEN.")
        sys.exit(1)

    project, team_id = find_project(args.domain, args.project)
    if not project:
        log(f"На Vercel не найден проект с доменом {args.domain}.")
        sys.exit(1)
    log(f"Проект Vercel: {project['name']}")

    envs = api(f"/v10/projects/{project['id']}/env", team_id, decrypt="true").get("envs", [])
    values = {}
    empty = []
    for env in envs:
        if "production" not in (env.get("target") or []):
            continue
        key = env["key"]
        if key in SKIP_KEYS or key.startswith(SKIP_PREFIXES):
            continue
        value = env.get("value")
        if env.get("type") in ("encrypted", "secret") or not value:
            try:
                one = api(f"/v1/projects/{project['id']}/env/{env['id']}", team_id)
                value = one.get("value") if one.get("decrypted", True) else None
            except Exception:
                value = None
        if env.get("type") == "sensitive" or value is None:
            empty.append(key)
            continue
        values[key] = value

    # VPS_ENV_EXTRA: значения, которые Vercel не отдаёт (Sensitive). Перекрывают Vercel,
    # в том числе адрес старой базы для копирования.
    if args.extra and os.path.exists(args.extra):
        with open(args.extra, encoding="utf-8") as fh:
            for line in fh:
                line = line.rstrip("\r\n")
                if line and not line.startswith("#") and "=" in line:
                    key, value = line.split("=", 1)
                    values[key.strip()] = value
                    if key.strip() in empty:
                        empty.remove(key.strip())

    if args.source_db:
        url = (
            values.get("SOURCE_DATABASE_URL")
            or values.get("DIRECT_URL")
            or values.get("DATABASE_URL_UNPOOLED")
            or values.get("POSTGRES_URL_NON_POOLING")
            or values.get("DATABASE_URL")
        )
        if not url:
            log("На Vercel нет DATABASE_URL / DIRECT_URL.")
            sys.exit(1)
        # psql/pg_dump не понимают параметры Prisma (schema, pgbouncer...).
        parts = urllib.parse.urlsplit(url)
        if not parts.scheme.startswith("postgres"):
            log(f"Адрес базы вида {parts.scheme}:// — нужен прямой postgres:// (DIRECT_URL).")
            sys.exit(1)
        keep = [
            (k, v)
            for k, v in urllib.parse.parse_qsl(parts.query)
            if k in ("sslmode", "sslrootcert", "options")
        ]
        if not any(k == "sslmode" for k, _ in keep):
            keep.append(("sslmode", "require"))
        scheme = "postgresql"
        sys.stdout.write(
            urllib.parse.urlunsplit(
                (scheme, parts.netloc, parts.path, urllib.parse.urlencode(keep), "")
            )
            + "\n"
        )
        return

    with open(args.db_env, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key] = value

    # Адреса старой базы (Neon) на сервере не нужны: сайт работает с локальной базой.
    for key in list(values):
        if key in ("SOURCE_DATABASE_URL", "DATABASE_URL_UNPOOLED", "NEON_PROJECT_ID") or key.startswith(("PG", "POSTGRES_")):
            values.pop(key)

    # Код проверяет VERCEL_ENV === "production" (например, секрет вебхука Telegram).
    values["VERCEL_ENV"] = "production"
    values["ARTISAN_DEMO_MODE"] = "false"
    # Новые файлы (фото, файлы заявок, проекты Базиса) сайт кладёт в папку на
    # сервере и отдаёт по /files/... — Vercel Blob для них больше не нужен.
    values["FILE_STORAGE_DIR"] = "/srv/artisan/shared/files"

    if args.phase == "test":
        # Проверочный запуск на копии базы с настоящими клиентами: ничего не
        # отправлять наружу. Флага TELEGRAM_NOTIFICATIONS_ENABLED мало: личные
        # сообщения клиентам, письма и push идут мимо него, поэтому убираем ключи.
        for key in (
            "TELEGRAM_BOT_TOKEN",
            "RESEND_API_KEY",
            "FIREBASE_PRIVATE_KEY",
            "ONE_C_WEBHOOK_URL",
            "ONE_C_API_KEY",
            "ONE_C_PASSWORD",
        ):
            values.pop(key, None)
        values["TELEGRAM_NOTIFICATIONS_ENABLED"] = "false"
        values["ONE_C_SYNC_ENABLED"] = "false"
        values["NEXT_PUBLIC_SITE_URL"] = args.site_url or "https://new.artisan.shop.kg"
    elif args.site_url:
        values["NEXT_PUBLIC_SITE_URL"] = args.site_url

    out = [f"# Сгенерировано из Vercel ({project['name']}), фаза {args.phase}"]
    for key in sorted(values):
        out.append(f"{key}={quote(values[key])}")
    sys.stdout.write("\n".join(out) + "\n")

    log("Переменные на сервере: " + ", ".join(sorted(values)))
    empty = [
        k for k in empty
        if k not in ("DATABASE_URL", "DIRECT_URL", "DATABASE_URL_UNPOOLED", "NEON_PROJECT_ID")
        and not k.startswith(("PG", "POSTGRES_"))
        and k not in values
    ]
    if empty:
        log(
            "Vercel не отдал значения (помечены Sensitive), их надо вписать вручную: "
            + ", ".join(sorted(empty))
        )


if __name__ == "__main__":
    main()
