"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { RequestFileKind, RequestStatus } from "@/generated/prisma";
import { verifySession } from "@/lib/auth/dal";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { logOperationEvent } from "@/lib/server/operation-events";
import {
  isAllowedRequestFile,
  persistRequestFiles,
} from "@/lib/server/request-inbox";
import { withBazisExtensions } from "@/lib/bazis-file";

const requestUploadStatuses = [
  RequestStatus.NEW,
  RequestStatus.IN_REVIEW,
  RequestStatus.QUOTE_SENT,
  RequestStatus.WAITING_FOR_CLIENT,
  RequestStatus.IN_PROGRESS,
];

const maxClientFileBytes = 100 * 1024 * 1024;
const maxClientFilesPerUpload = 10;

function getString(formData: FormData, key: string) {
  const value = formData.get(key);

  return typeof value === "string" ? value.trim() : "";
}

function getFileList(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .filter(
      (value): value is File =>
        typeof value !== "string" &&
        typeof value.name === "string" &&
        value.size > 0,
    );
}

function getActorName(session: Awaited<ReturnType<typeof verifySession>>) {
  return (
    [session.firstName, session.lastName].filter(Boolean).join(" ") ||
    session.email
  );
}

export async function uploadAccountRequestFilesAction(formData: FormData) {
  if (!hasDatabaseUrl()) {
    return;
  }

  const session = await verifySession("/login?next=/account/requests");
  const requestId = getString(formData, "requestId");
  const files = (
    await withBazisExtensions(getFileList(formData, "files"))
  ).filter((file) => isAllowedRequestFile(file.name));

  // Защита диска сервера: не больше 10 файлов до 100 МБ за раз. Ничего не
  // отбрасываем молча — клиент видит, почему файлы не добавлены.
  if (
    files.length > maxClientFilesPerUpload ||
    files.some((file) => file.size > maxClientFileBytes)
  ) {
    redirect("/account/requests?upload=limit");
  }

  if (!requestId || files.length === 0) {
    return;
  }

  const db = getDb();
  const request = await db.request.findFirst({
    where: {
      id: requestId,
      userId: session.userId,
      status: {
        in: requestUploadStatuses,
      },
    },
    select: {
      id: true,
      number: true,
    },
  });

  if (!request) {
    return;
  }

  const storedFiles = await persistRequestFiles(request.id, files, {
    directorySlug: "client",
    kind: RequestFileKind.CLIENT_UPLOAD,
    isVisibleToClient: true,
    uploadedByUserId: session.userId,
    uploadedByName: getActorName(session),
  });

  if (storedFiles.length === 0) {
    return;
  }

  await db.requestFile.createMany({
    data: storedFiles.map((file) => ({
      requestId: request.id,
      kind: file.kind ?? RequestFileKind.CLIENT_UPLOAD,
      isVisibleToClient: true,
      uploadedByUserId: session.userId,
      uploadedByName: getActorName(session),
      note: null,
      fileName: file.fileName,
      fileUrl: file.fileUrl,
      mimeType: file.mimeType ?? null,
      size: file.size ?? null,
    })),
  });

  await logOperationEvent({
    entityType: "request",
    entityId: request.id,
    eventType: "client_files",
    title: `Клиент добавил файлы: ${storedFiles.length}`,
    description: "Файлы доступны менеджеру в карточке заявки.",
    isVisibleToClient: true,
    actorName: getActorName(session),
  });

  revalidatePath("/account/requests");
  revalidatePath("/admin");
  revalidatePath("/admin/requests");
  revalidatePath(`/admin/requests/${request.id}`);
  revalidatePath("/admin/cutting");
}
