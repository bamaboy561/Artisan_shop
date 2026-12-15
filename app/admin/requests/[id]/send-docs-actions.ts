"use server";

import { MAX_REQUEST_DOC_FILES } from "@/features/cutting/request-docs";
import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessRequestType } from "@/lib/auth/roles";
import { logOperationEvent } from "@/lib/server/operation-events";
import {
  requestDocsPageUrl,
  sendRequestDocsToTelegram,
} from "@/lib/server/request-docs";
import { getRequestDetailById } from "@/lib/server/request-inbox";

type DocsSelection = {
  requestId: string;
  fileIds: string[];
  withRouteSheet: boolean;
};

async function checkAccess(requestId: string) {
  const session = await requireAdminSession(
    "/login?next=/admin/requests",
    `/admin/requests/${requestId}`,
  );
  const request = await getRequestDetailById(requestId);

  if (!request || !canAccessRequestType(session.roleCode, request.type)) {
    return null;
  }

  return { session, request };
}

function cleanSelection(
  input: DocsSelection,
  files: { id: string }[],
): DocsSelection | null {
  const known = new Set(files.map((file) => file.id));
  const fileIds = [
    ...new Set(
      (Array.isArray(input.fileIds) ? input.fileIds : []).filter(
        (id) => typeof id === "string" && known.has(id),
      ),
    ),
  ];

  // Больше лимита не режем молча: интерфейс не даёт столько отметить.
  if (fileIds.length > MAX_REQUEST_DOC_FILES) {
    return null;
  }

  return {
    requestId: input.requestId,
    fileIds,
    withRouteSheet: Boolean(input.withRouteSheet),
  };
}

// Ссылка на страницу документов для клиента под текущий выбор файлов.
export async function getRequestDocsLinkAction(input: DocsSelection) {
  const access = await checkAccess(input.requestId);

  if (!access) {
    return { url: null };
  }

  const selection = cleanSelection(input, access.request.files);

  if (
    !selection ||
    (!selection.withRouteSheet && selection.fileIds.length === 0)
  ) {
    return { url: null };
  }

  return { url: requestDocsPageUrl(selection) };
}

export async function sendRequestDocsTelegramAction(input: DocsSelection) {
  const access = await checkAccess(input.requestId);

  if (!access) {
    return { ok: false, message: "Нет доступа к заявке." };
  }

  const selection = cleanSelection(input, access.request.files);

  if (!selection) {
    return {
      ok: false,
      message: `Можно отправить не больше ${MAX_REQUEST_DOC_FILES} файлов за раз.`,
    };
  }

  if (!selection.withRouteSheet && selection.fileIds.length === 0) {
    return { ok: false, message: "Отметьте хотя бы один файл." };
  }

  const result = await sendRequestDocsToTelegram(selection);

  if (!result.ok) {
    return { ok: false, message: result.error ?? "Файлы не ушли." };
  }

  const failed = "failed" in result ? result.failed : [];

  await logOperationEvent({
    entityType: "request",
    entityId: selection.requestId,
    eventType: "result_files",
    title: `Файлы отправлены клиенту в Telegram: ${result.sent}`,
    description: failed.length ? `Не ушли: ${failed.join(", ")}` : null,
    isVisibleToClient: false,
    actor: access.session,
  });

  return {
    ok: true,
    message: failed.length
      ? `Отправлено: ${result.sent}. Не ушли: ${failed.join(", ")}.`
      : `Отправлено в Telegram: ${result.sent}.`,
  };
}
