import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  CuttingStage,
  type Prisma,
  MessengerType,
  RequestFileKind,
  RequestStatus,
  RequestType,
} from "@/generated/prisma";
import { REQUEST_MODEL_EXTENSIONS } from "@/features/bazis/model-file";
import { getDemoAdminSession } from "@/lib/auth/demo-access";
import { getDb, hasDatabaseUrl, isDemoModeEnabled } from "@/lib/db";
import type { AdminRequestItem } from "@/features/admin/operations-filters";
import {
  buildCuttingQuote,
  hasCuttingExtras,
  hasMachiningExtras,
  mergeMaterialWork,
  parseCuttingExtras,
  type CuttingExtras,
} from "@/features/cutting/quote";
import {
  readCuttingExtras,
  readCuttingQuotePrice,
  saveCuttingExtras,
  readCurrentQuotePriceFor,
  saveCuttingPriceSnapshot,
} from "@/lib/server/cutting-pricing";
import { bazisExtrasFromUploads } from "@/lib/server/cutting-bazis-extras";
import {
  isFileStorageConfigured,
  putStoredFile,
} from "@/lib/server/file-storage";

type DemoRequestRecord = Omit<
  AdminRequestItem,
  "createdAt" | "updatedAt" | "cuttingStageUpdatedAt"
> & {
  createdAt: string;
  updatedAt: string;
  cuttingStageUpdatedAt?: string | null;
  addressText?: string | null;
  userId?: string | null;
  quotedTotal?: number | null;
  productionComment?: string | null;
  files?: RequestFileRecord[];
  managerNotes?: ManagerNoteRecord[];
};

export type RequestFileRecord = {
  id: string;
  kind?: RequestFileKind;
  isVisibleToClient?: boolean;
  uploadedByUserId?: string | null;
  uploadedByName?: string | null;
  note?: string | null;
  fileName: string;
  fileUrl: string;
  mimeType?: string | null;
  size?: number | null;
  createdAt: string;
};

export type ManagerNoteRecord = {
  id: string;
  body: string;
  isVisibleToClient: boolean;
  authorId?: string | null;
  authorName?: string | null;
  createdAt: string;
};

export type RequestDetailItem = AdminRequestItem & {
  userId?: string | null;
  addressText?: string | null;
  quotedTotal?: number | null;
  productionComment?: string | null;
  files: RequestFileRecord[];
  managerNotes?: ManagerNoteRecord[];
  linkedOrders?: Array<{
    id: string;
    number: string | null;
    status?: string;
  }>;
};

export type CuttingRequestSubmission = {
  subject: string;
  message: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  messengerType?: string | null;
  messengerHandle?: string | null;
  material: string;
  cuttingSheetCount?: number | null;
  cuttingEdgeMeters?: number | null;
  edgeOption?: string | null;
  estimatedBudget: number | null;
  deliveryNeeded?: boolean;
  addressText?: string | null;
  userId?: string | null;
  uploadedFiles?: File[];
  // Присадка и фрезеровка из калькулятора: входят в «Итог» заявки.
  cuttingExtras?: CuttingExtras | null;
  // Ключ одной отправки из браузера (повтор не создаёт вторую заявку).
  clientKey?: string | null;
};

export type CreateCuttingRequestOptions = {
  skipDuplicateCheck?: boolean;
  status?: RequestStatus;
  cuttingStage?: CuttingStage | null;
  managerId?: string | null;
  filesVisibleToClient?: boolean;
  uploadedByUserId?: string | null;
  uploadedByName?: string | null;
};

export type ContactRequestSubmission = {
  subject: string;
  message: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  userId?: string | null;
};

type CreatedCuttingRequestResult = {
  id: string;
  number: string | null;
  duplicate?: boolean;
};

const runtimeDirectory = path.join(process.cwd(), ".artisan-runtime");
const demoRequestsPath = path.join(runtimeDirectory, "requests.json");
const requestUploadsDirectory = path.join(
  process.cwd(),
  "public",
  "uploads",
  "requests",
);

async function ensureRuntimeDirectory() {
  await mkdir(runtimeDirectory, { recursive: true });
}

async function ensureRequestUploadsDirectory(
  requestId: string,
  directorySlug?: string,
) {
  const targetDirectory = directorySlug
    ? path.join(requestUploadsDirectory, requestId, directorySlug)
    : path.join(requestUploadsDirectory, requestId);

  await mkdir(targetDirectory, { recursive: true });
  return targetDirectory;
}

function sanitizeFileName(fileName: string) {
  return fileName
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

export function isAllowedRequestFile(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  return new Set([
    ".pdf",
    ".xls",
    ".xlsx",
    ".csv",
    ".txt",
    ".doc",
    ".docx",
    ".zip",
    ".rar",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".heic",
    ".dwg",
    ".dxf",
    ".project",
    ".b3d",
    ".bpr",
    ".sto",
    ".xml",
    // 3D-модели из SketchUp и PRO100: открываются на макете, как Базис.
    ...REQUEST_MODEL_EXTENSIONS,
  ]).has(extension);
}

export async function persistRequestFiles(
  requestId: string,
  files: File[],
  options: {
    directorySlug?: string;
    kind?: RequestFileKind;
    isVisibleToClient?: boolean;
    uploadedByUserId?: string | null;
    uploadedByName?: string | null;
    note?: string | null;
  } = {},
) {
  if (files.length === 0) {
    return [] as RequestFileRecord[];
  }

  // На Vercel файловая система только для чтения, поэтому файлы заявок
  // кладём в хранилище файлов (своя папка на сервере или Vercel Blob), если
  // оно подключено, а при локальной разработке пишем в public.
  const useBlobStorage = isFileStorageConfigured();
  const directory = useBlobStorage
    ? null
    : await ensureRequestUploadsDirectory(requestId, options.directorySlug);
  const savedFiles: RequestFileRecord[] = [];

  for (const file of files) {
    const sanitizedBaseName = sanitizeFileName(file.name || "attachment");
    const safeName = sanitizedBaseName || `file-${Date.now()}`;
    const storedFileName = `${Date.now()}-${safeName}`;
    const relativePath = options.directorySlug
      ? `${requestId}/${options.directorySlug}/${storedFileName}`
      : `${requestId}/${storedFileName}`;
    let fileUrl = `/uploads/requests/${relativePath}`;

    if (directory) {
      const bytes = Buffer.from(await file.arrayBuffer());
      await writeFile(path.join(directory, storedFileName), bytes);
    } else {
      const stored = await putStoredFile(`requests/${relativePath}`, file, {
        addRandomSuffix: true,
        contentType: file.type || undefined,
      });
      fileUrl = stored.url;
    }

    savedFiles.push({
      id: `file-${Date.now()}-${savedFiles.length + 1}`,
      kind: options.kind ?? RequestFileKind.CLIENT_UPLOAD,
      isVisibleToClient: options.isVisibleToClient ?? false,
      uploadedByUserId: options.uploadedByUserId ?? null,
      uploadedByName: options.uploadedByName ?? null,
      note: options.note ?? null,
      fileName: file.name,
      fileUrl,
      mimeType: file.type || null,
      size: file.size,
      createdAt: new Date().toISOString(),
    });
  }

  return savedFiles;
}

function createDemoRequestRecord(
  record: Partial<DemoRequestRecord> & {
    id: string;
    number: string;
    subject: string;
    contactName: string;
    contactPhone: string;
  },
): DemoRequestRecord {
  const timestamp = new Date().toISOString();

  return {
    id: record.id,
    number: record.number,
    type: record.type ?? RequestType.CUTTING_SERVICE,
    status: record.status ?? RequestStatus.NEW,
    subject: record.subject,
    message: record.message ?? null,
    material: record.material ?? null,
    cuttingSheetCount: record.cuttingSheetCount ?? null,
    cuttingEdgeMeters: record.cuttingEdgeMeters ?? null,
    edgeOption: record.edgeOption ?? null,
    estimatedBudget: record.estimatedBudget ?? null,
    cuttingStage: record.cuttingStage ?? null,
    cuttingPickupCell: record.cuttingPickupCell ?? null,
    cuttingStageUpdatedAt: record.cuttingStageUpdatedAt ?? null,
    contactName: record.contactName,
    contactPhone: record.contactPhone,
    contactEmail: record.contactEmail ?? null,
    messengerType: record.messengerType ?? null,
    messengerHandle: record.messengerHandle ?? null,
    createdAt: record.createdAt ?? timestamp,
    updatedAt: record.updatedAt ?? timestamp,
    managerId: record.managerId ?? null,
    userId: record.userId ?? null,
    deliveryNeeded: record.deliveryNeeded ?? false,
    addressText: record.addressText ?? null,
    product: record.product ?? null,
    manager: record.manager ?? null,
    files: record.files ?? [],
    managerNotes: [],
    quotedTotal: null,
    productionComment: null,
    _count: {
      files: record.files?.length ?? record._count?.files ?? 0,
    },
  };
}

const initialDemoRequests: DemoRequestRecord[] = [];

async function readDemoRequests() {
  await ensureRuntimeDirectory();

  try {
    const content = await readFile(demoRequestsPath, "utf8");
    const parsed = JSON.parse(content) as DemoRequestRecord[];

    return parsed.map((request) =>
      createDemoRequestRecord({
        ...request,
        number: request.number ?? buildNextRequestNumber([]),
        _count: {
          files: request.files?.length ?? request._count?.files ?? 0,
        },
      }),
    );
  } catch {
    await writeDemoRequests(initialDemoRequests);
    return initialDemoRequests;
  }
}

async function writeDemoRequests(requests: DemoRequestRecord[]) {
  await ensureRuntimeDirectory();
  await writeFile(demoRequestsPath, JSON.stringify(requests, null, 2), "utf8");
}

export async function deleteDemoRequestInboxItem(id: string) {
  if (hasDatabaseUrl() || !isDemoModeEnabled()) {
    return false;
  }

  const requests = await readDemoRequests();
  const remainingRequests = requests.filter((request) => request.id !== id);

  if (remainingRequests.length === requests.length) {
    return false;
  }

  await writeDemoRequests(remainingRequests);
  return true;
}

function toAdminRequestItem(record: DemoRequestRecord): AdminRequestItem {
  return {
    ...record,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
    cuttingStageUpdatedAt: record.cuttingStageUpdatedAt
      ? new Date(record.cuttingStageUpdatedAt)
      : null,
  };
}

function toRequestDetailItem(record: DemoRequestRecord): RequestDetailItem {
  return {
    ...toAdminRequestItem(record),
    userId: record.userId ?? null,
    addressText: record.addressText ?? null,
    quotedTotal: record.quotedTotal ?? null,
    productionComment: record.productionComment ?? null,
    files: record.files ?? [],
    managerNotes: record.managerNotes ?? [],
    linkedOrders: [],
  };
}

function buildNextRequestNumber(existingNumbers: string[]) {
  const maxValue = existingNumbers.reduce((currentMax, value) => {
    const match = value.match(/^R-(\d+)$/);

    if (!match) {
      return currentMax;
    }

    const parsed = Number.parseInt(match[1], 10);
    return Number.isNaN(parsed) ? currentMax : Math.max(currentMax, parsed);
  }, 2000);

  return `R-${String(maxValue + 1).padStart(4, "0")}`;
}

function resolveMessengerType(value?: string | null) {
  if (
    value === MessengerType.PHONE ||
    value === MessengerType.WHATSAPP ||
    value === MessengerType.TELEGRAM ||
    value === MessengerType.EMAIL
  ) {
    return value;
  }

  return null;
}

function resolveDemoManager(managerId?: string | null) {
  if (!managerId) {
    return null;
  }

  const demoAdmin = getDemoAdminSession();

  return managerId === demoAdmin.userId
    ? {
        id: demoAdmin.userId,
        firstName: demoAdmin.firstName ?? null,
        lastName: demoAdmin.lastName ?? null,
        email: demoAdmin.email,
      }
    : null;
}

function isSameCuttingRequest(
  request: {
    type?: RequestType;
    contactPhone: string;
    subject: string;
    material?: string | null;
    message?: string | null;
    contactEmail?: string | null;
  },
  input: CuttingRequestSubmission,
) {
  return (
    (request.type ?? RequestType.CUTTING_SERVICE) ===
      RequestType.CUTTING_SERVICE &&
    request.contactPhone.trim() === input.contactPhone.trim() &&
    request.subject.trim() === input.subject.trim() &&
    (request.material ?? "").trim() === input.material.trim() &&
    (request.message ?? "").trim() === input.message.trim() &&
    (request.contactEmail ?? "").trim() === (input.contactEmail ?? "").trim()
  );
}

function isSameContactRequest(
  request: {
    type?: RequestType;
    contactPhone: string;
    subject: string;
    message?: string | null;
    contactEmail?: string | null;
  },
  input: ContactRequestSubmission,
) {
  return (
    (request.type ?? RequestType.CONSULTATION) === RequestType.CONSULTATION &&
    request.contactPhone.trim() === input.contactPhone.trim() &&
    request.subject.trim() === input.subject.trim() &&
    (request.message ?? "").trim() === input.message.trim() &&
    (request.contactEmail ?? "").trim() === (input.contactEmail ?? "").trim()
  );
}

// Ключ отправки приходит из браузера: только короткий набор безопасных знаков.
export function normalizeClientKey(value: unknown) {
  if (typeof value !== "string") return null;
  const key = value.trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(key) ? key : null;
}

export async function findRequestByClientKey(clientKey: string) {
  if (!hasDatabaseUrl()) return null;
  return getDb().request.findUnique({
    where: { clientKey },
    select: { id: true, number: true },
  });
}

// Prisma P2002: нарушение уникальности (номер или ключ отправки).
export function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function nextRequestNumber() {
  const existingNumbers = await getDb().request.findMany({
    select: { number: true },
    where: { number: { startsWith: "R-" } },
  });
  return buildNextRequestNumber(
    existingNumbers.flatMap((item) => (item.number ? [item.number] : [])),
  );
}

function isRecentRequest(value: Date | string, maxAgeMs: number) {
  const createdAt = value instanceof Date ? value : new Date(value);
  return Date.now() - createdAt.getTime() <= maxAgeMs;
}

export async function getRequestInbox() {
  if (hasDatabaseUrl()) {
    return getDb().request.findMany({
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            companyName: true,
            email: true,
          },
        },
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
          },
        },
        _count: {
          select: {
            files: true,
          },
        },
      },
    });
  }

  if (!isDemoModeEnabled()) {
    return [];
  }

  const requests = await readDemoRequests();
  return requests
    .map(toAdminRequestItem)
    .sort(
      (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
    );
}

export async function getRequestInboxItemById(id: string) {
  if (hasDatabaseUrl()) {
    return getDb().request.findUnique({
      where: { id },
      include: {
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
          },
        },
        linkedOrders: {
          select: {
            id: true,
            number: true,
            status: true,
          },
        },
        _count: {
          select: {
            files: true,
          },
        },
      },
    });
  }

  if (!isDemoModeEnabled()) {
    return null;
  }

  const requests = await readDemoRequests();
  const request = requests.find((item) => item.id === id);

  return request ? toAdminRequestItem(request) : null;
}

export async function getRequestDetailById(
  id: string,
): Promise<RequestDetailItem | null> {
  if (hasDatabaseUrl()) {
    const request = await getDb().request.findUnique({
      where: { id },
      include: {
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
          },
        },
        files: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            kind: true,
            isVisibleToClient: true,
            uploadedByUserId: true,
            uploadedByName: true,
            note: true,
            fileName: true,
            fileUrl: true,
            mimeType: true,
            size: true,
            createdAt: true,
          },
        },
        linkedOrders: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            number: true,
            status: true,
          },
        },
        managerNotes: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            body: true,
            isVisibleToClient: true,
            authorId: true,
            authorName: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            files: true,
          },
        },
      },
    });

    if (!request) {
      return null;
    }

    return {
      ...request,
      addressText: request.addressText ?? null,
      userId: request.userId ?? null,
      quotedTotal: request.quotedTotal ?? null,
      productionComment: request.productionComment ?? null,
      files: request.files.map((file) => ({
        ...file,
        createdAt: file.createdAt.toISOString(),
      })),
      managerNotes: request.managerNotes.map((note) => ({
        ...note,
        createdAt: note.createdAt.toISOString(),
      })),
      linkedOrders: request.linkedOrders,
    };
  }

  if (!isDemoModeEnabled()) {
    return null;
  }

  const requests = await readDemoRequests();
  const request = requests.find((item) => item.id === id);

  return request ? toRequestDetailItem(request) : null;
}

export async function createCuttingRequest(
  input: CuttingRequestSubmission,
  options: CreateCuttingRequestOptions = {},
): Promise<CreatedCuttingRequestResult> {
  const uploadedFiles = (input.uploadedFiles ?? []).filter(
    (file) =>
      file &&
      typeof file.name === "string" &&
      file.size > 0 &&
      isAllowedRequestFile(file.name),
  );
  const duplicateWindowMs = 10 * 60 * 1000;

  if (hasDatabaseUrl()) {
    const db = getDb();
    const clientKey = normalizeClientKey(input.clientKey);
    const sameSubmission = clientKey
      ? await findRequestByClientKey(clientKey)
      : null;
    if (sameSubmission) {
      return { ...sameSubmission, duplicate: true };
    }

    const duplicateRequest = options.skipDuplicateCheck
      ? null
      : await db.request.findFirst({
          where: {
            type: RequestType.CUTTING_SERVICE,
            contactPhone: input.contactPhone.trim(),
            subject: input.subject.trim(),
            material: input.material.trim(),
            message: input.message.trim(),
            contactEmail: input.contactEmail ?? null,
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            number: true,
            createdAt: true,
          },
        });

    if (
      duplicateRequest &&
      isRecentRequest(duplicateRequest.createdAt, duplicateWindowMs)
    ) {
      return {
        id: duplicateRequest.id,
        number: duplicateRequest.number,
        duplicate: true,
      };
    }

    // Присадка: из калькулятора, иначе из приложенного проекта Базиса.
    const submittedExtras = parseCuttingExtras(input.cuttingExtras);
    // ХДФ, HPL и столешница из формы не отменяют присадку из проекта.
    const extras = hasMachiningExtras(submittedExtras)
      ? submittedExtras
      : mergeMaterialWork(
          await bazisExtrasFromUploads(uploadedFiles).catch((error) => {
            console.error("[cutting:bazis-extras]", error);
            return null;
          }),
          submittedExtras,
        );

    // Две отправки одновременно могли взять один номер: тогда берём
    // следующий, а тот же ключ отправки возвращает уже созданную заявку.
    let createdRequest: { id: string; number: string | null } | null = null;
    for (let attempt = 0; attempt < 4 && !createdRequest; attempt += 1) {
      const number = await nextRequestNumber();
      try {
        createdRequest = await db.$transaction(async (tx) => {
          const price = await readCurrentQuotePriceFor(tx, input);
          const created = await tx.request.create({
            data: {
              number,
              clientKey,
              type: RequestType.CUTTING_SERVICE,
              status: options.status ?? RequestStatus.NEW,
              subject: input.subject,
              message: input.message,
              userId: input.userId ?? null,
              managerId: options.managerId ?? null,
              contactName: input.contactName,
              contactPhone: input.contactPhone,
              contactEmail: input.contactEmail ?? null,
              messengerType: resolveMessengerType(input.messengerType),
              messengerHandle: input.messengerHandle ?? null,
              material: input.material,
              cuttingSheetCount: input.cuttingSheetCount ?? null,
              cuttingEdgeMeters: input.cuttingEdgeMeters ?? null,
              edgeOption: input.edgeOption ?? null,
              deliveryNeeded: input.deliveryNeeded ?? false,
              addressText: input.addressText ?? null,
              estimatedBudget: input.estimatedBudget,
              quotedTotal: price
                ? (buildCuttingQuote(price, input, extras)?.total ?? null)
                : null,
              cuttingStage: options.cuttingStage ?? null,
              cuttingStageUpdatedAt: options.cuttingStage ? new Date() : null,
            },
            select: {
              id: true,
              number: true,
            },
          });
          if (price) await saveCuttingPriceSnapshot(tx, created.id, price);
          if (extras && hasCuttingExtras(extras))
            await saveCuttingExtras(tx, created.id, extras);
          return created;
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Поле в ошибке драйвер называет не всегда: проверяем ключ сами.
        if (clientKey) {
          const existing = await findRequestByClientKey(clientKey);
          if (existing) return { ...existing, duplicate: true };
        }
        if (attempt === 3) throw error;
      }
    }
    if (!createdRequest) {
      throw new Error("Не удалось выдать номер заявки.");
    }

    if (uploadedFiles.length > 0) {
      const storedFiles = await persistRequestFiles(
        createdRequest.id,
        uploadedFiles,
        {
          kind: RequestFileKind.CLIENT_UPLOAD,
          isVisibleToClient:
            options.filesVisibleToClient ?? Boolean(input.userId),
          uploadedByUserId: options.uploadedByUserId ?? input.userId ?? null,
          uploadedByName: options.uploadedByName ?? input.contactName,
        },
      );

      if (storedFiles.length > 0) {
        await db.requestFile.createMany({
          data: storedFiles.map((file) => ({
            requestId: createdRequest.id,
            kind: file.kind ?? RequestFileKind.CLIENT_UPLOAD,
            isVisibleToClient: file.isVisibleToClient ?? false,
            uploadedByUserId: file.uploadedByUserId ?? null,
            uploadedByName: file.uploadedByName ?? null,
            note: file.note ?? null,
            fileName: file.fileName,
            fileUrl: file.fileUrl,
            mimeType: file.mimeType ?? null,
            size: file.size ?? null,
          })),
        });
      }
    }

    return createdRequest;
  }

  const requests = await readDemoRequests();
  const duplicateRequest = options.skipDuplicateCheck
    ? null
    : requests.find(
        (request) =>
          isSameCuttingRequest(request, input) &&
          isRecentRequest(request.createdAt, duplicateWindowMs),
      );

  if (duplicateRequest) {
    return {
      id: duplicateRequest.id,
      number: duplicateRequest.number,
      duplicate: true,
    };
  }

  const now = new Date().toISOString();
  const number = buildNextRequestNumber(
    requests.flatMap((item) => (item.number ? [item.number] : [])),
  );

  const created = createDemoRequestRecord({
    id: `demo-${Date.now()}`,
    number,
    subject: input.subject,
    message: input.message,
    material: input.material,
    cuttingSheetCount: input.cuttingSheetCount ?? null,
    cuttingEdgeMeters: input.cuttingEdgeMeters ?? null,
    edgeOption: input.edgeOption ?? null,
    estimatedBudget: input.estimatedBudget,
    contactName: input.contactName,
    contactPhone: input.contactPhone,
    contactEmail: input.contactEmail ?? null,
    messengerType: resolveMessengerType(input.messengerType),
    messengerHandle: input.messengerHandle ?? null,
    deliveryNeeded: input.deliveryNeeded ?? false,
    addressText: input.addressText ?? null,
    userId: input.userId ?? null,
    managerId: options.managerId ?? null,
    status: options.status ?? RequestStatus.NEW,
    cuttingStage: options.cuttingStage ?? null,
    cuttingStageUpdatedAt: options.cuttingStage ? now : null,
    createdAt: now,
    updatedAt: now,
  });

  if (uploadedFiles.length > 0) {
    created.files = await persistRequestFiles(created.id, uploadedFiles, {
      kind: RequestFileKind.CLIENT_UPLOAD,
      isVisibleToClient: options.filesVisibleToClient ?? Boolean(input.userId),
      uploadedByUserId: options.uploadedByUserId ?? input.userId ?? null,
      uploadedByName: options.uploadedByName ?? input.contactName,
    });
    created._count.files = created.files.length;
  }

  await writeDemoRequests([created, ...requests]);

  return {
    id: created.id,
    number: created.number,
  };
}

export async function createContactRequest(
  input: ContactRequestSubmission,
): Promise<CreatedCuttingRequestResult> {
  const duplicateWindowMs = 10 * 60 * 1000;

  if (hasDatabaseUrl()) {
    const db = getDb();
    const duplicateRequest = await db.request.findFirst({
      where: {
        type: RequestType.CONSULTATION,
        contactPhone: input.contactPhone.trim(),
        subject: input.subject.trim(),
        message: input.message.trim(),
        contactEmail: input.contactEmail ?? null,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        number: true,
        createdAt: true,
      },
    });

    if (
      duplicateRequest &&
      isRecentRequest(duplicateRequest.createdAt, duplicateWindowMs)
    ) {
      return {
        id: duplicateRequest.id,
        number: duplicateRequest.number,
        duplicate: true,
      };
    }

    const existingNumbers = await db.request.findMany({
      select: { number: true },
      where: {
        number: {
          not: null,
        },
      },
    });

    const number = buildNextRequestNumber(
      existingNumbers.flatMap((item) => (item.number ? [item.number] : [])),
    );

    return db.request.create({
      data: {
        number,
        type: RequestType.CONSULTATION,
        status: RequestStatus.NEW,
        subject: input.subject,
        message: input.message,
        userId: input.userId ?? null,
        contactName: input.contactName,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail ?? null,
        messengerType: input.contactEmail ? MessengerType.EMAIL : null,
        messengerHandle: input.contactEmail ?? null,
      },
      select: {
        id: true,
        number: true,
      },
    });
  }

  const requests = await readDemoRequests();
  const duplicateRequest = requests.find(
    (request) =>
      isSameContactRequest(request, input) &&
      isRecentRequest(request.createdAt, duplicateWindowMs),
  );

  if (duplicateRequest) {
    return {
      id: duplicateRequest.id,
      number: duplicateRequest.number,
      duplicate: true,
    };
  }

  const now = new Date().toISOString();
  const number = buildNextRequestNumber(
    requests.flatMap((item) => (item.number ? [item.number] : [])),
  );

  const created = createDemoRequestRecord({
    id: `demo-${Date.now()}`,
    number,
    type: RequestType.CONSULTATION,
    subject: input.subject,
    message: input.message,
    contactName: input.contactName,
    contactPhone: input.contactPhone,
    contactEmail: input.contactEmail ?? null,
    messengerType: input.contactEmail ? MessengerType.EMAIL : null,
    messengerHandle: input.contactEmail ?? null,
    userId: input.userId ?? null,
    createdAt: now,
    updatedAt: now,
  });

  await writeDemoRequests([created, ...requests]);

  return {
    id: created.id,
    number: created.number,
  };
}

export async function updateRequestInboxItem(input: {
  id: string;
  status: RequestStatus;
  managerId?: string | null;
}) {
  if (hasDatabaseUrl()) {
    await getDb().request.update({
      where: { id: input.id },
      data: {
        status: input.status,
        managerId: input.managerId ?? null,
      },
    });

    return;
  }

  if (!isDemoModeEnabled()) {
    return;
  }

  const requests = await readDemoRequests();
  const updated = requests.map((request) =>
    request.id === input.id
      ? {
          ...request,
          status: input.status,
          managerId: input.managerId ?? null,
          manager: resolveDemoManager(input.managerId ?? null),
          updatedAt: new Date().toISOString(),
        }
      : request,
  );

  await writeDemoRequests(updated);
}

// Количества распила в заявке и пересчёт суммы по зафиксированным ценам —
// внутри уже открытой транзакции (программа раскроя сохраняет проект и
// итоги одной транзакцией).
export async function applyRequestCuttingDetails(
  tx: Prisma.TransactionClient,
  input: {
    id: string;
    material: string;
    cuttingSheetCount: number | null;
    cuttingEdgeMeters: number | null;
    edgeOption: string | null;
  },
) {
  const price = await readCuttingQuotePrice(tx, input.id);
  const extras = price ? await readCuttingExtras(tx, input.id) : null;
  return tx.request.update({
    where: { id: input.id },
    data: {
      material: input.material,
      cuttingSheetCount: input.cuttingSheetCount,
      cuttingEdgeMeters: input.cuttingEdgeMeters,
      edgeOption: input.edgeOption,
      ...(price
        ? {
            quotedTotal: buildCuttingQuote(price, input, extras)?.total ?? null,
          }
        : {}),
    },
    select: {
      id: true,
      material: true,
      cuttingSheetCount: true,
      cuttingEdgeMeters: true,
      edgeOption: true,
    },
  });
}

export async function updateRequestCuttingDetails(input: {
  id: string;
  material: string;
  cuttingSheetCount: number | null;
  cuttingEdgeMeters: number | null;
  edgeOption: string | null;
}) {
  if (hasDatabaseUrl()) {
    return getDb().$transaction((tx) => applyRequestCuttingDetails(tx, input), {
      isolationLevel: "Serializable",
    });
  }

  if (!isDemoModeEnabled()) {
    return null;
  }

  const requests = await readDemoRequests();
  const request = requests.find((item) => item.id === input.id);

  if (!request) {
    return null;
  }

  request.material = input.material;
  request.cuttingSheetCount = input.cuttingSheetCount;
  request.cuttingEdgeMeters = input.cuttingEdgeMeters;
  request.edgeOption = input.edgeOption;
  request.updatedAt = new Date().toISOString();
  await writeDemoRequests(requests);

  return {
    id: request.id,
    material: request.material,
    cuttingSheetCount: request.cuttingSheetCount,
    cuttingEdgeMeters: request.cuttingEdgeMeters,
    edgeOption: request.edgeOption,
  };
}

export async function updateRequestContact(input: {
  id: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
}) {
  if (hasDatabaseUrl()) {
    return getDb().request.update({
      where: { id: input.id },
      data: {
        contactName: input.contactName,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail,
      },
      select: { id: true },
    });
  }

  if (!isDemoModeEnabled()) {
    return null;
  }

  const requests = await readDemoRequests();
  const request = requests.find((item) => item.id === input.id);

  if (!request) {
    return null;
  }

  request.contactName = input.contactName;
  request.contactPhone = input.contactPhone;
  request.contactEmail = input.contactEmail;
  request.updatedAt = new Date().toISOString();
  await writeDemoRequests(requests);

  return { id: request.id };
}

export async function bulkUpdateRequestInboxItems(input: {
  requestIds: string[];
  status?: RequestStatus;
  managerId?: string | null;
  clearManager?: boolean;
}) {
  if (input.requestIds.length === 0) {
    return;
  }

  if (hasDatabaseUrl()) {
    await getDb().request.updateMany({
      where: { id: { in: input.requestIds } },
      data: {
        ...(input.status ? { status: input.status } : {}),
        ...(input.clearManager
          ? { managerId: null }
          : input.managerId
            ? { managerId: input.managerId }
            : {}),
      },
    });

    return;
  }

  if (!isDemoModeEnabled()) {
    return;
  }

  const requestIds = new Set(input.requestIds);
  const updated = (await readDemoRequests()).map((request) => {
    if (!requestIds.has(request.id)) {
      return request;
    }

    return {
      ...request,
      status: input.status ?? request.status,
      managerId: input.clearManager
        ? null
        : input.managerId !== undefined
          ? input.managerId
          : request.managerId,
      manager: input.clearManager
        ? null
        : input.managerId !== undefined
          ? resolveDemoManager(input.managerId)
          : request.manager,
      updatedAt: new Date().toISOString(),
    };
  });

  await writeDemoRequests(updated);
}
