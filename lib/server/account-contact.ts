import "server-only";

import { isTechnicalClientEmail } from "@/features/admin/client-identity";
import { getOptionalSession } from "@/lib/auth/dal";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import type { AccountContact } from "@/lib/account-contact";

/**
 * Имя, телефон и почта вошедшего клиента — чтобы формы заявки и заказа не
 * спрашивали то, что уже есть в кабинете. Технический адрес клиента с
 * кабинетом по телефону не отдаём: писать на него нельзя.
 */
export async function getAccountContact(): Promise<AccountContact | null> {
  if (!hasDatabaseUrl()) return null;
  const session = await getOptionalSession();
  if (!session?.userId) return null;

  const user = await getDb()
    .user.findUnique({
      where: { id: session.userId },
      select: { email: true, firstName: true, lastName: true, phone: true },
    })
    .catch(() => null);
  if (!user) return null;

  return {
    name: [user.firstName, user.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" "),
    phone: user.phone?.trim() ?? "",
    email: isTechnicalClientEmail(user.email) ? "" : (user.email ?? ""),
  };
}
