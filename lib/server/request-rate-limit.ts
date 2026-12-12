import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";

import { getDb, hasDatabaseUrl } from "@/lib/db";

// Ограничение частоты для форм, которые доступны без входа: не больше
// `limit` отправок с одного адреса за час. Защищает от спама и от
// перебора паролей с одного компьютера по многим учётным записям.
// Адрес хранится только как хеш. Старые записи удаляет ежедневная уборка.

export const rateLimitKeyPrefix = "rate:";

export const rateLimits = {
  login: 40,
  register: 10,
  loginCode: 10,
  contact: 10,
  service: 10,
  cutting: 20,
  // Ответ клиента мебельщика по ссылке предложения.
  offer: 20,
  // Диктовка кроя: одна фраза — один запрос.
  speech: 400,
} as const;

export type RateLimitBucket = keyof typeof rateLimits;

export async function getClientAddress() {
  const list = await headers();
  // Vercel и Caddy сами ставят адрес клиента первым в X-Forwarded-For.
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || list.get("x-real-ip")?.trim() || "unknown";
}

function addressKey(bucket: RateLimitBucket, address: string) {
  const secret = process.env.SESSION_SECRET ?? "";
  const digest = createHash("sha256")
    .update(`${secret}:${address}`)
    .digest("hex")
    .slice(0, 32);
  return `${rateLimitKeyPrefix}${bucket}:${digest}`;
}

// true — можно продолжать, false — лимит на этот час исчерпан.
// При сбое базы не мешаем клиенту: форма всё равно упрётся в базу.
export async function takeRateLimit(bucket: RateLimitBucket) {
  if (!hasDatabaseUrl()) return true;
  try {
    const key = addressKey(bucket, await getClientAddress());
    const hour = new Date().toISOString().slice(0, 13);
    const rows = await getDb().$queryRaw<Array<{ count: number }>>`
      INSERT INTO "SiteSetting" ("id", "key", "value", "createdAt", "updatedAt")
      VALUES (${randomUUID()}, ${key},
        jsonb_build_object('hour', ${hour}::text, 'count', 1), NOW(), NOW())
      ON CONFLICT ("key") DO UPDATE SET
        "value" = jsonb_build_object('hour', ${hour}::text, 'count',
          CASE WHEN "SiteSetting"."value"->>'hour' = ${hour}::text
          THEN COALESCE(("SiteSetting"."value"->>'count')::int, 0) + 1 ELSE 1 END),
        "updatedAt" = NOW()
      RETURNING ("value"->>'count')::int AS "count"
    `;
    return (rows[0]?.count ?? 0) <= rateLimits[bucket];
  } catch (error) {
    console.error("[rate-limit:failed]", error);
    return true;
  }
}

// Только проверка, без счёта: для входа считаем лишь неудачные попытки,
// чтобы сотрудники в цехе с одного интернета не упирались в лимит.
export async function isRateLimited(bucket: RateLimitBucket) {
  if (!hasDatabaseUrl()) return false;
  try {
    const key = addressKey(bucket, await getClientAddress());
    const hour = new Date().toISOString().slice(0, 13);
    const row = await getDb().siteSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    const value = row?.value as { hour?: unknown; count?: unknown } | null;
    return (
      value?.hour === hour &&
      typeof value.count === "number" &&
      value.count >= rateLimits[bucket]
    );
  } catch (error) {
    console.error("[rate-limit:read-failed]", error);
    return false;
  }
}

export const rateLimitMessage =
  "Слишком много попыток с вашего устройства. Попробуйте через час или позвоните нам.";
