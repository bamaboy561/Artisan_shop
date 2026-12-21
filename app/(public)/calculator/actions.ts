"use server";

import {
  rateLimitMessage,
  takeRateLimit,
} from "@/lib/server/request-rate-limit";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { parseCuttingExtras } from "@/features/cutting/quote";
import { getOptionalSession } from "@/lib/auth/dal";
import { findClientIdForGuestPhone } from "@/lib/server/guest-client-link";
import { handleCuttingRequestCreated } from "@/lib/server/commercial-integrations";
import {
  createCuttingRequest,
  isAllowedRequestFile,
  findRequestByClientKey,
  normalizeClientKey,
  type CuttingRequestSubmission,
} from "@/lib/server/request-inbox";
import { withBazisExtensions } from "@/lib/bazis-file";
import { parseRequestSnapshot } from "@/features/cutting/request-snapshot";
import { saveRequestSnapshot } from "@/lib/server/request-snapshots";
import { handleGibLabRevision } from "@/lib/server/giblab-orders";
import {
  checkGibLabProject,
  type ProgramIssue,
} from "@/lib/giblab-program-check";

export type SubmitCuttingRequestInput = CuttingRequestSubmission & {
  // Снимок деталей для ревизий: тот же проект ещё раз — новая ревизия.
  snapshot?: unknown;
};

export type SubmitCuttingRequestResult =
  | {
      ok: true;
      number: string | null;
      // Заявка попала в кабинет клиента (вошёл или узнали по номеру/почте).
      inAccount?: boolean;
    }
  | {
      ok: false;
      message: string;
    };

function normalizeRequiredText(value: string | null | undefined) {
  return value?.trim() ?? "";
}

function normalizeOptionalText(value: string | null | undefined) {
  const normalized = value?.trim() ?? "";
  return normalized.length > 0 ? normalized : null;
}

const MAX_ATTACHMENTS = 5;

function readAttachments(formData?: FormData | null) {
  if (!formData) {
    return [] as File[];
  }

  return formData
    .getAll("files")
    .filter(
      (entry): entry is File =>
        typeof entry !== "string" &&
        entry.size > 0 &&
        entry.name.trim().length > 0,
    );
}

export async function submitCuttingRequestAction(
  input: SubmitCuttingRequestInput,
  attachments?: FormData | null,
): Promise<SubmitCuttingRequestResult> {
  const files = await withBazisExtensions(readAttachments(attachments));
  const subject = normalizeRequiredText(input.subject);
  let message = normalizeRequiredText(input.message);
  const contactName = normalizeRequiredText(input.contactName);
  const contactPhone = normalizeRequiredText(input.contactPhone);
  const material = normalizeRequiredText(input.material);
  const edgeOption = normalizeRequiredText(input.edgeOption);
  const messengerType = normalizeOptionalText(input.messengerType);
  const messengerHandle = normalizeOptionalText(input.messengerHandle);
  const contactEmail = normalizeOptionalText(input.contactEmail);
  const cuttingSheetCount = input.cuttingSheetCount ?? null;
  const cuttingEdgeMeters = input.cuttingEdgeMeters ?? null;
  // Присадка и фрезеровка из калькулятора; цены сервер берёт из прайса.
  const parsedExtras = parseCuttingExtras(input.cuttingExtras);
  const cuttingExtras = parsedExtras
    ? { ...parsedExtras, source: "calculator" as const }
    : null;

  if (!subject || !message || !contactName || !contactPhone || !material) {
    return {
      ok: false,
      message: "Заполните контактные данные и добавьте хотя бы одну деталь.",
    };
  }

  // Сервер ещё раз проверяет программы станка в файле GibLab: ошибка в
  // присадке не должна дойти до цеха незамеченной.
  if (message) {
    const issues: ProgramIssue[] = [];
    for (const file of files) {
      if (!/\.(project|xml)$/i.test(file.name) || file.size > 5_000_000) {
        continue;
      }
      const text = await file.text();
      if (text.includes('typeId="XNC"')) {
        issues.push(...checkGibLabProject(text));
      }
    }
    if (issues.length > 0) {
      message = `${message}\n\n⚠ Проверка программы станка: ${issues
        .slice(0, 20)
        .map((issue) => `${issue.part} — ${issue.text}`)
        .join(
          "; ",
        )}${issues.length > 20 ? ` и ещё ${issues.length - 20}` : ""}. Нужна проверка технолога.`;
    }
  }

  // Повтор той же отправки (двойное нажатие, медленная сеть): отвечаем
  // номером уже созданной заявки, без второй заявки и без счёта в лимит.
  const clientKey = normalizeClientKey(input.clientKey);
  const alreadySent = clientKey
    ? await findRequestByClientKey(clientKey).catch(() => null)
    : null;
  if (alreadySent) {
    const signedIn = Boolean((await getOptionalSession())?.userId);
    return {
      ok: true,
      number: alreadySent.number ?? null,
      inAccount: signedIn,
    };
  }

  if (!(await takeRateLimit("cutting"))) {
    return { ok: false, message: rateLimitMessage };
  }

  if (files.length > MAX_ATTACHMENTS) {
    return {
      ok: false,
      message: `Можно прикрепить до ${MAX_ATTACHMENTS} файлов.`,
    };
  }

  const unsupportedFile = files.find(
    (file) => !isAllowedRequestFile(file.name),
  );

  if (unsupportedFile) {
    return {
      ok: false,
      message: `Формат файла ${unsupportedFile.name} пока не поддерживается.`,
    };
  }

  if (messengerType && !messengerHandle) {
    return {
      ok: false,
      message: "Укажите контакт для выбранного мессенджера.",
    };
  }

  if (
    cuttingSheetCount !== null &&
    (!Number.isInteger(cuttingSheetCount) ||
      cuttingSheetCount < 1 ||
      cuttingSheetCount > 10000)
  ) {
    return {
      ok: false,
      message: "Проверьте количество листов в карте раскроя.",
    };
  }

  if (
    cuttingEdgeMeters !== null &&
    (!Number.isFinite(cuttingEdgeMeters) ||
      cuttingEdgeMeters <= 0 ||
      cuttingEdgeMeters > 100000)
  ) {
    return {
      ok: false,
      message: "Проверьте метраж кромки в карте раскроя.",
    };
  }

  try {
    const session = await getOptionalSession();
    // Без входа: заявка попадает в кабинет клиента с этим номером.
    const ownerId =
      session?.userId ??
      (await findClientIdForGuestPhone(contactPhone, contactEmail));
    const createdRequest = await createCuttingRequest({
      subject,
      message,
      contactName,
      contactPhone,
      contactEmail,
      messengerType,
      messengerHandle,
      material,
      cuttingSheetCount,
      cuttingEdgeMeters,
      edgeOption,
      estimatedBudget: input.estimatedBudget ?? null,
      deliveryNeeded: input.deliveryNeeded ?? false,
      userId: ownerId,
      uploadedFiles: files,
      cuttingExtras,
      clientKey,
    });

    if (!createdRequest.duplicate) {
      // Снимок и ревизия не должны мешать самой заявке.
      const snapshot = parseRequestSnapshot(input.snapshot);
      const revision = snapshot
        ? await saveRequestSnapshot(
            { id: createdRequest.id, number: createdRequest.number ?? null },
            snapshot,
            { userId: session?.userId ?? null, phone: contactPhone },
          ).catch((error) => {
            console.error("[cutting:snapshot]", error);
            return null;
          })
        : null;
      if (revision?.previous) {
        // Старая ревизия больше не уйдёт в GibLab; если её файл уже в
        // папке цеха — предупредить оператора (файл не удаляем).
        const previousId = revision.previous.id;
        after(() =>
          handleGibLabRevision(previousId, createdRequest.id).catch((error) =>
            console.error("[cutting:giblab-revision]", error),
          ),
        );
        message = `⚠ Ревизия ${revision.revision}: проект уже был в заявке ${revision.previous.number ?? "без номера"}.\n${revision.diffLines.slice(0, 30).join("\n")}\n\n${message}`;
      }
      // Telegram и 1С — после ответа клиенту: кнопка не ждёт их.
      const integration = {
        id: createdRequest.id,
        userId: ownerId,
        number: createdRequest.number ?? null,
        requestType: "CUTTING_SERVICE",
        subject,
        status: "NEW",
        contactName,
        contactPhone,
        contactEmail,
        messengerType,
        messengerHandle,
        material,
        cuttingSheetCount,
        cuttingEdgeMeters,
        edgeOption,
        estimatedBudget: input.estimatedBudget ?? null,
        deliveryNeeded: input.deliveryNeeded ?? false,
        message,
        createdAt: new Date().toISOString(),
      } as const;
      after(() =>
        handleCuttingRequestCreated(integration).catch((error) =>
          console.error("[cutting:integrations]", error),
        ),
      );
    }

    revalidatePath("/admin");
    revalidatePath("/admin/requests");
    revalidatePath("/account");
    revalidatePath("/account/requests");

    return {
      ok: true,
      number: createdRequest.number ?? null,
      inAccount: Boolean(ownerId),
    };
  } catch (error) {
    console.error("Failed to submit cutting request", error);

    return {
      ok: false,
      message:
        "Не удалось отправить заявку. Попробуйте еще раз или свяжитесь с менеджером.",
    };
  }
}
