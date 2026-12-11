import "server-only";

import { readRequestFileBytes } from "@/lib/server/request-file-content";

// Отдаёт браузеру файл 3D-модели из заявки: модель читается на стороне
// клиента. Доступ проверяет вызывающий маршрут.
export async function requestModelFileResponse(file: {
  fileUrl: string;
  fileName: string;
}) {
  const bytes = await readRequestFileBytes(file.fileUrl);

  if (!bytes) {
    return new Response("Не удалось открыть файл модели.", { status: 502 });
  }

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="model"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
