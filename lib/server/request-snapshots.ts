import "server-only";

import { getDb, hasDatabaseUrl } from "@/lib/db";
import {
  describeDiff,
  diffSnapshots,
  type RequestSnapshot,
  type SnapshotDiff,
  type SnapshotPart,
} from "@/features/cutting/request-snapshot";
import { getRequestRevisionsEnabled } from "@/lib/server/request-revisions-settings";

// Чей это проект: кабинет клиента, иначе телефон (только цифры).
function ownerKeyOf(owner: { userId?: string | null; phone?: string | null }) {
  if (owner.userId) return `user:${owner.userId}`;
  const digits = (owner.phone ?? "").replace(/\D/g, "");
  return digits.length >= 6 ? `phone:${digits.slice(-12)}` : null;
}

export type SavedSnapshot = {
  revision: number;
  previous: { id: string; number: string | null } | null;
  diffLines: string[];
};

// Сохранить снимок новой заявки. Тот же проект того же клиента уже был —
// это следующая ревизия: считаем разницу, прошлой заявке ставим отметку
// «есть новая ревизия» и заметку менеджеру в обе карточки.
export async function saveRequestSnapshot(
  request: { id: string; number: string | null },
  snapshot: RequestSnapshot,
  owner: { userId?: string | null; phone?: string | null },
): Promise<SavedSnapshot | null> {
  if (!hasDatabaseUrl() || !(await getRequestRevisionsEnabled())) return null;
  const db = getDb();
  const ownerKey = ownerKeyOf(owner);
  const previous =
    snapshot.projectKey && ownerKey
      ? await db.cuttingRequestSnapshot.findFirst({
          where: {
            projectKey: snapshot.projectKey,
            ownerKey,
            requestId: { not: request.id },
          },
          orderBy: { createdAt: "desc" },
          select: {
            requestId: true,
            revision: true,
            parts: true,
            request: { select: { number: true } },
          },
        })
      : null;
  const diff: SnapshotDiff | null = previous
    ? diffSnapshots(previous.parts as unknown as SnapshotPart[], snapshot.parts)
    : null;
  const revision = previous ? previous.revision + 1 : 1;

  await db.cuttingRequestSnapshot.create({
    data: {
      requestId: request.id,
      projectKey: snapshot.projectKey,
      ownerKey,
      revision,
      previousRequestId: previous?.requestId ?? null,
      label: snapshot.label ?? null,
      parts: snapshot.parts as unknown as object,
      diff: diff ? (diff as unknown as object) : undefined,
    },
  });

  if (!previous || !diff) return { revision, previous: null, diffLines: [] };

  const diffLines = describeDiff(diff);
  const previousLabel = previous.request.number ?? "без номера";
  const label = request.number ?? "без номера";
  await db.cuttingRequestSnapshot.update({
    where: { requestId: previous.requestId },
    data: { supersededByRequestId: request.id },
  });
  await db.managerNote.createMany({
    data: [
      {
        entityType: "request",
        entityId: previous.requestId,
        requestId: previous.requestId,
        body: `⚠ Клиент прислал ревизию ${revision} этого проекта — заявка ${label}. Проверьте, какую резать.\n${diffLines.join("\n")}`,
        isVisibleToClient: false,
        authorName: "Сайт",
      },
      {
        entityType: "request",
        entityId: request.id,
        requestId: request.id,
        body: `Ревизия ${revision} проекта, прошлая — заявка ${previousLabel}.\n${diffLines.join("\n")}`,
        isVisibleToClient: false,
        authorName: "Сайт",
      },
    ],
  });
  return {
    revision,
    previous: { id: previous.requestId, number: previous.request.number },
    diffLines,
  };
}

export type RequestRevisionInfo = {
  revision: number;
  label: string | null;
  partCount: number;
  previous: { id: string; number: string | null } | null;
  next: { id: string; number: string | null } | null;
  diffLines: string[];
};

// Ревизия заявки для карточки в админке.
export async function getRequestRevisionInfo(
  requestId: string,
): Promise<RequestRevisionInfo | null> {
  if (!hasDatabaseUrl() || !(await getRequestRevisionsEnabled())) return null;
  try {
    const db = getDb();
    const snapshot = await db.cuttingRequestSnapshot.findUnique({
      where: { requestId },
    });
    if (!snapshot) return null;
    const linkedIds = [
      snapshot.previousRequestId,
      snapshot.supersededByRequestId,
    ].filter((id): id is string => Boolean(id));
    const linked = linkedIds.length
      ? await db.request.findMany({
          where: { id: { in: linkedIds } },
          select: { id: true, number: true },
        })
      : [];
    const find = (id: string | null) =>
      id
        ? (linked.find((item) => item.id === id) ?? { id, number: null })
        : null;
    return {
      revision: snapshot.revision,
      label: snapshot.label,
      partCount: (snapshot.parts as unknown as SnapshotPart[]).length,
      previous: find(snapshot.previousRequestId),
      next: find(snapshot.supersededByRequestId),
      diffLines: snapshot.diff
        ? describeDiff(snapshot.diff as unknown as SnapshotDiff)
        : [],
    };
  } catch (error) {
    console.error("[request-revision]", error);
    return null;
  }
}

// Какие заявки из списка заменены новой ревизией (для доски распила).
export async function getSupersededRequests(requestIds: string[]) {
  if (!requestIds.length || !hasDatabaseUrl()) return new Map<string, string>();
  if (!(await getRequestRevisionsEnabled())) return new Map<string, string>();
  try {
    const rows = await getDb().cuttingRequestSnapshot.findMany({
      where: {
        requestId: { in: requestIds },
        supersededByRequestId: { not: null },
      },
      select: { requestId: true, supersededByRequestId: true },
    });
    return new Map(
      rows.map((row) => [row.requestId, row.supersededByRequestId!]),
    );
  } catch {
    return new Map<string, string>();
  }
}
