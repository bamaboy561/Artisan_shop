"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getSafeRedirectPath } from "@/lib/auth/dal";
import { createSession, isSessionConfigured } from "@/lib/auth/session";
import { hasDatabaseUrl } from "@/lib/db";
import {
  loginCodeTtlMinutes,
  requestLoginCode,
  verifyLoginCode,
} from "@/lib/server/login-code";
import {
  rateLimitMessage,
  takeRateLimit,
} from "@/lib/server/request-rate-limit";

export type LoginCodeFormState = {
  step?: "email" | "code";
  email?: string;
  message?: string;
  tone?: "error" | "info" | "success";
  debugCode?: string;
  success?: boolean;
  redirectTo?: string;
};

const emailSchema = z.email("Введите корректный email").trim().toLowerCase();

export async function loginCodeAction(
  _prevState: LoginCodeFormState,
  formData: FormData,
): Promise<LoginCodeFormState> {
  const intent = String(formData.get("intent") ?? "send-code");
  const next = String(formData.get("next") ?? "");

  if (intent === "change-email") {
    return { step: "email" };
  }

  if (!hasDatabaseUrl() || !isSessionConfigured()) {
    return {
      step: "email",
      tone: "error",
      message: "Вход по коду сейчас недоступен. Войдите по паролю.",
    };
  }

  const parsedEmail = emailSchema.safeParse(formData.get("email"));

  if (!parsedEmail.success) {
    return {
      step: "email",
      tone: "error",
      message: "Введите email, на который зарегистрирован кабинет.",
    };
  }

  const email = parsedEmail.data;

  if (intent === "verify-code") {
    const code = String(formData.get("code") ?? "").trim();

    if (!/^\d{6}$/.test(code)) {
      return {
        step: "code",
        email,
        tone: "error",
        message: "Введите 6 цифр из письма.",
      };
    }

    const result = await verifyLoginCode(email, code);

    if (!result.ok) {
      return result.reason === "invalid"
        ? {
            step: "code",
            email,
            tone: "error",
            message: `Неверный код. Осталось попыток: ${result.attemptsLeft ?? 0}.`,
          }
        : {
            step: "code",
            email,
            tone: "error",
            message:
              result.reason === "locked"
                ? "Слишком много неверных попыток. Нажмите «Отправить код ещё раз»."
                : "Код устарел. Нажмите «Отправить код ещё раз».",
          };
    }

    await createSession({
      userId: result.user.id,
      roleCode: result.user.role.code,
      email: result.user.email,
      firstName: result.user.firstName,
      lastName: result.user.lastName,
      productionStation: result.user.productionStation,
    });

    revalidatePath("/");
    revalidatePath("/account");

    const redirectTo = getSafeRedirectPath(next, "/account");

    return {
      success: true,
      redirectTo: redirectTo.startsWith("/admin") ? "/account" : redirectTo,
    };
  }

  if (!(await takeRateLimit("loginCode"))) {
    return {
      step: intent === "resend-code" ? "code" : "email",
      email,
      tone: "error",
      message: rateLimitMessage,
    };
  }

  const result = await requestLoginCode(email);

  if (result.ok) {
    return {
      step: "code",
      email,
      tone: "success",
      debugCode: result.debugCode,
      message: result.debugCode
        ? "Почта не настроена. Для проверки используйте код выше."
        : `Отправили 6-значный код на ${email}. Он действует ${loginCodeTtlMinutes} минут. Если письма нет, проверьте «Спам».`,
    };
  }

  const messages: Record<typeof result.reason, string> = {
    "not-found":
      "Кабинет с такой почтой не найден. Проверьте адрес или зарегистрируйтесь.",
    "not-configured":
      "Вход по коду на почту пока не настроен. Войдите по паролю.",
    cooldown: "Код уже отправлен. Новый можно запросить через минуту.",
    "too-many":
      "Слишком много кодов за час. Попробуйте позже или войдите по паролю.",
    "send-failed":
      "Не удалось отправить письмо. Попробуйте позже или войдите по паролю.",
  };

  return {
    step: intent === "resend-code" ? "code" : "email",
    email,
    tone: result.reason === "cooldown" ? "info" : "error",
    message: messages[result.reason],
  };
}
