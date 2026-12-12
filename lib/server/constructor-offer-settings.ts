import "server-only";

import { getDb, hasDatabaseUrl } from "@/lib/db";

// Переключатель «Предложение клиенту мебельщика»: выключается без новой
// выкладки. Выключено — в конструкторе нет блока предложения, а ссылки
// клиентов показывают «предложение недоступно».
const KEY = "constructor:client-offers:v1";

export async function getConstructorOffersEnabled(): Promise<boolean> {
  if (!hasDatabaseUrl()) return false;
  try {
    const setting = await getDb().siteSetting.findUnique({
      where: { key: KEY },
    });
    const value = setting?.value as { enabled?: unknown } | null;
    return value?.enabled !== false;
  } catch {
    return false;
  }
}

export async function saveConstructorOffersEnabled(enabled: boolean) {
  const value = { enabled };
  await getDb().siteSetting.upsert({
    where: { key: KEY },
    create: {
      key: KEY,
      value,
      description: "Предложение мебельщика своему клиенту по ссылке: вкл/выкл",
    },
    update: { value },
  });
  return enabled;
}
