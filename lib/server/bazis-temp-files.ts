import "server-only";

import { randomBytes } from "node:crypto";

import {
  deleteStoredFiles,
  isFileStorageConfigured,
  listStoredFiles,
  putStoredFile,
} from "@/lib/server/file-storage";

// Проекты Базиса, которые клиенты открывают на странице /bazis. Копию файла
// держим в хранилище файлов два дня: если у клиента что-то не так, менеджер
// скачает файл и откроет его в Базисе. Потом файл удаляется.
const PREFIX = "bazis-temp/";
export const BAZIS_TEMP_KEEP_HOURS = 48;
const KEEP_MS = BAZIS_TEMP_KEEP_HOURS * 60 * 60 * 1000;

export type BazisTempFile = {
  url: string;
  fileName: string;
  sizeBytes: number;
  uploadedAt: Date;
  expiresAt: Date;
};

export function isBazisTempStorageConfigured() {
  return isFileStorageConfigured();
}

function safeFileName(fileName: string) {
  const base = fileName
    .replace(/\.b3d$/i, "")
    .replace(/[^\p{L}\p{N}._ -]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

  return `${base || "проект"}.b3d`;
}

// Время загрузки стоит в начале пути, поэтому старые файлы находятся без
// отдельной таблицы. Случайная часть не даёт угадать адрес чужого файла.
export async function saveBazisTempFile(file: File) {
  if (!isBazisTempStorageConfigured()) {
    return false;
  }

  await putStoredFile(
    `${PREFIX}${Date.now()}-${randomBytes(12).toString("hex")}/${safeFileName(file.name)}`,
    file,
  );

  return true;
}

async function listAll(): Promise<BazisTempFile[]> {
  // Не больше 2000 файлов за раз: этого хватает на два дня с запасом.
  const files = await listStoredFiles(PREFIX, 2000);

  return files.map((file) => ({
    url: file.url,
    fileName: file.pathname.split("/").pop() || "проект.b3d",
    sizeBytes: file.size,
    uploadedAt: file.uploadedAt,
    expiresAt: new Date(file.uploadedAt.getTime() + KEEP_MS),
  }));
}

// Удаляет файлы старше двух дней и возвращает их число.
export async function cleanupBazisTempFiles(now = new Date()) {
  if (!isBazisTempStorageConfigured()) {
    return 0;
  }

  const expired = (await listAll()).filter(
    (file) => file.expiresAt.getTime() <= now.getTime(),
  );

  if (expired.length > 0) {
    await deleteStoredFiles(expired.map((file) => file.url));
  }

  return expired.length;
}

// Файлы, которые ещё не пора удалять: новые сверху.
export async function listBazisTempFiles(now = new Date()) {
  if (!isBazisTempStorageConfigured()) {
    return [];
  }

  return (await listAll())
    .filter((file) => file.expiresAt.getTime() > now.getTime())
    .sort(
      (left, right) => right.uploadedAt.getTime() - left.uploadedAt.getTime(),
    );
}
