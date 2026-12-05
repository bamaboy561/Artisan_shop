import "server-only";

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

import type { RoleCode } from "@/generated/prisma";
import { generalAdminRoleCodes } from "@/lib/auth/roles";
import { getDb, hasDatabaseUrl } from "@/lib/db";

// Второй шаг входа для администраторов и менеджеров: после верного пароля
// бот присылает в Telegram код из 6 цифр. Работает только у тех, кто
// подключил Telegram в личном кабинете, иначе вход остаётся по паролю.
// На проверенном компьютере код не спрашиваем 30 дней.
// Аварийное отключение: переменная LOGIN_2FA_DISABLED=true.

const challengeCookieName = "artisan-login-2fa";
const trustedCookieName = "artisan-trusted-device";
const codeTtlMilliseconds = 5 * 60 * 1000;
const trustedDays = 30;
export const maxLoginCodeAttempts = 5;

// Отдельный ключ, производный от SESSION_SECRET: токен второго шага нельзя
// подставить вместо cookie сессии.
function tokenKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set.");
  return createHash("sha256").update(`artisan-login-2fa:${secret}`).digest();
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function recordKey(userId: string) {
  return `login-code:${userId}`;
}

function secureCookie() {
  return process.env.NODE_ENV === "production";
}

export function isLoginTwoFactorRole(roleCode: RoleCode) {
  return generalAdminRoleCodes.has(roleCode);
}

function isDisabled() {
  return process.env.LOGIN_2FA_DISABLED === "true";
}

async function signToken(
  claims: Record<string, string>,
  expiresIn: string,
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(tokenKey());
}

async function readToken(token: string | undefined, purpose: string) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, tokenKey(), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== purpose || typeof payload.userId !== "string") {
      return null;
    }
    return payload as { userId: string; next?: string };
  } catch {
    return null;
  }
}

async function isTrustedDevice(userId: string) {
  const store = await cookies();
  const payload = await readToken(
    store.get(trustedCookieName)?.value,
    "trusted-device",
  );
  return payload?.userId === userId;
}

type StartResult =
  | { status: "not-required" }
  | { status: "code-sent" }
  | { status: "send-failed" };

// Вызывается после проверки пароля. Если код нужен — отправляет его и
// ставит короткую cookie второго шага; сессию в этом случае не создаём.
export async function startLoginTwoFactor(input: {
  userId: string;
  roleCode: RoleCode;
  next?: string;
}): Promise<StartResult> {
  if (isDisabled() || !hasDatabaseUrl() || !isLoginTwoFactorRole(input.roleCode)) {
    return { status: "not-required" };
  }
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    return { status: "not-required" };
  }

  const db = getDb();
  const user = await db.user.findUnique({
    where: { id: input.userId },
    select: { telegramChatId: true },
  });
  if (!user?.telegramChatId) return { status: "not-required" };
  if (await isTrustedDevice(input.userId)) return { status: "not-required" };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const value = {
    codeHash: digest(`${input.userId}:${code}`),
    expiresAt: Date.now() + codeTtlMilliseconds,
    attempts: 0,
  };
  const key = recordKey(input.userId);
  await db.siteSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });

  try {
    const { sendBotMessage } = await import("@/lib/server/telegram-bot");
    await sendBotMessage(
      user.telegramChatId,
      `Код для входа в админку Artisan: ${code}\n\nКод действует 5 минут. Если вы не входили — срочно смените пароль.`,
    );
  } catch (error) {
    console.error("[login-2fa:send-failed]", error);
    await db.siteSetting.deleteMany({ where: { key } });
    return { status: "send-failed" };
  }

  const store = await cookies();
  store.set(
    challengeCookieName,
    await signToken(
      { purpose: "login-2fa", userId: input.userId, next: input.next ?? "" },
      "5m",
    ),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookie(),
      path: "/",
      maxAge: codeTtlMilliseconds / 1000,
    },
  );
  return { status: "code-sent" };
}

type VerifyResult =
  | { status: "ok"; userId: string; next: string }
  | { status: "expired" }
  | { status: "invalid"; attemptsLeft: number }
  | { status: "locked" };

export async function verifyLoginTwoFactor(code: string): Promise<VerifyResult> {
  const store = await cookies();
  const payload = await readToken(
    store.get(challengeCookieName)?.value,
    "login-2fa",
  );
  if (!payload || !hasDatabaseUrl()) return { status: "expired" };

  const db = getDb();
  const key = recordKey(payload.userId);
  const row = await db.siteSetting.findUnique({ where: { key } });
  const value = row?.value as
    | { codeHash?: unknown; expiresAt?: unknown; attempts?: unknown }
    | null
    | undefined;
  if (
    !value ||
    typeof value.codeHash !== "string" ||
    typeof value.expiresAt !== "number" ||
    typeof value.attempts !== "number" ||
    value.expiresAt <= Date.now()
  ) {
    return { status: "expired" };
  }
  if (value.attempts >= maxLoginCodeAttempts) return { status: "locked" };

  const expected = Buffer.from(value.codeHash);
  const actual = Buffer.from(digest(`${payload.userId}:${code.trim()}`));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    const attempts = value.attempts + 1;
    // Условие по attempts не даёт двум параллельным попыткам считаться одной.
    const updated = await db.siteSetting.updateMany({
      where: { key, value: { path: ["attempts"], equals: value.attempts } },
      data: {
        value: { codeHash: value.codeHash, expiresAt: value.expiresAt, attempts },
      },
    });
    if (updated.count !== 1 || attempts >= maxLoginCodeAttempts) {
      if (attempts >= maxLoginCodeAttempts) {
        await db.siteSetting.deleteMany({ where: { key } });
        store.delete(challengeCookieName);
      }
      return { status: "locked" };
    }
    return { status: "invalid", attemptsLeft: maxLoginCodeAttempts - attempts };
  }

  // Код одноразовый: удаляем его до входа.
  const consumed = await db.siteSetting.deleteMany({
    where: { key, value: { path: ["codeHash"], equals: value.codeHash } },
  });
  if (consumed.count !== 1) return { status: "expired" };

  store.delete(challengeCookieName);
  store.set(
    trustedCookieName,
    await signToken(
      { purpose: "trusted-device", userId: payload.userId },
      `${trustedDays}d`,
    ),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookie(),
      path: "/",
      maxAge: trustedDays * 24 * 60 * 60,
    },
  );
  return { status: "ok", userId: payload.userId, next: payload.next ?? "" };
}

export async function cancelLoginTwoFactor() {
  const store = await cookies();
  store.delete(challengeCookieName);
}
