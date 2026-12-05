import "server-only";

import { createHash, randomInt } from "node:crypto";

import { compare, hash } from "bcryptjs";

import { RoleCode } from "@/generated/prisma";
import { isTechnicalClientEmail } from "@/features/admin/client-identity";
import { getDb } from "@/lib/db";
import { emailLogoHtml } from "@/lib/server/email-brand";

// Вход в кабинет по одноразовому коду из письма — для клиентов, которые не
// помнят пароль. Код, срок и попытки хранятся на сервере (SiteSetting),
// а не в cookie: иначе старую cookie можно было бы подставлять снова и
// перебирать код без ограничения.
export const loginCodeTtlMinutes = 10;
export const maxLoginCodeAttempts = 5;
const maxCodesPerHour = 5;
const resendCooldownSeconds = 60;
const hourMs = 60 * 60 * 1000;

// Сотрудники по коду не входят: у них вход по паролю (и вторым шагом для
// админки), письмо на почту не должно его обходить.
const codeLoginRoles: RoleCode[] = [RoleCode.CUSTOMER, RoleCode.DEALER];

type StoredLoginCode = {
  codeHash: string | null;
  expiresAt: number;
  attempts: number;
  windowStart: number;
  sentCount: number;
  lastSentAt: number;
};

function storageKey(email: string) {
  const digest = createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
  return `login-code:${digest}`;
}

function parseStored(value: unknown): StoredLoginCode | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const numbers = [
    "expiresAt",
    "attempts",
    "windowStart",
    "sentCount",
    "lastSentAt",
  ] as const;

  if (numbers.some((key) => typeof record[key] !== "number")) {
    return null;
  }

  return {
    codeHash: typeof record.codeHash === "string" ? record.codeHash : null,
    expiresAt: record.expiresAt as number,
    attempts: record.attempts as number,
    windowStart: record.windowStart as number,
    sentCount: record.sentCount as number,
    lastSentAt: record.lastSentAt as number,
  };
}

function codePayload(email: string, code: string) {
  return `${email.trim().toLowerCase()}:${code.trim()}`;
}

function isDebugCodeEnabled() {
  if (process.env.REGISTRATION_2FA_DEBUG_CODE === "true") {
    return true;
  }

  return (
    process.env.NODE_ENV !== "production" &&
    process.env.REGISTRATION_2FA_DEBUG_CODE !== "false"
  );
}

export function isLoginCodeEmailConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.AUTH_EMAIL_FROM?.trim(),
  );
}

async function findCodeLoginUser(email: string) {
  const user = await getDb().user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      productionStation: true,
      isActive: true,
      deletedAt: true,
      role: { select: { code: true } },
    },
  });

  if (
    !user ||
    !user.isActive ||
    user.deletedAt ||
    isTechnicalClientEmail(user.email) ||
    !codeLoginRoles.includes(user.role.code)
  ) {
    return null;
  }

  return user;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function sendLoginCodeEmail(input: {
  email: string;
  firstName: string | null;
  code: string;
  expiresAt: Date;
}) {
  const until = input.expiresAt.toLocaleTimeString("ru-RU", {
    timeZone: "Asia/Bishkek",
    hour: "2-digit",
    minute: "2-digit",
  });
  const greeting = input.firstName ? `${input.firstName}, ваш` : "Ваш";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.AUTH_EMAIL_FROM?.trim(),
      to: [input.email],
      subject: `Код для входа в Artisan: ${input.code}`,
      text: [
        `${greeting} код для входа на artisan.shop.kg: ${input.code}`,
        `Код действует до ${until}.`,
        "Если вы не входили на сайт, просто игнорируйте это письмо.",
      ].join("\n"),
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#151411">
        ${emailLogoHtml}
          <p>${escapeHtml(greeting)} код для входа на artisan.shop.kg:</p>
          <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:18px 0">${escapeHtml(input.code)}</p>
          <p>Код действует до ${escapeHtml(until)}.</p>
          <p style="color:#777">Если вы не входили на сайт, просто игнорируйте это письмо.</p>
        </div>
      `,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(
      `Login code email failed (${response.status}): ${(await response.text()).slice(0, 300)}`,
    );
  }
}

export type LoginCodeRequestResult =
  | { ok: true; email: string; debugCode?: string }
  | {
      ok: false;
      reason:
        | "not-found"
        | "not-configured"
        | "cooldown"
        | "too-many"
        | "send-failed";
    };

export async function requestLoginCode(
  rawEmail: string,
): Promise<LoginCodeRequestResult> {
  const email = rawEmail.trim().toLowerCase();
  const debug = isDebugCodeEnabled();

  if (!isLoginCodeEmailConfigured() && !debug) {
    return { ok: false, reason: "not-configured" };
  }

  const user = await findCodeLoginUser(email);

  if (!user) {
    return { ok: false, reason: "not-found" };
  }

  const db = getDb();
  const key = storageKey(email);
  const now = Date.now();
  const stored = parseStored(
    (await db.siteSetting.findUnique({ where: { key }, select: { value: true } }))
      ?.value,
  );

  if (stored && now - stored.lastSentAt < resendCooldownSeconds * 1000) {
    return { ok: false, reason: "cooldown" };
  }

  const windowFresh = stored ? now - stored.windowStart < hourMs : false;

  if (stored && windowFresh && stored.sentCount >= maxCodesPerHour) {
    return { ok: false, reason: "too-many" };
  }

  const code = String(randomInt(100000, 1000000));
  const expiresAt = now + loginCodeTtlMinutes * 60 * 1000;
  const value: StoredLoginCode = {
    codeHash: await hash(codePayload(email, code), 10),
    expiresAt,
    attempts: 0,
    windowStart: stored && windowFresh ? stored.windowStart : now,
    sentCount: (stored && windowFresh ? stored.sentCount : 0) + 1,
    lastSentAt: now,
  };

  await db.siteSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });

  if (isLoginCodeEmailConfigured()) {
    try {
      await sendLoginCodeEmail({
        email,
        firstName: user.firstName,
        code,
        expiresAt: new Date(expiresAt),
      });
      return { ok: true, email };
    } catch (error) {
      console.error("[login-code:send-failed]", error);

      if (!debug) {
        // Письмо не ушло — код недействителен, а отправка в счётчике
        // остаётся, чтобы поломка почты не открыла бесконечные попытки.
        await db.siteSetting.update({
          where: { key },
          data: { value: { ...value, codeHash: null } },
        });
        return { ok: false, reason: "send-failed" };
      }
    }
  }

  return { ok: true, email, debugCode: code };
}

export type LoginCodeVerifyResult =
  | {
      ok: true;
      user: NonNullable<Awaited<ReturnType<typeof findCodeLoginUser>>>;
    }
  | { ok: false; reason: "expired" | "locked" | "invalid"; attemptsLeft?: number };

export async function verifyLoginCode(
  rawEmail: string,
  code: string,
): Promise<LoginCodeVerifyResult> {
  const email = rawEmail.trim().toLowerCase();
  const key = storageKey(email);
  const now = Date.now();
  // Попытку засчитываем до сравнения и одним запросом: параллельные запросы
  // не дадут больше пяти проверок одного кода.
  const rows = await getDb().$queryRaw<Array<{ value: unknown }>>`
    UPDATE "SiteSetting"
    SET "value" = jsonb_set("value", '{attempts}',
          to_jsonb(COALESCE(("value"->>'attempts')::int, 0) + 1)),
        "updatedAt" = NOW()
    WHERE "key" = ${key}
      AND "value"->>'codeHash' IS NOT NULL
      AND ("value"->>'expiresAt')::bigint > ${now}::bigint
      AND COALESCE(("value"->>'attempts')::int, 0) < ${maxLoginCodeAttempts}::int
    RETURNING "value"
  `;
  const stored = parseStored(rows[0]?.value);

  if (!stored?.codeHash) {
    const current = parseStored(
      (
        await getDb().siteSetting.findUnique({
          where: { key },
          select: { value: true },
        })
      )?.value,
    );
    return current?.codeHash &&
      current.expiresAt > now &&
      current.attempts >= maxLoginCodeAttempts
      ? { ok: false, reason: "locked", attemptsLeft: 0 }
      : { ok: false, reason: "expired" };
  }

  const attemptsLeft = Math.max(0, maxLoginCodeAttempts - stored.attempts);

  if (!(await compare(codePayload(email, code), stored.codeHash))) {
    return attemptsLeft > 0
      ? { ok: false, reason: "invalid", attemptsLeft }
      : { ok: false, reason: "locked", attemptsLeft: 0 };
  }

  // Код одноразовый: гасим его, счётчик отправок оставляем.
  await getDb().siteSetting.update({
    where: { key },
    data: { value: { ...stored, codeHash: null } },
  });

  const user = await findCodeLoginUser(email);
  return user ? { ok: true, user } : { ok: false, reason: "expired" };
}
