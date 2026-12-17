import "server-only";

import { RoleCode } from "@/generated/prisma";
import { ADMIN_CREATED_REQUEST_MARKER } from "@/features/admin/request-origin";
import {
  isTechnicalClientEmail,
  normalizeClientPhone,
} from "@/features/admin/client-identity";
import { findClientsByPhone } from "@/lib/server/client-phone-account";
import { getDb, hasDatabaseUrl } from "@/lib/db";

const clientRoles: string[] = [RoleCode.CUSTOMER, RoleCode.DEALER];

// Почта, по которой можно привязать заявку: настоящая (не технический
// адрес входа по телефону) и похожая на адрес.
function realEmail(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  if (!value || !/^\S+@\S+\.\S+$/.test(value)) return null;
  return isTechnicalClientEmail(value) ? null : value;
}

// Клиент отправил заявку или заказ, не войдя в кабинет. Заявка попадает
// в кабинет и ему приходит оповещение, только если владелец номера
// подтверждён: номер у одного активного клиента и менеджер проверил, что
// номер его. Регистрация по номеру идёт без SMS, поэтому одно совпадение
// номера ничего не доказывает. Несколько клиентов с одним номером — не
// угадываем. Иначе ищем клиента по почте из заявки: почту клиент
// подтверждает кодом из письма.
export async function findClientIdForGuestPhone(
  phone: string | null | undefined,
  email?: string | null,
): Promise<string | null> {
  if (!hasDatabaseUrl()) return null;
  try {
    const normalized = normalizeClientPhone(phone);
    if (normalized) {
      const matches = (await findClientsByPhone(normalized)).filter(
        (match) => match.isActive,
      );
      if (matches.length === 1 && matches[0].phoneVerified) {
        return matches[0].id;
      }
      if (matches.length > 1) return null;
    }
    const mail = realEmail(email);
    if (!mail) return null;
    const owner = await getDb().user.findFirst({
      where: {
        email: { equals: mail, mode: "insensitive" },
        deletedAt: null,
        isActive: true,
        role: { code: { in: [RoleCode.CUSTOMER, RoleCode.DEALER] } },
      },
      select: { id: true },
    });
    return owner?.id ?? null;
  } catch (error) {
    console.error("[guest-client-link]", error);
    return null;
  }
}

// Номер клиента в виде 996XXXXXXXXX: из поля «Телефон» или из
// технической почты входа по номеру.
export function clientPhoneOf(user: {
  phone?: string | null;
  email?: string | null;
}): string | null {
  const technical = user.email?.match(/^tel-(\d+)@clients\.artisan\.invalid$/i);
  return normalizeClientPhone(user.phone) ?? (technical ? technical[1] : null);
}

// Номер подтверждён, если менеджер проверил именно тот номер, что сейчас
// у клиента.
export function isClientPhoneVerified(user: {
  phone?: string | null;
  email?: string | null;
  verifiedPhone?: string | null;
}): boolean {
  const phone = clientPhoneOf(user);
  return Boolean(phone && user.verifiedPhone === phone);
}

// Номер в SQL приводится к тому же виду, что normalizeClientPhone:
// 996XXXXXXXXX. Телефон в заявках записан как ввёл человек.
// Старые заявки и заказы, отправленные без входа, при входе в кабинет
// переходят к клиенту с его подтверждённой почтой, а по номеру — только
// если менеджер подтвердил номер и номер только у этого клиента. Файлы
// проекта, которые клиент приложил к такой заявке (Базис, SketchUp,
// PRO100), открываются ему в кабинете.
export async function attachGuestSubmissionsByPhone(user: {
  id: string;
  phone?: string | null;
  email?: string | null;
  role?: { code: string } | null;
}): Promise<void> {
  if (!hasDatabaseUrl()) return;
  if (user.role && !clientRoles.includes(user.role.code)) return;
  const db = getDb();
  try {
    const normalized = clientPhoneOf(user);
    if (normalized) {
      const owners = (await findClientsByPhone(normalized)).filter(
        (match) => match.isActive,
      );
      if (
        owners.length === 1 &&
        owners[0].id === user.id &&
        owners[0].phoneVerified
      ) {
        await db.$executeRaw`
          UPDATE "Request" SET "userId" = ${user.id}
          WHERE "userId" IS NULL AND ${normalized} = (
            SELECT CASE
              WHEN length(d) = 12 AND d LIKE '996%' THEN d
              WHEN length(d) = 10 AND d LIKE '0%' THEN '996' || substr(d, 2)
              WHEN length(d) = 9 THEN '996' || d
              ELSE d END
            FROM (SELECT regexp_replace("contactPhone", '\\D', '', 'g') AS d) AS p
          )
        `;
        await db.$executeRaw`
          UPDATE "Order" SET "userId" = ${user.id}
          WHERE "userId" IS NULL AND ${normalized} = (
            SELECT CASE
              WHEN length(d) = 12 AND d LIKE '996%' THEN d
              WHEN length(d) = 10 AND d LIKE '0%' THEN '996' || substr(d, 2)
              WHEN length(d) = 9 THEN '996' || d
              ELSE d END
            FROM (SELECT regexp_replace("contactPhone", '\\D', '', 'g') AS d) AS p
          )
        `;
      }
    }

    // Почта у клиента уникальна: заявки и заказы с ней — его.
    const mail = realEmail(user.email);
    if (mail) {
      await db.$executeRaw`
        UPDATE "Request" SET "userId" = ${user.id}
        WHERE "userId" IS NULL AND lower(trim("contactEmail")) = ${mail}
      `;
      await db.$executeRaw`
        UPDATE "Order" SET "userId" = ${user.id}
        WHERE "userId" IS NULL AND lower(trim("contactEmail")) = ${mail}
      `;
    }

    await revealClientProjectFiles(user.id);
  } catch (error) {
    console.error("[guest-client-link:attach]", error);
  }
}

// Файлы, которые пришли вместе с заявкой, скрыты от клиента, если в тот
// момент заявка не была привязана к кабинету. Когда заявка уже его,
// показываем ему эти исходные файлы:
// - приложенные на сайте без входа (загрузил не сотрудник — uploadedByUserId
//   пуст; гость позже файлы добавить не может);
// - приложенные менеджером при заведении распила в админке (заявка с
//   пометкой ADMIN_CREATED_REQUEST_MARKER, файл сохранён вместе с ней).
// Файлы, которые менеджер добавил к заявке потом со своей галочкой «видно
// клиенту», не трогаем.
async function revealClientProjectFiles(userId: string) {
  await getDb().$executeRaw`
    UPDATE "RequestFile" AS f SET "isVisibleToClient" = true
    FROM "Request" AS r
    WHERE f."requestId" = r."id"
      AND r."userId" = ${userId}
      AND f."kind" = 'CLIENT_UPLOAD'
      AND f."isVisibleToClient" = false
      AND (
        f."uploadedByUserId" IS NULL
        OR (
          r."message" LIKE ${ADMIN_CREATED_REQUEST_MARKER + "%"}
          AND f."uploadedByUserId" = r."managerId"
          AND f."createdAt" <= r."createdAt" + interval '2 minutes'
        )
      )
  `;
}
