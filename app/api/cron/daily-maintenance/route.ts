import { buildStaffDigest } from "@/features/admin/attention";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { getSiteUrl } from "@/lib/seo";
import { getAttentionSummary } from "@/lib/server/attention";
import { cleanupBazisTempFiles } from "@/lib/server/bazis-temp-files";
import { sendStaffNotice } from "@/lib/server/commercial-integrations";
import { sendPickupReminders } from "@/lib/server/pickup-reminders";
import { getProductionDigest } from "@/lib/server/production-digest";
import { rateLimitKeyPrefix } from "@/lib/server/request-rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// Ежедневные задачи в 9:00 по Бишкеку: удалить проекты Базиса старше двух
// дней, напомнить клиентам о готовых заказах и отправить в рабочий чат
// сводку «что требует внимания», а в тему «Распил» сводку цеха. Задачи не
// зависят друг от друга: сбой одной не отменяет другую.
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret) {
    return Response.json(
      { ok: false, message: "CRON_SECRET is not configured." },
      { status: 503 },
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json(
      { ok: false, message: "Unauthorized." },
      { status: 401 },
    );
  }

  let deletedBazisFiles: number | null = null;
  let digest = "skipped";
  let pickupReminders: Awaited<ReturnType<typeof sendPickupReminders>> | null =
    null;

  try {
    pickupReminders = await sendPickupReminders();
  } catch (error) {
    console.error("[cron:daily] pickup reminders failed", error);
  }

  try {
    deletedBazisFiles = await cleanupBazisTempFiles();
  } catch (error) {
    console.error("[cron:daily] bazis cleanup failed", error);
  }

  // Счётчики защиты (лимиты форм, неверные пароли, коды входа) старше суток
  // больше не нужны.
  try {
    if (hasDatabaseUrl()) {
      await getDb().siteSetting.deleteMany({
        where: {
          updatedAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          OR: [
            { key: { startsWith: rateLimitKeyPrefix } },
            { key: { startsWith: "login-throttle:" } },
            { key: { startsWith: "login-code:" } },
          ],
        },
      });
    }
  } catch (error) {
    console.error("[cron:daily] security counters cleanup failed", error);
  }

  try {
    const summary = await getAttentionSummary();

    if (summary) {
      const message = buildStaffDigest(summary, getSiteUrl());

      if (
        pickupReminders &&
        pickupReminders.sent + pickupReminders.unreachable > 0
      ) {
        message.lines.push(
          "",
          `Напоминаний клиентам о готовых заказах: ${pickupReminders.sent}`,
          ...(pickupReminders.unreachable > 0
            ? [
                `Не удалось напомнить (нет Telegram-бота, приложения и email): ${pickupReminders.unreachable}. Позвоните этим клиентам.`,
              ]
            : []),
        );
      }

      const result = await sendStaffNotice(message);

      digest = result.ok ? "sent" : result.message;
    }
  } catch (error) {
    console.error("[cron:daily] digest failed", error);
    digest = "failed";
  }

  let productionDigest = "skipped";

  try {
    const message = await getProductionDigest();

    if (message) {
      const result = await sendStaffNotice({
        ...message,
        threadKey: "cutting",
      });

      productionDigest = result.ok ? "sent" : result.message;
    }
  } catch (error) {
    console.error("[cron:daily] production digest failed", error);
    productionDigest = "failed";
  }

  return Response.json({
    ok: true,
    deletedBazisFiles,
    pickupReminders,
    digest,
    productionDigest,
  });
}
