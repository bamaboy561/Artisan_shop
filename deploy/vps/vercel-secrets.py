#!/usr/bin/env python3
"""Забрать из Vercel значения Sensitive-переменных (их не отдаёт API).

Как: создаём в проекте одноразовую production-сборку из двух файлов, без
привязки к доменам (autoAssignCustomDomains=false). Её сборка шифрует
переменные открытым ключом сервера (RSA-OAEP, закрытый ключ есть только на
сервере) и печатает шифр в лог сборки, после чего нарочно падает: такую
сборку нельзя открыть или назначить на домен. Скрипт читает шифр из лога,
удаляет сборку и печатает шифр в stdout (строки XSEC:...). Расшифровывает
сервер. Сайт на Vercel не меняется: до и после проверяем, что
artisan.shop.kg смотрит на ту же сборку, иначе возвращаем как было.

  python3 vercel-secrets.py --pubkey pub.pem > secrets.enc
"""

import argparse
import base64
import json
import sys
import time
import runpy
import urllib.parse
import urllib.request

_env = runpy.run_path(__file__.rsplit("/", 1)[0] + "/vercel-env.py")
API, TOKEN, log, api, find_project = (
    _env["API"],
    _env["TOKEN"],
    _env["log"],
    _env["api"],
    _env["find_project"],
)

DUMP = r"""
import { publicEncrypt, constants } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const pub = readFileSync("pub.pem", "utf8");
const keys = JSON.parse(readFileSync("keys.json", "utf8"));
const lines = [];
const missing = [];
for (const k of keys) {
  const v = process.env[k];
  if (v === undefined || v === "") { missing.push(k); continue; }
  lines.push(k + "=" + v.replace(/\r?\n/g, "\\n"));
}
const data = Buffer.from(lines.join("\n") + "\n", "utf8");
const out = [];
for (let i = 0; i < data.length; i += 400) {
  const enc = publicEncrypt(
    { key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    data.subarray(i, i + 400),
  );
  out.push("XSEC:" + enc.toString("base64"));
}
console.log("XSEC-BEGIN " + out.length);
for (const l of out) console.log(l);
console.log("XSEC-END");
console.log("XSEC-MISSING " + missing.join(","));
mkdirSync("public", { recursive: true });
writeFileSync("public/index.html", "");
// Нарочно падаем: эта сборка не должна стать сайтом.
process.exit(1);
"""


def call(method, path, team_id=None, body=None, **params):
    if team_id:
        params["teamId"] = team_id
    query = ("?" + urllib.parse.urlencode(params)) if params else ""
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        API + path + query,
        data=data,
        method=method,
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = resp.read()
        return json.loads(raw) if raw else {}


def alias_target(domain, team_id):
    try:
        return api(f"/v4/aliases/{domain}", team_id).get("deploymentId")
    except Exception:
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pubkey", required=True)
    parser.add_argument("--domain", default="artisan.shop.kg")
    args = parser.parse_args()
    if not TOKEN:
        log("Нет секрета VERCEL_TOKEN.")
        sys.exit(1)

    project, team_id = find_project(args.domain, "")
    if not project:
        log(f"Не найден проект с доменом {args.domain}.")
        sys.exit(1)
    log(f"Проект Vercel: {project['name']}")
    full = api(f"/v9/projects/{project['id']}", team_id)
    build_cmd = (full.get("buildCommand") or "").strip()
    install_cmd = (full.get("installCommand") or "").strip()
    root = (full.get("rootDirectory") or "").strip().strip("/")
    if build_cmd and build_cmd not in ("npm run build", "next build"):
        log("В проекте своя команда сборки, этот способ не подойдёт.")
        sys.exit(1)
    if install_cmd and not install_cmd.startswith("npm i"):
        log("В проекте своя команда установки, этот способ не подойдёт.")
        sys.exit(1)

    envs = api(f"/v10/projects/{project['id']}/env", team_id).get("envs", [])
    keys = sorted(
        {
            e["key"]
            for e in envs
            if "production" in (e.get("target") or [])
            and (e.get("type") == "sensitive" or not e.get("value"))
            and not e["key"].startswith(("VERCEL_", "TURBO_", "NX_"))
        }
    )
    log(f"Скрытых переменных: {len(keys)}")

    prefix = (root + "/") if root else ""
    pkg = {
        "name": "artisan-secret-transfer",
        "private": True,
        "type": "module",
        "scripts": {"build": "node xsec.mjs"},
        # Чтобы Vercel узнал Next.js и запустил сборку; сама сборка — наш скрипт.
        "dependencies": {"next": "^16.2.10"},
    }
    files = [
        {"file": prefix + "package.json", "data": json.dumps(pkg)},
        {"file": prefix + "xsec.mjs", "data": DUMP},
        {"file": prefix + "keys.json", "data": json.dumps(keys)},
        {"file": prefix + "pub.pem", "data": open(args.pubkey, encoding="utf-8").read()},
    ]

    before = alias_target(args.domain, team_id)
    log("Сейчас " + args.domain + (" привязан к сборке" if before else ": сборка не определена"))

    dep = call(
        "POST",
        "/v13/deployments",
        team_id,
        {
            "name": project["name"],
            "project": project["id"],
            "target": "production",
            "autoAssignCustomDomains": False,
            "files": files,
            "meta": {"purpose": "artisan-secret-transfer"},
        },
        skipAutoDetectionConfirmation="1",
    )
    dep_id = dep["id"]
    log("Одноразовая сборка создана, жду лог…")
    try:
        state = ""
        for _ in range(120):
            state = call("GET", f"/v13/deployments/{dep_id}", team_id).get("readyState", "")
            if state in ("READY", "ERROR", "CANCELED"):
                break
            time.sleep(5)
        events = call(
            "GET", f"/v3/deployments/{dep_id}/events", team_id, builds="1", direction="forward", limit="-1"
        )
        texts = []
        for ev in events if isinstance(events, list) else []:
            text = (ev.get("payload") or {}).get("text") or ev.get("text") or ""
            texts.extend(text.splitlines())
        chunks = [t.strip()[5:] for t in texts if t.strip().startswith("XSEC:")]
        missing = [t.strip()[13:] for t in texts if t.strip().startswith("XSEC-MISSING ")]
        if not chunks:
            log(f"В логе сборки нет данных (состояние {state}).")
            for t in texts[-15:]:
                if "XSEC" not in t:
                    log("  | " + t[:200])
            sys.exit(1)
        for c in chunks:
            base64.b64decode(c, validate=True)
            sys.stdout.write("XSEC:" + c + "\n")
        log(f"Получено частей: {len(chunks)}")
        if missing and missing[0]:
            log("Нет значения у: " + missing[0])
    finally:
        try:
            call("DELETE", f"/v13/deployments/{dep_id}", team_id)
            log("Одноразовая сборка удалена.")
        except Exception as exc:
            log(f"Не удалось удалить одноразовую сборку: {exc}")
        after = alias_target(args.domain, team_id)
        if before and after != before:
            log("ВНИМАНИЕ: домен сменил сборку, возвращаю прежнюю.")
            call("POST", f"/v2/deployments/{before}/aliases", team_id, {"alias": args.domain})
            call("POST", f"/v2/deployments/{before}/aliases", team_id, {"alias": "www." + args.domain})
        else:
            log(f"{args.domain} смотрит на ту же сборку, сайт не менялся.")


if __name__ == "__main__":
    main()
