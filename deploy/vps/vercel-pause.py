#!/usr/bin/env python3
"""Поставить старый проект на Vercel на паузу или снять с паузы.

После переезда старый сайт на Vercel продолжал принимать заявки от клиентов
со старым адресом в кэше DNS. Пауза останавливает сайт, но не удаляет ни
проект, ни файлы Vercel Blob. Использует VERCEL_TOKEN.

  python3 vercel-pause.py pause|unpause --project artisan-shop-vercel
"""

import argparse
import importlib.util
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request

spec = importlib.util.spec_from_file_location(
    "vercel_env", pathlib.Path(__file__).with_name("vercel-env.py")
)
vercel_env = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vercel_env)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["pause", "unpause"])
    parser.add_argument("--project", default="artisan-shop-vercel")
    parser.add_argument("--domain", default="artisan.shop.kg")
    args = parser.parse_args()

    if not vercel_env.TOKEN:
        print("Нет секрета VERCEL_TOKEN.")
        sys.exit(1)

    project, team_id = vercel_env.find_project(args.domain, args.project)
    if not project:
        print("Проект на Vercel не найден.")
        sys.exit(1)

    query = ("?" + urllib.parse.urlencode({"teamId": team_id})) if team_id else ""
    req = urllib.request.Request(
        f"{vercel_env.API}/v1/projects/{project['id']}/{args.action}{query}",
        data=b"{}",
        method="POST",
        headers={
            "Authorization": f"Bearer {vercel_env.TOKEN}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            status = resp.status
    except urllib.error.HTTPError as err:
        print(f"Vercel ответил {err.code}")
        sys.exit(1)

    word = "на паузе" if args.action == "pause" else "снят с паузы"
    print(f"Проект {project['name']}: {word} (ответ {status})")


if __name__ == "__main__":
    main()
