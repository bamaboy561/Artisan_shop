import "server-only";

import { normalizeClientPhone } from "@/features/admin/client-identity";
import { findClientsByPhone } from "@/lib/server/client-phone-account";
import { getDb, hasDatabaseUrl } from "@/lib/db";

// Клиент отправил заявку или заказ, не войдя в кабинет. Если по этому
// номеру в базе ровно один активный клиент, заявка попадает в его кабинет
// и ему приходит оповещение — так же, как когда менеджер заводит распил
// в админке. Несколько клиентов с одним номером — не угадываем.
export async function findClientIdForGuestPhone(
  phone: string | null | undefined,
): Promise<string | null> {
  if (!hasDatabaseUrl()) return null;
  const normalized = normalizeClientPhone(phone);
  if (!normalized) return null;
  try {
    const matches = (await findClientsByPhone(normalized)).filter(
      (match) => match.isActive,
    );
    return matches.length === 1 ? matches[0].id : null;
  } catch (error) {
    console.error("[guest-client-link]", error);
    return null;
  }
}

// Номер в SQL в том же виде, что normalizeClientPhone: 996XXXXXXXXX.
// Телефон в заявках записан как ввёл человек («0700 12 34 56», «+996…»).
// Старые заявки и заказы, отправленные без входа, при входе в кабинет
// переходят к клиенту с этим номером, если номер только у него одного.
export async function attachGuestSubmissionsByPhone(user: {
  id: string;
  phone?: string | null;
  email?: string | null;
}): Promise<void> {
  if (!hasDatabaseUrl()) return;
  const technical = user.email?.match(/^tel-(\d+)@clients\.artisan\.invalid$/i);
  const normalized =
    normalizeClientPhone(user.phone) ?? (technical ? technical[1] : null);
  if (!normalized) return;
  try {
    const owners = (await findClientsByPhone(normalized)).filter(
      (match) => match.isActive,
    );
    if (owners.length !== 1 || owners[0].id !== user.id) return;
    const db = getDb();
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
  } catch (error) {
    console.error("[guest-client-link:attach]", error);
  }
}
