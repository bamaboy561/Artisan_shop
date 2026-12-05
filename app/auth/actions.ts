"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { type ProductionStation, RoleCode } from "@/generated/prisma";
import {
  getDemoAdminSession,
  isDemoAdminEnabled,
  matchesDemoAdminCredentials,
} from "@/lib/auth/demo-access";
import { getSafeRedirectPath, verifyCredentials } from "@/lib/auth/dal";
import {
  createSession,
  destroySession,
  isSessionConfigured,
} from "@/lib/auth/session";
import {
  canAccessAdmin,
  canAccessAdminPath,
  getAdminHomePath,
} from "@/lib/auth/roles";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import {
  clearRegistrationChallenge,
  createRegistrationChallenge,
  readRegistrationChallenge,
  refreshRegistrationChallengeCode,
  verifyRegistrationChallengeCode,
} from "@/lib/auth/registration-challenge";
import { sendRegistrationVerificationCode } from "@/lib/server/registration-verification";
import {
  clearLoginFailures,
  isLoginLocked,
  loginLockMinutes,
  recordLoginFailure,
} from "@/lib/server/login-throttle";
import {
  cancelLoginTwoFactor,
  startLoginTwoFactor,
  verifyLoginTwoFactor,
} from "@/lib/server/login-two-factor";
import {
  isRateLimited,
  rateLimitMessage,
  takeRateLimit,
} from "@/lib/server/request-rate-limit";
import { buildTechnicalClientEmail } from "@/features/admin/client-identity";
import {
  formatClientPhone,
  parseLoginIdentifier,
} from "@/features/auth/login-identifier";
import {
  findClientsByPhone,
  resolveLoginEmail,
} from "@/lib/server/client-phone-account";

const loginSchema = z.object({
  login: z.string().trim().min(1, "Введите email или номер телефона"),
  password: z.string().min(8, "Введите пароль"),
  next: z.string().optional(),
});

const registerDetailsSchema = z
  .object({
    firstName: z.string().trim().min(2, "Введите имя"),
    lastName: z.string().trim().optional().default(""),
    phone: z.string().trim().optional().default(""),
    companyName: z.string().trim().optional().default(""),
    email: z.email("Введите корректный email").trim(),
    password: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
    confirmPassword: z.string().min(8, "Подтвердите пароль"),
    next: z.string().optional(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Пароли не совпадают",
    path: ["confirmPassword"],
  });

const registerByPhoneSchema = z
  .object({
    firstName: z.string().trim().min(2, "Введите имя").max(80),
    lastName: z.string().trim().max(80).optional().default(""),
    phone: z.string().trim().min(1, "Введите номер телефона"),
    companyName: z.string().trim().max(120).optional().default(""),
    password: z
      .string()
      .min(8, "Пароль должен содержать минимум 8 символов")
      .max(128, "Пароль слишком длинный")
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 72,
        "Пароль слишком длинный",
      ),
    confirmPassword: z.string().min(1, "Подтвердите пароль"),
    next: z.string().optional(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Пароли не совпадают",
    path: ["confirmPassword"],
  });

const registerVerificationSchema = z.object({
  email: z.email("Введите корректный email").trim(),
  verificationCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Введите 6 цифр из письма."),
  next: z.string().optional(),
});

export type LoginFormState = {
  message?: string;
  step?: "code";
  success?: boolean;
  redirectTo?: string;
};

export type RegisterFormState = {
  message?: string;
  tone?: "error" | "info" | "success";
  step?: "details" | "verify";
  method?: "email" | "phone";
  email?: string;
  debugCode?: string;
  success?: boolean;
  redirectTo?: string;
};

type AuthCredentials = {
  userId: string;
  roleCode: RoleCode;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  productionStation?: ProductionStation | null;
};

export async function signInAction(
  _prevState: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const validated = loginSchema.safeParse({
    // «email» — старое имя поля: открытые до обновления страницы шлют его.
    login: formData.get("login") ?? formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next"),
  });

  if (!validated.success) {
    return {
      message:
        validated.error.issues[0]?.message ?? "Проверьте корректность данных.",
    };
  }

  const { login, password, next } = validated.data;
  const identifier = parseLoginIdentifier(login);

  if (!identifier) {
    return {
      message:
        "Введите email (name@example.com) или номер телефона (0700 123 456).",
    };
  }

  let credentials: AuthCredentials | null = null;
  let databaseUnavailable = false;
  // Дальше вход проверяется по почте: по номеру находим почту клиента.
  let email = identifier.kind === "email" ? identifier.email : "";

  if (await isRateLimited("login")) {
    return { message: rateLimitMessage };
  }

  if (identifier.kind === "phone" && hasDatabaseUrl()) {
    try {
      const resolved = await resolveLoginEmail(identifier);

      if (!resolved.ok && resolved.reason === "ambiguous") {
        return {
          message:
            "Этот номер указан у нескольких аккаунтов. Войдите по email или позвоните нам.",
        };
      }

      email = resolved.ok ? resolved.email : "";
    } catch {
      databaseUnavailable = true;
    }
  }

  if (email && hasDatabaseUrl() && (await isLoginLocked(email))) {
    return {
      message: `Слишком много неверных паролей. Подождите ${loginLockMinutes} минут или восстановите пароль.`,
    };
  }

  if (hasDatabaseUrl() && email && !databaseUnavailable) {
    try {
      credentials = await verifyCredentials(email, password);
    } catch {
      databaseUnavailable = true;
    }
  }

  if (!credentials && matchesDemoAdminCredentials(email, password)) {
    credentials = getDemoAdminSession();
  }

  if (!credentials && !databaseUnavailable) {
    await recordLoginFailure(email);
    await takeRateLimit("login");
  }

  if (!credentials) {
    if (!hasDatabaseUrl() && !isDemoAdminEnabled()) {
      return {
        message:
          "Сначала подключите PostgreSQL и выполните seed. После этого вход станет доступен.",
      };
    }

    if (databaseUnavailable) {
      return {
        message: isDemoAdminEnabled()
          ? "Подключение к базе сейчас недоступно. Для проверки админки используйте demo-аккаунт ниже."
          : "Не удалось подключиться к базе. Проверьте DATABASE_URL и попробуйте снова.",
      };
    }

    const wrongLogin =
      identifier.kind === "phone"
        ? "Неверный номер телефона или пароль."
        : "Неверный email или пароль.";

    return {
      message: isDemoAdminEnabled()
        ? `${wrongLogin} Для быстрого входа можно использовать demo-аккаунт администратора.`
        : wrongLogin,
    };
  }

  await clearLoginFailures(email);

  if (credentials.userId !== "demo-super-admin") {
    let twoFactor: Awaited<ReturnType<typeof startLoginTwoFactor>>;
    try {
      twoFactor = await startLoginTwoFactor({
        userId: credentials.userId,
        roleCode: credentials.roleCode,
        next,
      });
    } catch (error) {
      console.error("[login-2fa:start-failed]", error);
      twoFactor = { status: "send-failed" };
    }

    if (twoFactor.status === "code-sent") {
      return {
        step: "code",
        message: "Мы отправили код в Telegram. Введите его ниже.",
      };
    }

    if (twoFactor.status === "send-failed") {
      return {
        message:
          "Пароль верный, но код в Telegram отправить не удалось. Попробуйте ещё раз через минуту.",
      };
    }
  }

  return finishSignIn(credentials, next);
}

async function finishSignIn(
  credentials: AuthCredentials,
  next: string | undefined,
): Promise<LoginFormState> {
  try {
    await createSession(credentials);
  } catch {
    return {
      message:
        "Авторизация пока недоступна: добавьте SESSION_SECRET в .env и перезапустите проект.",
    };
  }

  revalidatePath("/");
  revalidatePath("/account");
  revalidatePath("/admin");

  const defaultRedirectTo = canAccessAdmin(credentials.roleCode)
    ? getAdminHomePath(credentials.roleCode)
    : "/account";
  const requestedRedirectTo = getSafeRedirectPath(next, defaultRedirectTo);
  const requestedPathname = requestedRedirectTo.split(/[?#]/, 1)[0];
  const redirectTo = canAccessAdmin(credentials.roleCode)
    ? requestedRedirectTo.startsWith("/admin") &&
      canAccessAdminPath(credentials.roleCode, requestedPathname)
      ? requestedRedirectTo
      : defaultRedirectTo
    : requestedRedirectTo.startsWith("/admin")
      ? defaultRedirectTo
      : requestedRedirectTo;

  return {
    success: true,
    redirectTo,
  };
}

// Второй шаг входа: код из Telegram.
export async function verifyLoginCodeAction(
  _prevState: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  if (formData.get("intent") === "cancel") {
    await cancelLoginTwoFactor();
    return {};
  }

  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { step: "code", message: "Введите 6 цифр из Telegram." };
  }

  const result = await verifyLoginTwoFactor(code);

  if (result.status === "invalid") {
    return {
      step: "code",
      message: `Неверный код. Осталось попыток: ${result.attemptsLeft}.`,
    };
  }

  if (result.status !== "ok") {
    return {
      message:
        result.status === "locked"
          ? "Слишком много неверных кодов. Войдите заново, придёт новый код."
          : "Код устарел. Войдите заново, придёт новый код.",
    };
  }

  const user = await getDb().user.findUnique({
    where: { id: result.userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      productionStation: true,
      isActive: true,
      role: { select: { code: true } },
    },
  });

  if (!user?.isActive) {
    return { message: "Учётная запись недоступна." };
  }

  return finishSignIn(
    {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      productionStation: user.productionStation,
      roleCode: user.role.code as RoleCode,
    },
    result.next || undefined,
  );
}

export async function registerAction(
  _prevState: RegisterFormState,
  formData: FormData,
): Promise<RegisterFormState> {
  const intent = String(formData.get("intent") ?? "request-code");

  if (intent === "restart") {
    await clearRegistrationChallenge();
    return {
      step: "details",
      message: "Введите данные заново, и мы отправим новый код.",
      tone: "info",
    };
  }

  if (!hasDatabaseUrl()) {
    return {
      message: isDemoAdminEnabled()
        ? "Сейчас включен demo-режим для команды. Регистрация клиентов откроется после подключения PostgreSQL."
        : "Сначала подключите PostgreSQL и выполните seed. После этого регистрация станет доступна.",
    };
  }

  if (!isSessionConfigured()) {
    return {
      message:
        "Регистрация пока недоступна: добавьте SESSION_SECRET в .env и перезапустите проект.",
    };
  }

  const db = getDb();

  if (
    intent !== "verify-code" &&
    !(await takeRateLimit("register"))
  ) {
    return { tone: "error", message: rateLimitMessage };
  }

  if (intent === "register-phone") {
    return registerByPhone(formData);
  }

  if (intent === "resend-code") {
    const challenge = await readRegistrationChallenge();

    if (!challenge) {
      return {
        step: "details",
        tone: "error",
        message:
          "Код истек или регистрация была прервана. Заполните форму заново.",
      };
    }

    const existingUser = await db.user.findUnique({
      where: { email: challenge.email },
      select: { id: true },
    });

    if (existingUser) {
      await clearRegistrationChallenge();
      return {
        step: "details",
        tone: "error",
        message:
          "Пользователь с таким email уже существует. Войдите в кабинет или используйте другой адрес.",
      };
    }

    const refreshed = await refreshRegistrationChallengeCode(challenge);
    const delivery = await sendRegistrationVerificationCode({
      email: challenge.email,
      firstName: challenge.firstName,
      code: refreshed.code,
      expiresAt: refreshed.expiresAt,
    });

    if (!delivery.ok) {
      await clearRegistrationChallenge();
      return {
        step: "details",
        tone: "error",
        message: delivery.message,
      };
    }

    return {
      step: "verify",
      tone: "success",
      email: challenge.email,
      debugCode: delivery.debugCode,
      message: delivery.message,
    };
  }

  if (intent === "verify-code") {
    const validatedCode = registerVerificationSchema.safeParse({
      email: formData.get("email"),
      verificationCode: formData.get("verificationCode"),
      next: formData.get("next"),
    });

    if (!validatedCode.success) {
      return {
        step: "verify",
        tone: "error",
        email: String(formData.get("email") ?? ""),
        message:
          validatedCode.error.issues[0]?.message ??
          "Проверьте код подтверждения.",
      };
    }

    const normalizedEmail = validatedCode.data.email.toLowerCase();
    const verification = await verifyRegistrationChallengeCode(
      validatedCode.data.verificationCode,
    );

    if (!verification.ok) {
      const message =
        verification.reason === "expired" || verification.reason === "missing"
          ? "Код истек. Заполните регистрацию заново и получите новый код."
          : verification.reason === "locked"
            ? "Слишком много неверных попыток. Заполните регистрацию заново."
            : `Неверный код. Осталось попыток: ${verification.attemptsLeft ?? 0}.`;

      return {
        step:
          verification.reason === "invalid" && verification.attemptsLeft
            ? "verify"
            : "details",
        tone: "error",
        email: normalizedEmail,
        message,
      };
    }

    if (verification.challenge.email !== normalizedEmail) {
      return {
        step: "details",
        tone: "error",
        message: "Email не совпадает с активным кодом. Заполните форму заново.",
      };
    }

    const existingUser = await db.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existingUser) {
      await clearRegistrationChallenge();
      return {
        step: "details",
        tone: "error",
        message:
          "Пользователь с таким email уже существует. Войдите в кабинет или используйте другой адрес.",
      };
    }

    await db.role.upsert({
      where: { code: RoleCode.CUSTOMER },
      update: {},
      create: {
        code: RoleCode.CUSTOMER,
        name: "Клиент",
        description:
          "Покупатель с доступом к личному кабинету, заказам и программе лояльности.",
      },
    });

    const user = await db.user.create({
      data: {
        email: normalizedEmail,
        hashedPassword: verification.challenge.hashedPassword,
        firstName: verification.challenge.firstName,
        lastName: verification.challenge.lastName,
        phone: verification.challenge.phone,
        companyName: verification.challenge.companyName,
        isActive: true,
        role: {
          connect: {
            code: RoleCode.CUSTOMER,
          },
        },
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
      },
    });

    await clearRegistrationChallenge();
    await createSession({
      userId: user.id,
      roleCode: RoleCode.CUSTOMER,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    });

    revalidatePath("/");
    revalidatePath("/account");
    revalidatePath("/checkout");

    return {
      success: true,
      redirectTo: getSafeRedirectPath(
        verification.challenge.next ?? validatedCode.data.next,
        "/account",
      ),
    };
  }

  const validated = registerDetailsSchema.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    phone: formData.get("phone"),
    companyName: formData.get("companyName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    next: formData.get("next"),
  });

  if (!validated.success) {
    return {
      step: "details",
      tone: "error",
      message:
        validated.error.issues[0]?.message ??
        "Проверьте корректность данных регистрации.",
    };
  }

  const { hash } = await import("bcryptjs");
  const normalizedEmail = validated.data.email.toLowerCase();

  const existingUser = await db.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existingUser) {
    return {
      step: "details",
      tone: "error",
      message:
        "Пользователь с таким email уже существует. Войдите в кабинет или используйте другой адрес.",
    };
  }

  const hashedPassword = await hash(validated.data.password, 10);
  const challenge = await createRegistrationChallenge({
    email: normalizedEmail,
    firstName: validated.data.firstName,
    lastName: validated.data.lastName || null,
    phone: validated.data.phone || null,
    companyName: validated.data.companyName || null,
    hashedPassword,
    next: validated.data.next,
  });
  const delivery = await sendRegistrationVerificationCode({
    email: normalizedEmail,
    firstName: validated.data.firstName,
    code: challenge.code,
    expiresAt: challenge.expiresAt,
  });

  if (!delivery.ok) {
    await clearRegistrationChallenge();
    return {
      step: "details",
      tone: "error",
      message: delivery.message,
    };
  }

  return {
    step: "verify",
    tone: "success",
    email: normalizedEmail,
    debugCode: delivery.debugCode,
    message: delivery.message,
  };
}

// Регистрация по номеру: без письма и SMS, кабинет открывается сразу.
// Входить потом по номеру и паролю. Номер, который уже есть в базе (клиент
// с сайта или заведённый в магазине), заново не регистрируем: иначе любой,
// кто знает номер, открыл бы чужие заказы и бонусы.
async function registerByPhone(formData: FormData): Promise<RegisterFormState> {
  const validated = registerByPhoneSchema.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    phone: formData.get("phone"),
    companyName: formData.get("companyName"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    next: formData.get("next"),
  });

  if (!validated.success) {
    return {
      step: "details",
      method: "phone",
      tone: "error",
      message:
        validated.error.issues[0]?.message ??
        "Проверьте корректность данных регистрации.",
    };
  }

  const identifier = parseLoginIdentifier(validated.data.phone);

  if (identifier?.kind !== "phone") {
    return {
      step: "details",
      method: "phone",
      tone: "error",
      message: "Введите номер телефона, например 0700 123 456.",
    };
  }

  const existing = await findClientsByPhone(identifier.phone);
  const db = getDb();
  const email = buildTechnicalClientEmail(identifier.phone);
  const emailTaken = await db.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing.length || emailTaken) {
    return {
      step: "details",
      method: "phone",
      tone: "error",
      message:
        "Этот номер уже зарегистрирован. Войдите по номеру и паролю. Если вы покупали у нас в магазине и пароля нет, попросите менеджера задать его.",
    };
  }

  const { hash } = await import("bcryptjs");
  const hashedPassword = await hash(validated.data.password, 10);

  await db.role.upsert({
    where: { code: RoleCode.CUSTOMER },
    update: {},
    create: {
      code: RoleCode.CUSTOMER,
      name: "Клиент",
      description:
        "Покупатель с доступом к личному кабинету, заказам и программе лояльности.",
    },
  });

  let user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };

  try {
    user = await db.user.create({
      data: {
        email,
        hashedPassword,
        firstName: validated.data.firstName,
        lastName: validated.data.lastName || null,
        phone: formatClientPhone(identifier.phone),
        companyName: validated.data.companyName || null,
        isActive: true,
        role: { connect: { code: RoleCode.CUSTOMER } },
      },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
  } catch {
    // Два одновременных запроса с одним номером: второй упрётся в почту.
    return {
      step: "details",
      method: "phone",
      tone: "error",
      message: "Этот номер уже зарегистрирован. Войдите по номеру и паролю.",
    };
  }

  await createSession({
    userId: user.id,
    roleCode: RoleCode.CUSTOMER,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
  });

  revalidatePath("/");
  revalidatePath("/account");
  revalidatePath("/checkout");

  return {
    success: true,
    redirectTo: getSafeRedirectPath(validated.data.next, "/account"),
  };
}

export async function signOutAction() {
  await destroySession();
  revalidatePath("/");
  redirect("/login");
}
