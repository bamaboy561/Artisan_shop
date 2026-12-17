import "server-only";
import { manualGibLabProject } from "@/features/production/giblab-manual";

import {
  emptyGibLabProject,
  gibLabOrderFileName,
  gibLabOrderFolder,
  gibLabOrderPath,
  staleGibLabFileWarning,
  isGibLabProjectFile,
  normalizeGibLabOrderSettings,
  orderedBazisFiles,
  parseGibLabOrderSettings,
  type GibLabOrderSettings,
} from "@/features/production/giblab-orders";
import { CuttingStage, RequestStatus, RequestType } from "@/generated/prisma";
import { canManageProduction } from "@/lib/auth/roles";
import type { SessionPayload } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { readBazisGibLabSource } from "@/lib/bazis-b3d";
import {
  describeGibLabCheck,
  exportBazisToGibLabChecked,
} from "@/lib/server/bazis-giblab-export";
import {
  prepareMachineFolders,
  readSetting,
  writeSetting,
} from "@/lib/server/machine-folders";
import { logOperationEvent } from "@/lib/server/operation-events";
import { sendStaffNotice } from "@/lib/server/commercial-integrations";
import { absoluteUrl } from "@/lib/seo";
import { ADMIN_CREATED_REQUEST_MARKER } from "@/features/admin/request-origin";
import { readRequestFileBytes } from "@/lib/server/request-file-content";
import { getOrCreateBazisProjectCode } from "@/lib/server/bazis-project-code";

const settingsKey = "gibLabOrders";
// Файл лежит в папке цеха. «stale» — тоже лежит, но заявку заменила
// новая ревизия: оператора предупредили, файл удаляет он сам.
const inFolderStatuses = ["written", "exists", "stale"];
const maxAttempts = 5;

let tableReady = false;

async function createTable() {
  const db = getDb();
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ProductionGibLabOrder" (
      "requestId" TEXT NOT NULL,
      "root" TEXT,
      "folder" TEXT NOT NULL,
      "fileName" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'pending',
      "source" TEXT,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "error" TEXT,
      "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "writtenAt" TIMESTAMP(3),
      CONSTRAINT "ProductionGibLabOrder_pkey" PRIMARY KEY ("requestId")
    )
  `);
  await db.$executeRawUnsafe(
    `ALTER TABLE "ProductionGibLabOrder" ADD COLUMN IF NOT EXISTS "root" TEXT`,
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "ProductionGibLabOrder_queuedAt_idx" ON "ProductionGibLabOrder"("queuedAt")`,
  );
}

async function prepare() {
  if (!(await prepareMachineFolders())) return false;
  if (!tableReady) {
    await createTable().catch(() => createTable());
    tableReady = true;
  }
  return true;
}

export async function getGibLabOrderSettings(): Promise<GibLabOrderSettings> {
  if (!(await prepare())) return parseGibLabOrderSettings(null);
  const raw = await readSetting(settingsKey);
  const settings = parseGibLabOrderSettings(raw);
  // Первое включение: выгружаем только то, что пойдёт в работу с этого
  // момента, а не все старые заявки разом.
  if (settings.enabled && !settings.since) {
    const next = { ...settings, since: new Date().toISOString() };
    await writeSetting(settingsKey, JSON.stringify(next));
    return next;
  }
  return settings;
}

export async function saveGibLabOrderSettings(
  actor: SessionPayload,
  input: Record<string, unknown>,
) {
  if (!canManageProduction(actor.roleCode)) return "forbidden" as const;
  if (!(await prepare())) return "unavailable" as const;
  const previous = parseGibLabOrderSettings(await readSetting(settingsKey));
  const next = normalizeGibLabOrderSettings(input);
  if (next.dual && !/^\\\\[^\\]+\\[^\\]+/.test(next.root))
    return "network" as const;
  next.since =
    next.enabled && previous.enabled && previous.since
      ? previous.since
      : next.enabled
        ? new Date().toISOString()
        : null;
  await writeSetting(settingsKey, JSON.stringify(next));
  return "saved" as const;
}

export type RequestFileRef = {
  id?: string;
  fileName: string;
  fileUrl: string;
  createdAt: Date;
};

// Код сайта для QR «СБОРКА» на этикетках GibLab: один на заявку, на все
// её файлы Базиса. null — Базиса нет или базы нет.
export async function getRequestBazisCode(
  requestId: string,
  files: Array<{
    id?: string;
    fileName: string;
    createdAt?: Date | string | null;
  }>,
) {
  const ids = orderedBazisFiles(files)
    .map((file) => file.id)
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) return null;
  try {
    return await getOrCreateBazisProjectCode(
      requestId,
      ids[0],
      new Date(),
      ids,
    );
  } catch (error) {
    console.error("[bazis:project-code]", error);
    return null;
  }
}

// Что положить в файл. Первым идёт проект Базиса: в нём точная присадка
// и все материалы. Калькулятор сайта считает один материал за раз, а
// отверстия Базиса знает только числом, поэтому его проект берём, только
// когда Базиса в заявке нет. Все файлы Базиса заявки собираются в один
// проект GibLab, чтобы ни одна деталь не потерялась. Затем пустой проект.
export async function buildContent(
  name: string,
  files: RequestFileRef[],
  comment: string,
  lines: Parameters<typeof manualGibLabProject>[2] = [],
): Promise<{ bytes: Buffer; source: string }> {
  const sorted = [...files].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  // Номер файла считаем среди всех файлов Базиса, даже если какой-то не
  // прочитался: так «2-5» в GibLab и в QR указывает на один и тот же файл.
  const bazisFiles = orderedBazisFiles(files);
  const bazis: Array<{ name: string; bytes: Buffer; number: number }> = [];
  for (const [index, file] of bazisFiles.entries()) {
    const bytes = await readRequestFileBytes(file.fileUrl);
    if (!bytes) continue;
    try {
      readBazisGibLabSource(bytes);
      bazis.push({ name: file.fileName, bytes, number: index + 1 });
    } catch {
      // Не прочитался — остальные файлы всё равно уйдут.
    }
  }
  if (bazis.length > 0) {
    const { bytes, check } = exportBazisToGibLabChecked(
      bazis.map((item) => item.bytes),
      {
        projectName: name,
        fileNumbers: bazis.map((item) => item.number),
        fileCount: bazisFiles.length,
      },
    );
    return {
      bytes,
      source: `Базис ${bazis.map((item) => item.name).join(", ")}: ${describeGibLabCheck(check)}`,
    };
  }
  const project = sorted.find((f) => isGibLabProjectFile(f.fileName));
  if (project) {
    const bytes = await readRequestFileBytes(project.fileUrl);
    if (bytes) return { bytes, source: `файл ${project.fileName}` };
  }
  if (lines.length)
    return {
      bytes: Buffer.from(manualGibLabProject(name, comment, lines), "utf8"),
      source: "Материалы заявки · " + lines.length + " поз.",
    };
  return {
    bytes: Buffer.from(emptyGibLabProject(name, comment), "utf8"),
    source: "пустой проект",
  };
}

// Имена в base64: Windows PowerShell 5 без charset читает ответ как
// latin-1, и кириллица («Ноябрь», «Алишер») ломалась бы.
export type PendingGibLabOrder = {
  requestId: string;
  root64: string;
  folder64: string;
  fileName64: string;
  content: string;
};

const b64 = (value: string) => Buffer.from(value, "utf8").toString("base64");

export type WatchedGibLabOrder = {
  previewKey?: string;
  requestId: string;
  root64: string;
  folder64: string;
  fileName64: string;
};

// Проверяем путь к проекту. Один компьютер может не видеть файл другого.
export async function getWatchedGibLabOrders(): Promise<WatchedGibLabOrder[]> {
  const settings = await getGibLabOrderSettings();
  if (!settings.enabled) return [];
  const db = getDb();
  const rows = await db.productionGibLabOrder.findMany({
    where: {
      status: { in: inFolderStatuses },
      ...(settings.preview ? {} : { error: null }),
      writtenAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
    },
    select: {
      requestId: true,
      root: true,
      folder: true,
      fileName: true,
      queuedAt: true,
      status: true,
    },
  });
  if (!rows.length) return [];
  const open = await db.request.findMany({
    where: {
      id: { in: rows.map((r) => r.requestId) },
      status: { notIn: [RequestStatus.COMPLETED, RequestStatus.CANCELED] },
      OR: [{ cuttingStage: null }, { cuttingStage: CuttingStage.ACCEPTED }],
    },
    select: { id: true },
  });
  const openIds = new Set(open.map((r) => r.id));
  // Корень — тот, куда файл положили: смена папки в настройках не должна
  // выглядеть как «файл удалён».
  return rows
    .filter((r) => openIds.has(r.requestId))
    .slice(0, 500)
    .map((r) => ({
      requestId: r.requestId,
      previewKey:
        settings.preview &&
        r.status !== "stale" &&
        (r.root ?? settings.root).startsWith("\\\\")
          ? r.queuedAt.toISOString()
          : undefined,
      root64: b64(r.root ?? settings.root),
      folder64: b64(r.folder),
      fileName64: b64(r.fileName),
    }));
}

// Для программы цеха: какие заказы положить в папку GibLab.
export async function getPendingGibLabOrders(limit = 10) {
  const settings = await getGibLabOrderSettings();
  if (!settings.enabled || !settings.since) return [];
  const db = getDb();
  const since = new Date(settings.since);
  // Файлы заявки (проект калькулятора, Базис) сохраняются уже после самой
  // заявки: ждём 2 минуты, чтобы не выгрузить пустой проект вместо них.
  // Не ждём, если файлы уже на месте (их пишут разом в конце сохранения)
  // У менеджера сначала создаётся заявка, затем сохраняются файлы и строки.
  const now = Date.now();
  const ready = new Date(now - 2 * 60_000);
  const filesSettled = new Date(now - 15_000);
  const isReady = {
    OR: [
      { createdAt: { lte: ready } },
      {
        message: { startsWith: ADMIN_CREATED_REQUEST_MARKER },
        materialLines: { some: {} },
        createdAt: { lte: filesSettled },
      },
      { createdAt: { lte: filesSettled }, files: { some: {} } },
    ],
  };
  const done = await db.productionGibLabOrder.findMany({
    where: {
      OR: [
        { status: { in: [...inFolderStatuses, "superseded", "deleted"] } },
        { attempts: { gte: maxAttempts } },
        ...(settings.dual ? [{ root: { not: settings.root } }] : []),
      ],
    },
    select: { requestId: true },
  });
  const requests = await db.request.findMany({
    where: {
      type: RequestType.CUTTING_SERVICE,
      id: { notIn: done.map((d) => d.requestId) },
      // В цех — только актуальная ревизия: заменённую заявку не кладём.
      NOT: { snapshot: { is: { supersededByRequestId: { not: null } } } },
      ...(settings.trigger === "new"
        ? {
            status: {
              notIn: [RequestStatus.COMPLETED, RequestStatus.CANCELED],
            },
            createdAt: { gte: since },
            ...isReady,
          }
        : {
            status: RequestStatus.IN_PROGRESS,
            updatedAt: { gte: since },
            ...isReady,
          }),
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: {
      id: true,
      number: true,
      contactName: true,
      contactPhone: true,
      material: true,
      subject: true,
      materialLines: { orderBy: { sortOrder: "asc" } },
      files: {
        select: { id: true, fileName: true, fileUrl: true, createdAt: true },
      },
    },
  });
  const result: PendingGibLabOrder[] = [];
  for (const request of requests) {
    const existing = await db.productionGibLabOrder.findUnique({
      where: { requestId: request.id },
    });
    // Папка и имя фиксируются при первой выдаче, чтобы повтор после сбоя
    // не создал второй файл в другой папке дня.
    const folder = existing?.folder ?? gibLabOrderFolder(new Date());
    // Код и список файлов обновляем и при повторе: клиент мог добавить
    // файл Базиса, а проект ниже собирается по всем текущим файлам.
    const bazisCode = await getRequestBazisCode(request.id, request.files);
    if (!bazisCode && orderedBazisFiles(request.files).length) continue;
    const fileName =
      (bazisCode &&
      !existing?.fileName.endsWith(" " + bazisCode.code + ".project")
        ? null
        : existing?.fileName) ??
      gibLabOrderFileName({
        number: request.number,
        id: request.id,
        contactName: request.contactName,
        contactPhone: request.contactPhone,
        code: bazisCode?.code,
      });
    const { bytes, source } = await buildContent(
      fileName.replace(/\.project$/i, ""),
      request.files,
      `artisan.shop.kg ${request.number ?? ""}: ${request.material || request.subject}`,
      request.materialLines,
    );
    if (existing && !["pending", "failed"].includes(existing.status)) continue;
    if (existing && existing.fileName !== fileName) {
      const changed = await db.productionGibLabOrder.updateMany({
        where: {
          requestId: request.id,
          queuedAt: existing.queuedAt,
          status: existing.status,
        },
        data: { fileName, source, attempts: 0, queuedAt: new Date() },
      });
      if (!changed.count) continue;
    }
    if (!existing) {
      const inserted = await db.productionGibLabOrder.createMany({
        skipDuplicates: true,
        data: {
          requestId: request.id,
          root: settings.root,
          folder,
          fileName,
          source,
        },
      });
      if (!inserted.count) continue;
    }
    result.push({
      requestId: request.id,
      root64: b64(existing?.root ?? settings.root),
      folder64: b64(folder),
      fileName64: b64(fileName),
      content: bytes.toString("base64"),
    });
  }
  return result;
}

export type GibLabOrderAck = {
  fileName64?: string;
  requestId: string;
  status: "written" | "exists" | "failed" | "missing";
  error?: string | null;
};

export function parseGibLabOrderAcks(body: unknown): GibLabOrderAck[] {
  const list = Array.isArray(body)
    ? body
    : body && typeof body === "object"
      ? (((body as Record<string, unknown>).results ?? [body]) as unknown[])
      : [];
  const items = Array.isArray(list) ? list : [list];
  return items
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object"),
    )
    .map(
      (item): GibLabOrderAck => ({
        ...(typeof item.fileName64 === "string"
          ? { fileName64: item.fileName64 }
          : {}),
        requestId: String(item.requestId ?? "").slice(0, 64),
        status:
          item.status === "written" ||
          item.status === "exists" ||
          item.status === "missing"
            ? item.status
            : "failed",
        error: typeof item.error === "string" ? item.error.slice(0, 300) : null,
      }),
    )
    .filter((item) => item.requestId)
    .slice(0, 50);
}

export async function ackGibLabOrders(acks: GibLabOrderAck[]) {
  const db = getDb();
  const settings = parseGibLabOrderSettings(await readSetting(settingsKey));
  for (const ack of acks) {
    // Состояние меняем только если оно не изменилось с чтения: ревизия
    // могла прийти одновременно с ответом программы. Тогда читаем заново.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const row = await db.productionGibLabOrder.findUnique({
        where: { requestId: ack.requestId },
      });
      if (!row || (ack.fileName64 && ack.fileName64 !== b64(row.fileName)))
        break;
      if (ack.status === "missing") {
        // Сохраняем факт передачи и защиту от повторной выдачи старой ревизии.
        if (!inFolderStatuses.includes(row.status) || row.error !== null) break;
        const marked = await db.productionGibLabOrder.updateMany({
          where: {
            requestId: row.requestId,
            queuedAt: row.queuedAt,
            status: row.status,
            error: null,
          },
          data: {
            error:
              "Программа цеха не нашла файл. Проверьте путь и доступ с обоих компьютеров. Статус заявки сохранён.",
          },
        });
        if (marked.count)
          await logOperationEvent({
            entityType: "request",
            entityId: row.requestId,
            eventType: "system",
            title: "Файл GibLab не найден по прежнему пути",
            description: gibLabOrderPath(
              row.root ?? settings.root,
              row.folder,
              row.fileName,
            ),
            isVisibleToClient: false,
            actorName: "Программа цеха",
          });
        break;
      }
      if (inFolderStatuses.includes(row.status) || row.status === "deleted")
        break;
      const ok = ack.status !== "failed";
      // Программа успела положить файл, пока пришла новая ревизия: файл
      // не трогаем, предупреждаем оператора.
      if (row.status === "superseded") {
        if (!ok) break;
        const moved = await db.productionGibLabOrder.updateMany({
          where: { requestId: ack.requestId, status: "superseded" },
          data: {
            status: "stale",
            attempts: { increment: 1 },
            writtenAt: new Date(),
          },
        });
        if (!moved.count) continue;
        const next = await db.cuttingRequestSnapshot.findUnique({
          where: { requestId: ack.requestId },
          select: { supersededByRequestId: true },
        });
        await warnStaleGibLabFile(
          { ...row, root: row.root ?? settings.root },
          next?.supersededByRequestId ?? null,
        );
        break;
      }
      const moved = await db.productionGibLabOrder.updateMany({
        where: {
          requestId: ack.requestId,
          status: row.status,
          queuedAt: row.queuedAt,
        },
        data: {
          status: ack.status,
          attempts: { increment: settings.dual && !ok ? 0 : 1 },
          error: ok ? null : ack.error || "Не удалось записать файл",
          writtenAt: ok ? new Date() : null,
        },
      });
      if (!moved.count) continue;
      if (ok)
        await logOperationEvent({
          entityType: "request",
          entityId: ack.requestId,
          eventType: "system",
          title:
            ack.status === "written"
              ? "Заказ передан в GibLab"
              : "Файл заказа в GibLab уже был",
          description: gibLabOrderPath(
            row.root ?? settings.root,
            row.folder,
            row.fileName,
          ),
          actorName: "Программа цеха",
        });
      break;
    }
  }
}

// Пришла новая ревизия заявки. Файл старой ещё не положен — больше не
// кладём. Уже лежит в папке цеха — не удаляем (оператор мог начать
// работу), а предупреждаем: в Telegram «Распил» и в истории заявки.
// Переходы условные: программа может ответить в ту же секунду.
export async function handleGibLabRevision(
  oldRequestId: string,
  newRequestId: string,
) {
  if (!(await prepare())) return null;
  const db = getDb();
  const notSent = await db.productionGibLabOrder.updateMany({
    where: { requestId: oldRequestId, status: { in: ["pending", "failed"] } },
    data: { status: "superseded" },
  });
  if (notSent.count) return "superseded" as const;
  const row = await db.productionGibLabOrder.findUnique({
    where: { requestId: oldRequestId },
  });
  if (!row || (row.status !== "written" && row.status !== "exists"))
    return null;
  const moved = await db.productionGibLabOrder.updateMany({
    where: { requestId: oldRequestId, status: { in: ["written", "exists"] } },
    data: { status: "stale" },
  });
  if (!moved.count) return null;
  const settings = parseGibLabOrderSettings(await readSetting(settingsKey));
  await warnStaleGibLabFile(
    { ...row, root: row.root ?? settings.root },
    newRequestId,
  );
  return "stale" as const;
}

async function warnStaleGibLabFile(
  row: { requestId: string; root: string; folder: string; fileName: string },
  newRequestId: string | null,
) {
  const db = getDb();
  const ids = [row.requestId, newRequestId].filter((id): id is string =>
    Boolean(id),
  );
  const requests = await db.request.findMany({
    where: { id: { in: ids } },
    select: { id: true, number: true, contactName: true },
  });
  const oldRequest = requests.find((r) => r.id === row.requestId);
  const newRequest = newRequestId
    ? requests.find((r) => r.id === newRequestId)
    : undefined;
  const { title, lines } = staleGibLabFileWarning({
    oldNumber: oldRequest?.number ?? null,
    newNumber: newRequest?.number ?? null,
    contactName: oldRequest?.contactName ?? null,
    path: gibLabOrderPath(row.root, row.folder, row.fileName),
  });
  await logOperationEvent({
    entityType: "request",
    entityId: row.requestId,
    eventType: "system",
    title,
    description: lines.join("\n"),
    actorName: "Сайт",
  });
  await sendStaffNotice({
    title: `Artisan · ${title}`,
    threadKey: "cutting",
    lines,
    actions: [
      {
        label: "Старая заявка",
        url: absoluteUrl(`/admin/requests/${row.requestId}`),
      },
      ...(newRequestId
        ? [
            {
              label: "Новая ревизия",
              url: absoluteUrl(`/admin/requests/${newRequestId}`),
            },
          ]
        : []),
    ],
  }).catch(() => undefined);
}

// Старое правило оставляло точную запись в журнале. Отдельно проверяем,
// что заявка всё ещё отменена, чтобы не показывать восстановленные.
export async function getGibLabCancellationsForReview() {
  const db = getDb();
  const events = await db.operationEvent.findMany({
    where: {
      entityType: "request",
      eventType: "status",
      actorName: "Программа цеха",
      title: "Заявка отменена: файл удалён в GibLab",
      toStatus: RequestStatus.CANCELED,
      createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
    },
    orderBy: { createdAt: "desc" },
    select: { entityId: true, createdAt: true, fromStatus: true },
  });
  if (!events.length) return [];
  const requests = await db.request.findMany({
    where: {
      id: { in: events.map((e) => e.entityId) },
      type: RequestType.CUTTING_SERVICE,
      status: RequestStatus.CANCELED,
    },
    select: { id: true, number: true },
  });
  const remaining = new Map(requests.map((r) => [r.id, r]));
  return events.flatMap((event) => {
    const request = remaining.get(event.entityId);
    if (!request) return [];
    remaining.delete(event.entityId);
    return [{ ...request, ...event }];
  });
}

export async function getRecentGibLabOrders() {
  if (!(await prepare())) return [];
  return getDb().productionGibLabOrder.findMany({
    orderBy: { queuedAt: "desc" },
    take: 30,
  });
}

export async function getGibLabOrderForRequest(requestId: string) {
  if (!(await prepare())) return null;
  return getDb().productionGibLabOrder.findUnique({ where: { requestId } });
}

// «Положить ещё раз»: например, оператор удалил файл.
export async function resendGibLabOrder(
  actor: SessionPayload,
  requestId: string,
) {
  if (!canManageProduction(actor.roleCode)) return "forbidden" as const;
  if (!(await prepare())) return "unavailable" as const;
  // Заменённую ревизию не кладём и вручную: в цех — только актуальная.
  const replaced = await getDb().cuttingRequestSnapshot.findFirst({
    where: { requestId, supersededByRequestId: { not: null } },
    select: { requestId: true },
  });
  if (replaced) return "superseded" as const;
  await getDb().productionGibLabOrder.deleteMany({ where: { requestId } });
  return "saved" as const;
}
