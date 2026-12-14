import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { getDb } from "@/lib/db";
import { sendRegistrationVerificationCode } from "@/lib/server/registration-verification";

// Смена почты в профиле только с кодом из письма на новый адрес.
// Без этого любой мог вписать себе чужую почту и увидеть в кабинете
// заказы, оформленные гостем на эту почту, а потом входить «кодом на почту»
// вместо хозяина адреса. Пока код не введён, почта аккаунта не меняется.

const ttlMs = 15 * 60 * 1000;
const maxAttempts = 5;
const cooldownMs = 60 * 1000;
const maxSendsPerHour = 5;
const hourMs = 60 * 60 * 1000;

type PendingEmailChange = {
  email: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  windowStart: number;
  sentCount: number;
  lastSentAt: number;
};

const storageKey = (userId: string) => `email-change:${userId}`;

function codeHashFor(userId: string, email: string, code: string) {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new Error("SESSION_SECRET is not set. Email change codes need it.");
  }

  return createHmac("sha256", `email-change:${secret}`)
    .update(`${userId}:${email.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

function sameHash(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function parsePending(value: unknown): PendingEmailChange | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const numbers = [
    "expiresAt",
    "attempts",
    "windowStart",
    "sentCount",
    "lastSentAt",
  ] as const;

  if (
    typeof record.email !== "string" ||
    typeof record.codeHash !== "string" ||
    numbers.some((key) => typeof record[key] !== "number")
  ) {
    return null;
  }

  return record as unknown as PendingEmailChange;
}

async function readPending(userId: string) {
  const row = await getDb().siteSetting.findUnique({
    where: { key: storageKey(userId) },
    select: { value: true },
  });

  return parsePending(row?.value);
}

async function writePending(userId: string, pending: PendingEmailChange) {
  const key = storageKey(userId);
  const value = JSON.parse(JSON.stringify(pending));

  await getDb().siteSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

// Отмена или успешная смена: код больше не действует, но счётчик писем
// остаётся, иначе «отменить → сохранить» обходило бы паузу и лимит в час.
export async function clearPendingEmailChange(userId: string) {
  const pending = await readPending(userId);

  if (!pending) return;

  await writePending(userId, {
    ...pending,
    codeHash: "",
    expiresAt: 0,
  });
}

// Новая почта, которая ждёт подтверждения (для страницы профиля).
export async function getPendingEmailChange(userId: string) {
  const pending = await readPending(userId);

  if (!pending || pending.expiresAt < Date.now()) return null;

  return { email: pending.email, expiresAt: new Date(pending.expiresAt) };
}

export type StartEmailChangeResult =
  | { ok: true; message: string; debugCode?: string }
  | { ok: false; message: string };

export async function startEmailChange(
  userId: string,
  rawEmail: string,
  firstName: string,
): Promise<StartEmailChangeResult> {
  const email = rawEmail.trim().toLowerCase();
  const now = Date.now();
  const previous = await readPending(userId);

  if (previous && now - previous.lastSentAt < cooldownMs) {
    return {
      ok: false,
      message: "Код уже отправлен. Новый можно запросить через минуту.",
    };
  }

  const sameWindow = previous && now - previous.windowStart < hourMs;
  const sentCount = sameWindow ? previous.sentCount + 1 : 1;

  if (sentCount > maxSendsPerHour) {
    return {
      ok: false,
      message: "Слишком много писем за час. Попробуйте позже.",
    };
  }

  const code = String(randomInt(100000, 1000000));
  const expiresAt = now + ttlMs;

  await writePending(userId, {
    email,
    codeHash: codeHashFor(userId, email, code),
    expiresAt,
    attempts: 0,
    windowStart: sameWindow ? previous.windowStart : now,
    sentCount,
    lastSentAt: now,
  });

  const delivery = await sendRegistrationVerificationCode({
    email,
    firstName: firstName || "клиент",
    code,
    expiresAt: new Date(expiresAt),
  });

  if (!delivery.ok) {
    // Письмо не ушло — код недействителен, отправка остаётся в счётчике.
    await writePending(userId, {
      email,
      codeHash: "",
      expiresAt: 0,
      attempts: maxAttempts,
      windowStart: sameWindow ? previous.windowStart : now,
      sentCount,
      lastSentAt: now,
    });
    return {
      ok: false,
      message:
        "Не удалось отправить письмо с кодом на новую почту. Попробуйте позже или попросите менеджера поменять почту.",
    };
  }

  return { ok: true, message: delivery.message, debugCode: delivery.debugCode };
}

export type ConfirmEmailChangeResult =
  | { ok: true; email: string }
  | { ok: false; message: string };

export async function confirmEmailChange(
  userId: string,
  rawCode: string,
): Promise<ConfirmEmailChangeResult> {
  const code = rawCode.replace(/\D/g, "");
  const pending = await readPending(userId);

  if (!pending || !pending.codeHash || pending.expiresAt < Date.now()) {
    return { ok: false, message: "Код устарел. Сохраните почту ещё раз." };
  }

  if (pending.attempts >= maxAttempts) {
    return {
      ok: false,
      message: "Слишком много неверных попыток. Сохраните почту ещё раз.",
    };
  }

  if (
    code.length !== 6 ||
    !sameHash(codeHashFor(userId, pending.email, code), pending.codeHash)
  ) {
    await writePending(userId, { ...pending, attempts: pending.attempts + 1 });
    const left = maxAttempts - pending.attempts - 1;
    return {
      ok: false,
      message: left > 0 ? `Неверный код. Осталось попыток: ${left}.` : "Неверный код. Сохраните почту ещё раз.",
    };
  }

  const db = getDb();
  const taken = await db.user.findFirst({
    where: { email: pending.email, NOT: { id: userId } },
    select: { id: true },
  });

  if (taken) {
    await clearPendingEmailChange(userId);
    return { ok: false, message: "Этот email уже используется." };
  }

  await db.user.update({
    where: { id: userId },
    data: { email: pending.email },
  });
  await clearPendingEmailChange(userId);

  return { ok: true, email: pending.email };
}
