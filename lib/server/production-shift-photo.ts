import "server-only";

import sharp from "sharp";

import {
  isFileStorageConfigured,
  putStoredFile,
} from "@/lib/server/file-storage";

const maxBytes = 15 * 1024 * 1024;

// Фото станка при сдаче смены: уменьшаем до 1600 px и кладём в хранилище файлов.
// Без хранилища фото просто не сохраняется — сдача смены не ломается.
export async function uploadShiftPhoto(file: File, userId: string) {
  if (!isFileStorageConfigured()) return null;
  if (!file.type.startsWith("image/") || file.size > maxBytes) return null;
  const input = Buffer.from(await file.arrayBuffer());
  const output = await sharp(input)
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 78 })
    .toBuffer();
  const safeUser = userId.replace(/[^\w-]/g, "").slice(0, 40) || "user";
  const stored = await putStoredFile(`shifts/${safeUser}/${Date.now()}.jpg`, output, {
    addRandomSuffix: true,
    contentType: "image/jpeg",
  });
  return stored.url;
}
