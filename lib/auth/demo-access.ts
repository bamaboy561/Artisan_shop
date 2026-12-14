import { RoleCode } from "@/generated/prisma";
import type { SessionPayload } from "@/lib/auth/session";
import { isDemoModeEnabled } from "@/lib/db";

// Пароль демо-входа нигде в коде не хранится: только в .env.
const fallbackDemoAdminFirstName = "Artisan";
const fallbackDemoAdminLastName = "Admin";

export function isDemoAdminEnabled() {
  return isDemoModeEnabled();
}

export function getDemoAdminCredentials() {
  if (!isDemoAdminEnabled()) {
    return null;
  }

  const email = process.env.ARTISAN_DEMO_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ARTISAN_DEMO_ADMIN_PASSWORD?.trim();

  if (!email || !password || password.length < 8) {
    return null;
  }

  return { email, password };
}

export function matchesDemoAdminCredentials(email: string, password: string) {
  const credentials = getDemoAdminCredentials();

  if (!credentials) {
    return false;
  }

  return (
    email.trim().toLowerCase() === credentials.email &&
    password === credentials.password
  );
}

export function getDemoAdminSession(): SessionPayload {
  const credentials = getDemoAdminCredentials();

  if (!credentials) {
    throw new Error(
      "Demo admin session is unavailable while demo mode is off.",
    );
  }

  return {
    userId: "demo-super-admin",
    roleCode: RoleCode.SUPER_ADMIN,
    email: credentials.email,
    firstName:
      process.env.ARTISAN_DEMO_ADMIN_FIRST_NAME?.trim() ??
      fallbackDemoAdminFirstName,
    lastName:
      process.env.ARTISAN_DEMO_ADMIN_LAST_NAME?.trim() ??
      fallbackDemoAdminLastName,
  };
}
