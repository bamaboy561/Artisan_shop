import "server-only";

import { randomBytes } from "node:crypto";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

// Хранилище файлов сайта (фото товаров, файлы заявок, фото смен, проекты
// Базиса). На своём сервере файлы лежат в папке FILE_STORAGE_DIR и отдаются
// по адресу /files/...; на Vercel — в Vercel Blob (BLOB_READ_WRITE_TOKEN).
// Папка важнее: если она задана, Blob для новых файлов не используется.

export const LOCAL_FILES_URL_PREFIX = "/files/";

export type StoredFileInfo = {
  url: string;
  pathname: string;
  size: number;
  uploadedAt: Date;
};

function localRoot() {
  const dir = process.env.FILE_STORAGE_DIR?.trim();

  return dir ? path.resolve(dir) : null;
}

// Папка хранилища на сервере (или null, если файлы лежат в Vercel Blob).
export function localStorageRoot() {
  return localRoot();
}

export function isLocalFileStorage() {
  return Boolean(localRoot());
}

export function isFileStorageConfigured() {
  return isLocalFileStorage() || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

// Путь внутри хранилища: только безопасные части, без «..» и пустых кусков.
export function normalizeStoragePath(pathname: string) {
  const parts = pathname
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..");

  return parts.join("/");
}

// Абсолютный путь файла в папке хранилища или null, если путь выходит за неё.
export function resolveLocalStoragePath(pathname: string) {
  const root = localRoot();

  if (!root) return null;

  const clean = normalizeStoragePath(pathname);

  if (!clean) return null;

  const target = path.resolve(root, clean);

  return target.startsWith(root + path.sep) ? target : null;
}

function withRandomSuffix(pathname: string) {
  const ext = path.posix.extname(pathname);
  const base = ext ? pathname.slice(0, -ext.length) : pathname;

  return `${base}-${randomBytes(8).toString("hex")}${ext}`;
}

function encodePathForUrl(pathname: string) {
  return pathname.split("/").map(encodeURIComponent).join("/");
}

export function localFileUrl(pathname: string) {
  return LOCAL_FILES_URL_PREFIX + encodePathForUrl(pathname);
}

// Путь в хранилище по адресу /files/... (или null для чужих адресов).
export function storagePathFromLocalUrl(url: string) {
  if (!url.startsWith(LOCAL_FILES_URL_PREFIX)) return null;

  try {
    return normalizeStoragePath(
      decodeURIComponent(url.slice(LOCAL_FILES_URL_PREFIX.length).split("?")[0]),
    );
  } catch {
    return null;
  }
}

type PutOptions = {
  contentType?: string;
  addRandomSuffix?: boolean;
};

export async function putStoredFile(
  pathname: string,
  data: File | Blob | Buffer,
  options: PutOptions = {},
) {
  const root = localRoot();

  if (root) {
    let clean = normalizeStoragePath(pathname);

    if (!clean) throw new Error("Пустой путь файла");
    if (options.addRandomSuffix) clean = withRandomSuffix(clean);

    const target = resolveLocalStoragePath(clean);

    if (!target) throw new Error("Недопустимый путь файла");

    const bytes = Buffer.isBuffer(data)
      ? data
      : Buffer.from(await data.arrayBuffer());

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes);

    return { url: localFileUrl(clean), pathname: clean };
  }

  const { put } = await import("@vercel/blob");
  const blob = await put(pathname, data, {
    access: "public",
    addRandomSuffix: options.addRandomSuffix ?? false,
    contentType: options.contentType,
  });

  return { url: blob.url, pathname: blob.pathname };
}

async function walk(dir: string, rootDir: string, out: StoredFileInfo[]) {
  let entries;

  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      await walk(full, rootDir, out);
    } else if (entry.isFile()) {
      const info = await stat(full);
      const pathname = path.relative(rootDir, full).split(path.sep).join("/");

      out.push({
        url: localFileUrl(pathname),
        pathname,
        size: info.size,
        uploadedAt: info.mtime,
      });
    }
  }
}

// Файлы с путём, начинающимся с prefix (prefix — папка, например "bazis-temp/").
export async function listStoredFiles(prefix: string, limit = 2000) {
  const root = localRoot();

  if (root) {
    const dir = resolveLocalStoragePath(prefix);
    const out: StoredFileInfo[] = [];

    if (dir) await walk(dir, root, out);

    return out.slice(0, limit);
  }

  const { list } = await import("@vercel/blob");
  const out: StoredFileInfo[] = [];
  let cursor: string | undefined;

  while (out.length < limit) {
    const result = await list({ prefix, limit: 1000, cursor });

    for (const blob of result.blobs) {
      out.push({
        url: blob.url,
        pathname: blob.pathname,
        size: blob.size,
        uploadedAt: new Date(blob.uploadedAt),
      });
    }

    if (!result.hasMore || !result.cursor) break;
    cursor = result.cursor;
  }

  return out.slice(0, limit);
}

export async function deleteStoredFiles(urls: string[]) {
  if (urls.length === 0) return;

  const local = urls.filter((url) => url.startsWith(LOCAL_FILES_URL_PREFIX));
  const remote = urls.filter((url) => !url.startsWith(LOCAL_FILES_URL_PREFIX));

  for (const url of local) {
    const pathname = storagePathFromLocalUrl(url);
    const target = pathname ? resolveLocalStoragePath(pathname) : null;

    if (target) await rm(target, { force: true });
  }

  if (remote.length > 0 && process.env.BLOB_READ_WRITE_TOKEN) {
    const { del } = await import("@vercel/blob");

    await del(remote);
  }
}
