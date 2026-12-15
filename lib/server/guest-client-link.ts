import "server-only";

import { normalizeClientPhone } from "@/features/admin/client-identity";
import { findClientsByPhone } from "@/lib/server/client-phone-account";
import { hasDatabaseUrl } from "@/lib/db";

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
