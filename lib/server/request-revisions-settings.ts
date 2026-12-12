import "server-only";

import { getDb, hasDatabaseUrl } from "@/lib/db";

// Переключатель «Ревизии заявок»: можно выключить без новой выкладки.
// Выключено — снимки не пишутся и карточка заявки их не показывает.
const KEY = "cutting:request-revisions:v1";

export async function getRequestRevisionsEnabled(): Promise<boolean> {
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

export async function saveRequestRevisionsEnabled(enabled: boolean) {
  const value = { enabled };
  await getDb().siteSetting.upsert({
    where: { key: KEY },
    create: {
      key: KEY,
      value,
      description: "Ревизии заявок на распил из конструктора: вкл/выкл",
    },
    update: { value },
  });
  return enabled;
}
