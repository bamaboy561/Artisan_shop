import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import * as jose from "jose";

import { loadAction } from "./load-action.mjs";

process.env.SESSION_SECRET = "test-session-secret-for-2fa";
process.env.TELEGRAM_BOT_TOKEN = "test-token";

function fixture({ telegramChatId = "777", sendFails = false } = {}) {
  const settings = new Map();
  const jar = new Map();
  const messages = [];
  const matches = (where, value) =>
    !where.value ||
    where.value.path.reduce((item, key) => item?.[key], value) ===
      where.value.equals;
  const db = {
    user: { findUnique: async () => ({ telegramChatId }) },
    siteSetting: {
      upsert: async ({ where, create }) => settings.set(where.key, create.value),
      findUnique: async ({ where }) =>
        settings.has(where.key) ? { value: settings.get(where.key) } : null,
      updateMany: async ({ where, data }) => {
        if (!settings.has(where.key) || !matches(where, settings.get(where.key)))
          return { count: 0 };
        settings.set(where.key, data.value);
        return { count: 1 };
      },
      deleteMany: async ({ where }) => {
        if (!settings.has(where.key) || !matches(where, settings.get(where.key)))
          return { count: 0 };
        settings.delete(where.key);
        return { count: 1 };
      },
    },
  };
  const store = {
    get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name, value) => jar.set(name, value),
    delete: (name) => jar.delete(name),
  };
  const module = loadAction("../lib/server/login-two-factor.ts", {
    "server-only": {},
    "node:crypto": crypto,
    jose,
    "next/headers": { cookies: async () => store },
    "@/lib/auth/roles": {
      generalAdminRoleCodes: new Set(["MANAGER", "ADMIN", "SUPER_ADMIN"]),
    },
    "@/lib/db": { getDb: () => db, hasDatabaseUrl: () => true },
    "@/lib/server/telegram-bot": {
      sendBotMessage: async (chatId, text) => {
        if (sendFails) throw new Error("telegram down");
        messages.push({ chatId, text });
      },
    },
  });
  const code = () => /(\d{6})/.exec(messages.at(-1).text)[1];
  return { module, settings, jar, messages, code };
}

const admin = { userId: "admin1", roleCode: "ADMIN", next: "/admin/orders" };

test("admin with Telegram gets a code and no session until it is entered", async () => {
  const f = fixture();
  assert.deepEqual(await f.module.startLoginTwoFactor(admin), { status: "code-sent" });
  assert.equal(f.messages[0].chatId, "777");
  assert.ok(f.jar.has("artisan-login-2fa"));
  assert.equal(JSON.stringify([...f.settings.values()]).includes(f.code()), false);

  const result = await f.module.verifyLoginTwoFactor(f.code());
  assert.deepEqual(result, { status: "ok", userId: "admin1", next: "/admin/orders" });
  assert.equal(f.settings.size, 0, "code is single-use");
  assert.equal(f.jar.has("artisan-login-2fa"), false);
  assert.ok(f.jar.has("artisan-trusted-device"));

  // Тот же код второй раз не работает.
  assert.equal((await f.module.verifyLoginTwoFactor(f.code())).status, "expired");
  // На проверенном компьютере код больше не спрашиваем.
  assert.deepEqual(await f.module.startLoginTwoFactor(admin), { status: "not-required" });
});

test("five wrong codes end the attempt", async () => {
  const f = fixture();
  await f.module.startLoginTwoFactor(admin);
  const wrong = f.code() === "000000" ? "111111" : "000000";
  for (let left = 4; left >= 1; left -= 1) {
    assert.deepEqual(await f.module.verifyLoginTwoFactor(wrong), {
      status: "invalid",
      attemptsLeft: left,
    });
  }
  assert.equal((await f.module.verifyLoginTwoFactor(wrong)).status, "locked");
  assert.equal((await f.module.verifyLoginTwoFactor(f.code())).status, "expired");
});

test("customers, staff without Telegram and the emergency switch skip the code", async () => {
  assert.equal(
    (await fixture().module.startLoginTwoFactor({ userId: "c", roleCode: "CUSTOMER" })).status,
    "not-required",
  );
  assert.equal(
    (await fixture({ telegramChatId: null }).module.startLoginTwoFactor(admin)).status,
    "not-required",
  );
  process.env.LOGIN_2FA_DISABLED = "true";
  try {
    assert.equal((await fixture().module.startLoginTwoFactor(admin)).status, "not-required");
  } finally {
    delete process.env.LOGIN_2FA_DISABLED;
  }
});

test("a failed Telegram send leaves no usable code", async () => {
  const f = fixture({ sendFails: true });
  assert.equal((await f.module.startLoginTwoFactor(admin)).status, "send-failed");
  assert.equal(f.settings.size, 0);
  assert.equal(f.jar.has("artisan-login-2fa"), false);
});

test("the second-step token cannot stand in for a session cookie", async () => {
  const f = fixture();
  await f.module.startLoginTwoFactor(admin);
  const token = f.jar.get("artisan-login-2fa");
  await assert.rejects(
    jose.jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET)),
  );
});
