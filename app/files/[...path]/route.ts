import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import {
  isLocalFileStorage,
  resolveLocalStoragePath,
} from "@/lib/server/file-storage";

// Отдаёт файлы из хранилища на своём сервере (FILE_STORAGE_DIR): фото
// товаров, файлы заявок, фото смен, проекты Базиса. Имена файлов содержат
// случайную часть, поэтому их можно долго держать в кэше браузера.

type Ctx = { params: Promise<{ path: string[] }> };

const contentTypes: Record<string, string> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json",
  ".xml": "application/xml",
  ".zip": "application/zip",
  ".dxf": "application/dxf",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

// Эти типы браузер может исполнить как страницу: отдаём их только на скачивание.
const inlineSafe = new Set([
  ".avif",
  ".gif",
  ".jpeg",
  ".jpg",
  ".png",
  ".webp",
  ".pdf",
  ".mp4",
  ".mov",
  ".webm",
]);

async function serve(context: Ctx, withBody: boolean) {
  if (!isLocalFileStorage()) {
    return new Response("Not found", { status: 404 });
  }

  const { path: parts } = await context.params;
  const target = resolveLocalStoragePath((parts ?? []).join("/"));

  if (!target) {
    return new Response("Not found", { status: 404 });
  }

  let size: number;
  let mtime: Date;

  try {
    const info = await stat(target);

    if (!info.isFile()) {
      return new Response("Not found", { status: 404 });
    }

    size = info.size;
    mtime = info.mtime;
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const ext = path.extname(target).toLowerCase();
  const fileName = path.basename(target);
  const headers = new Headers({
    "Content-Type": contentTypes[ext] ?? "application/octet-stream",
    "Content-Length": String(size),
    "Last-Modified": mtime.toUTCString(),
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${inlineSafe.has(ext) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  });

  if (!withBody) {
    return new Response(null, { status: 200, headers });
  }

  const stream = Readable.toWeb(createReadStream(target)) as ReadableStream;

  return new Response(stream, { status: 200, headers });
}

export async function GET(_request: Request, context: Ctx) {
  return serve(context, true);
}

export async function HEAD(_request: Request, context: Ctx) {
  return serve(context, false);
}
