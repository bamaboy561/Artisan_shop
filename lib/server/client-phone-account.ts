import "server-only";

import { RoleCode } from "@/generated/prisma";
import {
  buildTechnicalClientEmail,
  normalizeClientPhone,
} from "@/features/admin/client-identity";
import type { LoginIdentifier } from "@/features/auth/login-identifier";
import { getDb } from "@/lib/db";

const clientRoles = [RoleCode.CUSTOMER, RoleCode.DEALER];

export type ClientPhoneMatch = {
  id: string;
  email: string;
  hasPassword: boolean;
  isActive: boolean;
  // Менеджер проверил, что номер принадлежит этому клиенту.
  phoneVerified: boolean;
};

// Телефон в базе записан как ввёл человек («0700 12 34 56», «+996…»),
// поэтому сравниваем номера в одном виде 996XXXXXXXXX. Сотрудников по
// телефону не ищем: они входят только по почте.
export async function findClientsByPhone(
  normalizedPhone: string,
): Promise<ClientPhoneMatch[]> {
  const db = getDb();
  const rows = await db.user.findMany({
    where: {
      deletedAt: null,
      role: { code: { in: clientRoles } },
      OR: [
        { phone: { not: null } },
        { email: buildTechnicalClientEmail(normalizedPhone) },
      ],
    },
    select: {
      id: true,
      email: true,
      phone: true,
      hashedPassword: true,
      isActive: true,
      verifiedPhone: true,
    },
  });

  return rows
    .filter(
      (row) =>
        row.email === buildTechnicalClientEmail(normalizedPhone) ||
        normalizeClientPhone(row.phone) === normalizedPhone,
    )
    .map((row) => ({
      id: row.id,
      email: row.email,
      hasPassword: Boolean(row.hashedPassword),
      isActive: row.isActive,
      // Отметка действует, только если это и сейчас номер клиента: сменил
      // номер в профиле — старая отметка (и техническая почта) не в счёт.
      phoneVerified:
        row.verifiedPhone === normalizedPhone &&
        (normalizeClientPhone(row.phone) ??
          (row.email === buildTechnicalClientEmail(normalizedPhone)
            ? normalizedPhone
            : null)) === normalizedPhone,
    }));
}

export type LoginEmailResolution =
  | { ok: true; email: string }
  | { ok: false; reason: "not-found" | "ambiguous" };

// Почта, по которой проверяется пароль. По номеру находим клиента с паролем;
// если номер указан у нескольких клиентов, просим войти по почте.
export async function resolveLoginEmail(
  identifier: LoginIdentifier,
): Promise<LoginEmailResolution> {
  if (identifier.kind === "email") {
    return { ok: true, email: identifier.email };
  }

  const matches = (await findClientsByPhone(identifier.phone)).filter(
    (match) => match.hasPassword && match.isActive,
  );

  if (matches.length === 1) {
    return { ok: true, email: matches[0].email };
  }

  return { ok: false, reason: matches.length ? "ambiguous" : "not-found" };
}
