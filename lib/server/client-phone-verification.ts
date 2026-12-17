import "server-only";

import { Prisma, RoleCode } from "@/generated/prisma";
import { ADMIN_CREATED_REQUEST_MARKER } from "@/features/admin/request-origin";
import { isTechnicalClientEmail } from "@/features/admin/client-identity";
import { findClientsByPhone } from "@/lib/server/client-phone-account";
import {
  attachGuestSubmissionsByPhone,
  clientPhoneOf,
  isClientPhoneVerified,
} from "@/lib/server/guest-client-link";
import { getDb } from "@/lib/db";

// Проверка номера клиента менеджером. Регистрация по номеру идёт без SMS,
// поэтому заявки и заказы, отправленные без входа, привязываются к кабинету
// по номеру только после того, как менеджер подтвердил: номер — этого
// клиента (клиент позвонил с него, пришёл в зал, прислал код в WhatsApp).

const clientRoles = [RoleCode.CUSTOMER, RoleCode.DEALER];

// Номер из поля заявки или заказа в виде 996XXXXXXXXX, как normalizeClientPhone.
function normalizedContactPhoneSql(column: Prisma.Sql) {
  return Prisma.sql`(
    SELECT CASE
      WHEN length(d) = 12 AND d LIKE '996%' THEN d
      WHEN length(d) = 10 AND d LIKE '0%' THEN '996' || substr(d, 2)
      WHEN length(d) = 9 THEN '996' || d
      ELSE d END
    FROM (SELECT regexp_replace(${column}, '\\D', '', 'g') AS d) AS p
  )`;
}

function realEmailOf(email: string | null | undefined) {
  const value = email?.trim().toLowerCase();
  if (!value || isTechnicalClientEmail(value)) return null;
  return value;
}

export type PhoneLinkedRecord = {
  kind: "request" | "order";
  id: string;
  number: string | null;
  createdAt: Date;
  contactName: string;
};

type ClientForReview = {
  id: string;
  email: string;
  phone: string | null;
  createdAt: Date;
};

// Заявки и заказы, которые попали в кабинет по одному совпадению номера:
// отправлены без входа ещё до того, как кабинет появился, с этим номером и
// без почты клиента. Их кабинет получил автопривязкой, не по подтверждению.
async function findEarlyPhoneLinked(
  client: ClientForReview,
  phone: string,
): Promise<PhoneLinkedRecord[]> {
  const db = getDb();
  const mail = realEmailOf(client.email) ?? "";
  const requests = await db.$queryRaw<
    Array<{
      id: string;
      number: string | null;
      createdAt: Date;
      contactName: string;
    }>
  >`
    SELECT r."id", r."number", r."createdAt", r."contactName"
    FROM "Request" AS r
    WHERE r."userId" = ${client.id}
      AND r."createdAt" < ${client.createdAt}
      AND ${normalizedContactPhoneSql(Prisma.sql`r."contactPhone"`)} = ${phone}
      AND (${mail} = '' OR coalesce(lower(trim(r."contactEmail")), '') <> ${mail})
      AND coalesce(r."message", '') NOT LIKE ${ADMIN_CREATED_REQUEST_MARKER + "%"}
    ORDER BY r."createdAt" DESC
    LIMIT 200
  `;
  const orders = await db.$queryRaw<
    Array<{
      id: string;
      number: string | null;
      createdAt: Date;
      contactName: string;
    }>
  >`
    SELECT o."id", o."number", o."createdAt", o."contactName"
    FROM "Order" AS o
    WHERE o."userId" = ${client.id}
      AND o."createdAt" < ${client.createdAt}
      AND ${normalizedContactPhoneSql(Prisma.sql`o."contactPhone"`)} = ${phone}
      AND (${mail} = '' OR coalesce(lower(trim(o."contactEmail")), '') <> ${mail})
      AND NOT EXISTS (
        SELECT 1 FROM "LoyaltyTransaction" AS t WHERE t."orderId" = o."id"
      )
    ORDER BY o."createdAt" DESC
    LIMIT 200
  `;
  return [
    ...requests.map((row) => ({ kind: "request" as const, ...row })),
    ...orders.map((row) => ({ kind: "order" as const, ...row })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

// Сколько заявок и заказов без кабинета ждут с этим номером: после
// подтверждения номера они перейдут к клиенту.
async function countWaitingByPhone(phone: string) {
  const db = getDb();
  const [requests, orders] = await Promise.all([
    db.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count FROM "Request"
      WHERE "userId" IS NULL
        AND ${normalizedContactPhoneSql(Prisma.sql`"contactPhone"`)} = ${phone}
    `,
    db.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count FROM "Order"
      WHERE "userId" IS NULL
        AND ${normalizedContactPhoneSql(Prisma.sql`"contactPhone"`)} = ${phone}
    `,
  ]);
  return Number(requests[0]?.count ?? 0) + Number(orders[0]?.count ?? 0);
}

export type ClientPhoneReview = {
  phone: string | null;
  verified: boolean;
  verifiedAt: Date | null;
  verifiedByName: string | null;
  // Номер указан ещё у другого клиента: подтвердить нельзя.
  sharedWithOthers: boolean;
  waitingCount: number;
  earlyLinked: PhoneLinkedRecord[];
};

export async function getClientPhoneReview(
  userId: string,
): Promise<ClientPhoneReview | null> {
  const client = await getDb().user.findFirst({
    where: { id: userId, role: { code: { in: clientRoles } } },
    select: {
      id: true,
      email: true,
      phone: true,
      createdAt: true,
      verifiedPhone: true,
      phoneVerifiedAt: true,
      phoneVerifiedByName: true,
    },
  });
  if (!client) return null;
  const phone = clientPhoneOf(client);
  const verified = isClientPhoneVerified(client);
  if (!phone) {
    return {
      phone: null,
      verified: false,
      verifiedAt: null,
      verifiedByName: null,
      sharedWithOthers: false,
      waitingCount: 0,
      earlyLinked: [],
    };
  }
  const [owners, waitingCount, earlyLinked] = await Promise.all([
    findClientsByPhone(phone),
    countWaitingByPhone(phone),
    verified ? Promise.resolve([]) : findEarlyPhoneLinked(client, phone),
  ]);
  return {
    phone,
    verified,
    verifiedAt: verified ? client.phoneVerifiedAt : null,
    verifiedByName: verified ? client.phoneVerifiedByName : null,
    sharedWithOthers: owners.some((owner) => owner.id !== client.id),
    waitingCount,
    earlyLinked,
  };
}

export type VerifyPhoneResult = "ok" | "no-phone" | "shared" | "not-found";

// Менеджер подтвердил номер: отмечаем и сразу переносим в кабинет заявки
// и заказы, отправленные с этого номера без входа.
export async function verifyClientPhone(
  userId: string,
  actorName: string,
): Promise<VerifyPhoneResult> {
  const db = getDb();
  const client = await db.user.findFirst({
    where: { id: userId, deletedAt: null, role: { code: { in: clientRoles } } },
    select: {
      id: true,
      email: true,
      phone: true,
      role: { select: { code: true } },
    },
  });
  if (!client) return "not-found";
  const phone = clientPhoneOf(client);
  if (!phone) return "no-phone";
  const owners = await findClientsByPhone(phone);
  if (owners.some((owner) => owner.id !== client.id)) return "shared";

  await db.user.update({
    where: { id: client.id },
    data: {
      verifiedPhone: phone,
      phoneVerifiedAt: new Date(),
      phoneVerifiedByName: actorName.slice(0, 120),
    },
  });
  await attachGuestSubmissionsByPhone(client);
  return "ok";
}

export async function revokeClientPhoneVerification(userId: string) {
  await getDb().user.updateMany({
    where: { id: userId, role: { code: { in: clientRoles } } },
    data: {
      verifiedPhone: null,
      phoneVerifiedAt: null,
      phoneVerifiedByName: null,
    },
  });
}

// Вернуть на проверку то, что кабинет получил по одному совпадению номера:
// заявки и заказы снова без кабинета. Если позже менеджер подтвердит номер,
// они вернутся к клиенту сами. Заказы с бонусами не трогаем.
export async function unlinkEarlyPhoneLinked(userId: string): Promise<number> {
  const db = getDb();
  const client = await db.user.findFirst({
    where: { id: userId, role: { code: { in: clientRoles } } },
    select: {
      id: true,
      email: true,
      phone: true,
      createdAt: true,
      verifiedPhone: true,
    },
  });
  if (!client || isClientPhoneVerified(client)) return 0;
  const phone = clientPhoneOf(client);
  if (!phone) return 0;
  const records = await findEarlyPhoneLinked(client, phone);
  const requestIds = records
    .filter((record) => record.kind === "request")
    .map((record) => record.id);
  const orderIds = records
    .filter((record) => record.kind === "order")
    .map((record) => record.id);
  const [requests, orders] = await db.$transaction([
    db.request.updateMany({
      where: { id: { in: requestIds }, userId: client.id },
      data: { userId: null },
    }),
    db.order.updateMany({
      where: { id: { in: orderIds }, userId: client.id },
      data: { userId: null },
    }),
  ]);
  return requests.count + orders.count;
}

export type ClientNeedingPhoneReview = {
  id: string;
  name: string;
  phone: string | null;
  linkedCount: number;
};

// Клиенты, у которых номер не подтверждён, а в кабинете уже есть заявки или
// заказы, полученные по одному совпадению номера (до этого обновления).
export async function listClientsNeedingPhoneReview(
  limit = 30,
): Promise<ClientNeedingPhoneReview[]> {
  const db = getDb();
  // Сначала грубо: клиенты, у которых есть заявки или заказы старше самого
  // кабинета. Точная проверка номера и почты — ниже, как на карточке.
  const candidates = await db.$queryRaw<
    Array<{
      id: string;
      email: string;
      phone: string | null;
      firstName: string | null;
      lastName: string | null;
      verifiedPhone: string | null;
      createdAt: Date;
    }>
  >`
    SELECT u."id", u."email", u."phone", u."firstName", u."lastName",
      u."verifiedPhone", u."createdAt"
    FROM "User" AS u
    JOIN "Role" AS ro ON ro."id" = u."roleId"
    WHERE ro."code" IN ('CUSTOMER', 'DEALER')
      AND u."deletedAt" IS NULL
      AND (
        EXISTS (SELECT 1 FROM "Request" AS r
          WHERE r."userId" = u."id" AND r."createdAt" < u."createdAt")
        OR EXISTS (SELECT 1 FROM "Order" AS o
          WHERE o."userId" = u."id" AND o."createdAt" < u."createdAt")
      )
    ORDER BY u."createdAt" DESC
    LIMIT 500
  `;
  const result: ClientNeedingPhoneReview[] = [];
  for (const row of candidates) {
    if (isClientPhoneVerified(row)) continue;
    const phone = clientPhoneOf(row);
    if (!phone) continue;
    const records = await findEarlyPhoneLinked(row, phone);
    if (records.length === 0) continue;
    result.push({
      id: row.id,
      name:
        [row.firstName, row.lastName].filter(Boolean).join(" ") ||
        row.phone ||
        row.email,
      phone: row.phone,
      linkedCount: records.length,
    });
    if (result.length >= limit) break;
  }
  return result;
}
