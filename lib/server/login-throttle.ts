import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { getDb, hasDatabaseUrl } from "@/lib/db";

// Защита от подбора пароля: после 10 неверных паролей к одной учётной записи
// за 15 минут вход в неё закрывается на 15 минут. Считаем только
// существующие учётные записи, чтобы перебор случайных email не плодил строки.
export const maxLoginFailures = 10;
export const loginLockMinutes = 15;

const windowMilliseconds = loginLockMinutes * 60 * 1000;

function throttleKey(email: string) {
  const digest = createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
  return `login-throttle:${digest}`;
}

type ThrottleValue = {
  windowStart: number;
  count: number;
  lockedUntil: number | null;
};

function parseValue(value: unknown): ThrottleValue | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return typeof record.windowStart === "number" &&
    typeof record.count === "number"
    ? {
        windowStart: record.windowStart,
        count: record.count,
        lockedUntil:
          typeof record.lockedUntil === "number" ? record.lockedUntil : null,
      }
    : null;
}

export async function isLoginLocked(email: string) {
  if (!hasDatabaseUrl()) return false;
  try {
    const row = await getDb().siteSetting.findUnique({
      where: { key: throttleKey(email) },
      select: { value: true },
    });
    const value = parseValue(row?.value);
    // Пауза считается от последней (десятой) ошибки, а не от первой.
    return Boolean(value?.lockedUntil && value.lockedUntil > Date.now());
  } catch (error) {
    console.error("[login-throttle:read-failed]", error);
    return false;
  }
}

export async function recordLoginFailure(email: string) {
  if (!hasDatabaseUrl()) return;
  try {
    const db = getDb();
    const normalized = email.trim().toLowerCase();
    const user = await db.user.findUnique({
      where: { email: normalized },
      select: { id: true },
    });
    if (!user) return;
    const now = Date.now();
    const windowStart = now - windowMilliseconds;
    const lockedUntil = now + windowMilliseconds;
    // Одним запросом: новое окно, если старое истекло, иначе +1. Как только
    // ошибок стало 10, ставим паузу на 15 минут от этой ошибки.
    await db.$executeRaw`
      INSERT INTO "SiteSetting" ("id", "key", "value", "createdAt", "updatedAt")
      VALUES (${randomUUID()}, ${throttleKey(normalized)},
        jsonb_build_object('windowStart', ${now}::bigint, 'count', 1), NOW(), NOW())
      ON CONFLICT ("key") DO UPDATE SET
        "value" = CASE
          WHEN COALESCE(("SiteSetting"."value"->>'lockedUntil')::bigint, 0) > ${now}::bigint
          THEN "SiteSetting"."value"
          WHEN ("SiteSetting"."value"->>'windowStart')::bigint < ${windowStart}::bigint
            OR "SiteSetting"."value"->>'lockedUntil' IS NOT NULL
          THEN jsonb_build_object('windowStart', ${now}::bigint, 'count', 1)
          WHEN COALESCE(("SiteSetting"."value"->>'count')::int, 0) + 1 >= ${maxLoginFailures}::int
          THEN jsonb_build_object(
            'windowStart', ("SiteSetting"."value"->>'windowStart')::bigint,
            'count', COALESCE(("SiteSetting"."value"->>'count')::int, 0) + 1,
            'lockedUntil', ${lockedUntil}::bigint)
          ELSE jsonb_build_object(
            'windowStart', ("SiteSetting"."value"->>'windowStart')::bigint,
            'count', COALESCE(("SiteSetting"."value"->>'count')::int, 0) + 1)
        END,
        "updatedAt" = NOW()
    `;
  } catch (error) {
    console.error("[login-throttle:write-failed]", error);
  }
}

export async function clearLoginFailures(email: string) {
  if (!hasDatabaseUrl()) return;
  try {
    await getDb().siteSetting.deleteMany({
      where: { key: throttleKey(email) },
    });
  } catch (error) {
    console.error("[login-throttle:clear-failed]", error);
  }
}
