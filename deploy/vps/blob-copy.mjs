#!/usr/bin/env node
// Копия файлов из Vercel Blob в папку (потом её забирает rsync на сервер).
//
//   node blob-copy.mjs size                  — сколько файлов и мегабайт
//   node blob-copy.mjs copy DIR [skip.txt]   — скачать в DIR всё, чего нет в skip.txt
//                                              (skip.txt: пути, уже лежащие на сервере)
//
// Токен берётся из BLOB_READ_WRITE_TOKEN. В лог идут только числа и итог,
// без адресов и имён файлов (репозиторий публичный).
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const token = process.env.BLOB_READ_WRITE_TOKEN;

if (!token) {
  console.log("Нет BLOB_READ_WRITE_TOKEN в переменных сайта.");
  process.exit(1);
}

async function listAll() {
  const blobs = [];
  let cursor = "";

  for (;;) {
    const url = new URL("https://vercel.com/api/blob");
    url.searchParams.set("limit", "1000");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${token}`, "x-api-version": "13" },
    });
    if (!response.ok) {
      console.log(`Vercel Blob ответил ${response.status}`);
      process.exit(1);
    }
    const page = await response.json();
    blobs.push(...page.blobs);
    if (!page.hasMore || !page.cursor) break;
    cursor = page.cursor;
  }

  return blobs;
}

function safeRelative(pathname) {
  const parts = pathname
    .split("/")
    .filter((part) => part && part !== "." && part !== "..");
  return parts.join("/");
}

const [mode, dir, skipFile] = process.argv.slice(2);
const blobs = await listAll();
const totalBytes = blobs.reduce((sum, blob) => sum + (blob.size || 0), 0);
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1);

// Адрес хранилища (одинаковое начало у всех адресов), нужен для замены в базе.
const bases = new Set(blobs.map((blob) => new URL(blob.url).origin + "/"));
await writeFile("blob-bases.txt", [...bases].join("\n") + "\n");

if (mode === "size") {
  const byFolder = new Map();
  for (const blob of blobs) {
    const folder = blob.pathname.split("/")[0] || "-";
    const item = byFolder.get(folder) ?? { count: 0, bytes: 0 };
    item.count += 1;
    item.bytes += blob.size || 0;
    byFolder.set(folder, item);
  }
  console.log(`Файлов в Vercel Blob: ${blobs.length}, всего ${mb(totalBytes)} МБ`);
  for (const [folder, item] of [...byFolder].sort()) {
    console.log(`  ${folder}: ${item.count} файлов, ${mb(item.bytes)} МБ`);
  }
  process.exit(0);
}

if (mode !== "copy" || !dir) {
  console.log("Режим: size или copy DIR");
  process.exit(1);
}

const skip = new Set();
if (skipFile) {
  try {
    for (const line of (await readFile(skipFile, "utf8")).split("\n")) {
      if (line.trim()) skip.add(line.trim());
    }
  } catch {}
}

let copied = 0;
let copiedBytes = 0;
let failed = 0;

for (const blob of blobs) {
  const rel = safeRelative(blob.pathname);
  if (!rel || skip.has(rel)) continue;
  const target = path.join(dir, rel);
  try {
    const response = await fetch(blob.url);
    if (!response.ok || !response.body) throw new Error(String(response.status));
    await mkdir(path.dirname(target), { recursive: true });
    await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
    copied += 1;
    copiedBytes += blob.size || 0;
  } catch {
    failed += 1;
  }
}

console.log(
  `Всего в Blob: ${blobs.length} (${mb(totalBytes)} МБ). Уже на сервере: ${skip.size}. ` +
    `Скачано сейчас: ${copied} (${mb(copiedBytes)} МБ). Ошибок: ${failed}.`,
);
if (failed > 0) process.exit(1);
