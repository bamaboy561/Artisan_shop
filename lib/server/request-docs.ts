import "server-only";

import { getDb, hasDatabaseUrl } from "@/lib/db";
import { absoluteUrl } from "@/lib/seo";
import { readRequestFileBytes } from "@/lib/server/request-file-content";
import { getRequestDetailById } from "@/lib/server/request-inbox";
import {
  createRequestDocsToken,
  type RequestDocsPayload,
} from "@/lib/server/request-docs-token";
import {
  getClientRouteSheet,
  renderClientRouteSheetPdf,
} from "@/lib/server/route-sheet-pdf";
import {
  isTelegramBotConfigured,
  sendBotDocument,
} from "@/lib/server/telegram-bot";

export type RequestDocFile = {
  id: string;
  fileName: string;
  fileUrl: string;
  size: number | null;
  mimeType: string | null;
};

export function requestDocsPageUrl(input: {
  requestId: string;
  fileIds: string[];
  withRouteSheet: boolean;
}) {
  return absoluteUrl(`/dokumenty/${createRequestDocsToken(input)}`);
}

export function requestDocsRouteSheetPath(token: string) {
  return `/dokumenty/${token}/marshrutnyj-list`;
}

// Что увидит клиент по ссылке: только файлы этой заявки из подписи ссылки.
export async function getRequestDocs(payload: RequestDocsPayload) {
  const request = await getRequestDetailById(payload.requestId);

  if (!request) {
    return null;
  }

  const files: RequestDocFile[] = payload.fileIds
    .map((id) => request.files.find((file) => file.id === id))
    .filter((file): file is NonNullable<typeof file> => Boolean(file))
    .map((file) => ({
      id: file.id,
      fileName: file.fileName,
      fileUrl: file.fileUrl,
      size: file.size ?? null,
      mimeType: file.mimeType ?? null,
    }));

  return {
    number: request.number ?? request.id.slice(0, 8).toUpperCase(),
    contactName: request.contactName,
    withRouteSheet: payload.withRouteSheet,
    files,
  };
}

export async function getTelegramChatIdForUser(
  userId: string | null | undefined,
) {
  if (!userId || !hasDatabaseUrl() || !isTelegramBotConfigured()) {
    return null;
  }

  const user = await getDb().user.findUnique({
    where: { id: userId },
    select: { telegramChatId: true, isActive: true },
  });

  return user?.isActive && user.telegramChatId ? user.telegramChatId : null;
}

// Отправляет файлы в Telegram-бот клиенту. Возвращает, сколько ушло и
// какие файлы не удалось прочитать или отправить.
export async function sendRequestDocsToTelegram(input: {
  requestId: string;
  fileIds: string[];
  withRouteSheet: boolean;
}) {
  const request = await getRequestDetailById(input.requestId);

  if (!request) {
    return { ok: false as const, error: "Заявка не найдена." };
  }

  const chatId = await getTelegramChatIdForUser(request.userId);

  if (!chatId) {
    return {
      ok: false as const,
      error: "У клиента не подключён Telegram-бот.",
    };
  }

  const number = request.number ?? request.id.slice(0, 8).toUpperCase();
  const failed: string[] = [];
  let sent = 0;

  if (input.withRouteSheet) {
    const sheet = await getClientRouteSheet(request.id);

    if (sheet) {
      try {
        await sendBotDocument(
          chatId,
          {
            bytes: await renderClientRouteSheetPdf(sheet),
            fileName: sheet.fileName,
            mimeType: "application/pdf",
          },
          `Artisan: маршрутный лист по заявке ${number}`,
        );
        sent += 1;
      } catch (error) {
        console.error("[request-docs:telegram:route-sheet]", error);
        failed.push("Маршрутный лист");
      }
    } else {
      failed.push("Маршрутный лист");
    }
  }

  for (const id of input.fileIds) {
    const file = request.files.find((item) => item.id === id);

    if (!file) continue;

    const bytes = await readRequestFileBytes(file.fileUrl);

    if (!bytes) {
      failed.push(file.fileName);
      continue;
    }

    try {
      await sendBotDocument(
        chatId,
        { bytes, fileName: file.fileName, mimeType: file.mimeType },
        `Artisan: заявка ${number}`,
      );
      sent += 1;
    } catch (error) {
      console.error("[request-docs:telegram:file]", error);
      failed.push(file.fileName);
    }
  }

  return { ok: sent > 0, sent, failed, error: sent ? null : "Файлы не ушли." };
}
